import { inject, Injectable } from '@angular/core';
import {
  collection,
  doc,
  Firestore,
  getDocs,
  query,
  Timestamp,
  where,
} from '@angular/fire/firestore';
import { differenceInDays, differenceInYears, addYears, isBefore } from 'date-fns';
import { combineLatest, forkJoin, from, map, Observable, of, switchMap } from 'rxjs';
import { SubsidyStatsService } from './subsidy-stats.service';
import { SubsidyApplication, SubsidyType } from './subsidy.service';

/**
 * 補助額度政策。依生效日（使用者裝置本地時間 00:00）切換，生效後所有額度計算一律套用新政策：
 * - Training + AI Tool：目前週年期間直接改用新共用池上限，已核准金額照常計入。
 * - Health Check：水桶模型以新的每年加額與餘額上限，從到職日起全部重算。
 */
export interface SubsidyLimitPolicy {
  /** 生效日（含當日）。 */
  effectiveFrom: Date;
  /** Training 與 AI Tool 共用的單一週年制年度池。 */
  trainingAiSharedLimit: number;
  /** 健檢每滿一年增加的額度。 */
  healthCheckYearlyIncrement: number;
  /** 健檢可用餘額上限（超出拋棄）。 */
  healthCheckMaxAvailable: number;
}

/**
 * 依生效日遞增排序的額度政策，為額度數值的唯一來源。
 * 調整上限時新增一筆政策，不要修改既有項目；第一筆為 2027 年以前的基準政策。
 * 詳見 docs/specs/017-subsidy-limits-2027。
 */
export const SUBSIDY_LIMIT_POLICIES: readonly SubsidyLimitPolicy[] = [
  {
    effectiveFrom: new Date(1970, 0, 1),
    trainingAiSharedLimit: 24000,
    healthCheckYearlyIncrement: 6000,
    healthCheckMaxAvailable: 12000,
  },
  {
    effectiveFrom: new Date(2027, 0, 1),
    trainingAiSharedLimit: 48000,
    healthCheckYearlyIncrement: 7500,
    healthCheckMaxAvailable: 15000,
  },
];

/** 取得指定時間點生效的額度政策（`effectiveFrom <= at` 的最後一筆）。 */
export function getSubsidyLimitPolicy(at: Date = new Date()): SubsidyLimitPolicy {
  let current = SUBSIDY_LIMIT_POLICIES[0];
  for (const policy of SUBSIDY_LIMIT_POLICIES) {
    if (policy.effectiveFrom.getTime() <= at.getTime()) {
      current = policy;
    }
  }
  return current;
}

/**
 * 計算 Training + AI Tool 共用池狀態。
 * 兩種類型沒有個別子上限，任一類型皆可使用全部剩餘額度。
 *
 * @param totalLimit 共用池上限，預設為現在生效政策的 `trainingAiSharedLimit`
 */
export function calculateTrainingAiSharedQuota(
  trainingUsedAmount: number,
  aiToolUsedAmount: number,
  totalLimit: number = getSubsidyLimitPolicy().trainingAiSharedLimit
): TrainingAiSharedQuota {
  const usedAmount = trainingUsedAmount + aiToolUsedAmount;

  return {
    totalLimit,
    usedAmount,
    availableAmount: Math.max(0, totalLimit - usedAmount),
    trainingUsedAmount,
    aiToolUsedAmount,
  };
}

@Injectable({
  providedIn: 'root',
})
export class SubsidyLimitService {
  private readonly subsidyStatsService = inject(SubsidyStatsService);
  private readonly firestore = inject(Firestore);

  /**
   * 依額度政策建立補助限額配置
   */
  private buildSubsidyLimits(
    policy: SubsidyLimitPolicy
  ): Partial<Record<SubsidyType, SubsidyLimitConfig>> {
    return {
      [SubsidyType.Training]: {
        annualLimit: policy.trainingAiSharedLimit,
        requiresFullYear: false,
        requiresProbationEnd: true,
        canCarryOver: false,
        displayName: 'Training + AI Tool',
      },
      [SubsidyType.HealthCheck]: {
        annualLimit: policy.healthCheckYearlyIncrement,
        requiresFullYear: true,
        requiresProbationEnd: false,
        canCarryOver: false,
        yearlyIncrement: policy.healthCheckYearlyIncrement,
        maxAvailable: policy.healthCheckMaxAvailable,
        lifetimeCumulative: true,
        displayName: 'Health Check',
      },
      [SubsidyType.Laptop]: {
        annualLimit: 54000,
        requiresFullYear: true,
        requiresProbationEnd: false,
        canCarryOver: false,
        displayName: 'Laptop',
      },
      [SubsidyType.Travel]: {
        annualLimit: 15000,
        requiresFullYear: true,
        requiresProbationEnd: false,
        canCarryOver: false,
        displayName: 'Travel',
      },
    };
  }

  /**
   * 計算使用者到職日週年期間
   * @param startDate 到職日
   * @returns { periodStart, periodEnd, isCurrentPeriod, fiscalYear }
   */
  calculateAnniversaryPeriod(startDate: Date): AnniversaryPeriod {
    const today = new Date();
    const currentYear = today.getFullYear();

    // 計算最近的到職日週年期間
    let periodStart = new Date(
      currentYear,
      startDate.getMonth(),
      startDate.getDate()
    );

    // 如果今天在到職日之前，則週年期間是去年的到職日到今年的到職日前一天
    if (isBefore(today, periodStart)) {
      periodStart = new Date(
        currentYear - 1,
        startDate.getMonth(),
        startDate.getDate()
      );
    }

    const periodEnd = addYears(periodStart, 1);
    const isCurrentPeriod = isBefore(today, periodEnd);

    return {
      periodStart,
      periodEnd,
      isCurrentPeriod,
      fiscalYear: periodStart.getFullYear(),
    };
  }

  /**
   * 計算健檢補助可用餘額（水桶模型）
   *
   * 規則（數值由呼叫端依當下生效的 SubsidyLimitPolicy 傳入；政策變更時從到職日起全部以新數值重算）：
   * - 每滿一年（到職日週年）增加 yearlyIncrement
   * - 未使用額度最多累積至 maxAvailable，超出部分拋棄
   * - 核准的申請扣減餘額
   *
   * @param startDate 到職日
   * @param applications 所有已核准的健檢補助申請
   * @param yearlyIncrement 每年增加額度
   * @param maxAvailable 可用餘額上限
   * @param today 計算基準日（預設為現在）
   * @returns 目前可用餘額
   */
  calculateHealthCheckBalance(
    startDate: Date,
    applications: SubsidyApplication[],
    yearlyIncrement: number,
    maxAvailable: number,
    today: Date = new Date()
  ): number {
    const completedYears = this.calculateCompletedYears(startDate, today);

    if (completedYears < 1) {
      return 0;
    }

    // 將申請依日期排序
    const sortedApps = applications
      .filter((app) => app.applicationDate instanceof Timestamp)
      .map((app) => ({
        date: (app.applicationDate as Timestamp).toDate(),
        amount: app.approvedAmount || 0,
      }))
      .sort((a, b) => a.date.getTime() - b.date.getTime());

    let balance = 0;
    let appIndex = 0;

    for (let year = 1; year <= completedYears; year++) {
      // 週年日加額，餘額上限 cap
      balance = Math.min(balance + yearlyIncrement, maxAvailable);

      // 本年度區間結束點：下一個週年日 or 今天
      const nextBoundary =
        year < completedYears ? addYears(startDate, year + 1) : today;

      // 扣除落在此區間內的核准申請
      while (
        appIndex < sortedApps.length &&
        isBefore(sortedApps[appIndex].date, nextBoundary)
      ) {
        balance -= sortedApps[appIndex].amount;
        appIndex++;
      }
    }

    // 扣除尚未處理的申請（理論上不應有，但防呆）
    while (appIndex < sortedApps.length) {
      balance -= sortedApps[appIndex].amount;
      appIndex++;
    }

    return Math.max(0, balance);
  }

  /**
   * 計算年資（以年為單位）
   */
  calculateYearsOfService(
    startDate: Date,
    targetDate: Date = new Date()
  ): number {
    const totalDays = differenceInDays(targetDate, startDate);
    return +(totalDays / 365.25).toFixed(2);
  }

  /**
   * 判斷是否通過試用期（假設試用期 3 個月 = 90 天）
   */
  isProbationPassed(
    startDate: Date,
    targetDate: Date = new Date()
  ): boolean {
    const daysSinceStart = differenceInDays(targetDate, startDate);
    return daysSinceStart >= 90;
  }

  /**
   * 判斷是否滿一年
   */
  isOneYearCompleted(
    startDate: Date,
    targetDate: Date = new Date()
  ): boolean {
    return this.calculateYearsOfService(startDate, targetDate) >= 1;
  }

  /**
   * 計算完整年數（基於日曆日期，用於健檢補助等年資累進計算）
   * 例如：2024-03-24 到 2026-03-23 = 1 年，2026-03-24 = 2 年
   */
  calculateCompletedYears(
    startDate: Date,
    targetDate: Date = new Date()
  ): number {
    return differenceInYears(targetDate, startDate);
  }

  /**
   * 取得使用者筆電補助的領取狀態
   * 查詢所有已核准的筆電補助申請及其 installments
   */
  getUserLaptopInstallmentStatus(userId: string): Observable<LaptopInstallmentStatus> {
    // 查詢所有已核准的筆電補助申請
    const applicationsRef = collection(this.firestore, 'subsidyApplications');
    const q = query(
      applicationsRef,
      where('userId', '==', userId),
      where('type', '==', SubsidyType.Laptop),
      where('status', '==', 'approved')
    );

    return from(getDocs(q)).pipe(
      switchMap((snapshot) => {
        const applications = snapshot.docs.map((doc) => ({
          id: doc.id,
          ...doc.data(),
        })) as SubsidyApplication[];

        if (applications.length === 0) {
          return of({
            totalReceivedAmount: 0,
            totalReceivedCount: 0,
            hasOngoingApplication: false,
            ongoingApplicationInfo: null,
          });
        }

        // 對每個申請查詢其 installments
        const installmentQueries = applications.map((app) => {
          const installmentsRef = collection(
            doc(this.firestore, 'subsidyApplications', app.id!),
            'installments'
          );
          return from(getDocs(installmentsRef)).pipe(
            map((installmentSnapshot) => {
              const installments = installmentSnapshot.docs.map((d) => d.data());
              const receivedCount = installments.length;
              const receivedAmount = installments.reduce(
                (sum, inst) => sum + (inst['amount'] || 0),
                0
              );

              return {
                application: app,
                receivedCount,
                receivedAmount,
                isComplete: receivedCount >= 36,
              };
            })
          );
        });

        return forkJoin(installmentQueries).pipe(
          map((results) => {
            const totalReceivedAmount = results.reduce(
              (sum, r) => sum + r.receivedAmount,
              0
            );
            const totalReceivedCount = results.reduce(
              (sum, r) => sum + r.receivedCount,
              0
            );

            // 查找是否有未完成的申請（已領取 < 36 期）
            const ongoingApplication = results.find((r) => !r.isComplete);

            return {
              totalReceivedAmount,
              totalReceivedCount,
              hasOngoingApplication: !!ongoingApplication,
              ongoingApplicationInfo: ongoingApplication
                ? {
                    receivedCount: ongoingApplication.receivedCount,
                    receivedAmount: ongoingApplication.receivedAmount,
                    approvedAmount: ongoingApplication.application.approvedAmount || 0,
                  }
                : null,
            };
          })
        );
      })
    );
  }

  /**
   * 取得使用者的補助使用情況
   * - 一般補助：以到職日週年期間（startDate ~ 滿週年）計算年度額度
   * - 額度數值取自資料送達當下生效的 SubsidyLimitPolicy（見 SUBSIDY_LIMIT_POLICIES）
   * - Training + AITool 共用單一年度池（trainingAiSharedLimit），兩者皆無個別子上限
   * - UI 僅回傳一張 Training + AI Tool 額度卡，並以雙色呈現兩類使用量
   * - 健檢補助：終身累計制（水桶模型），每滿一年增加 healthCheckYearlyIncrement，
   *   餘額上限 healthCheckMaxAvailable（超出拋棄）
   *   totalLimit 固定為 maxAvailable，availableAmount 由逐年模擬計算
   *   usedAmount 為近兩年內核准紀錄，進度條 = usedAmount / (usedAmount + availableAmount)
   */
  getUserSubsidyLimitStatus(
    userId: string,
    startDate: Timestamp
  ): Observable<UserSubsidyLimitStatus> {
    const startDateObj = startDate.toDate();
    const period = this.calculateAnniversaryPeriod(startDateObj);
    const yearsOfService = this.calculateYearsOfService(startDateObj);
    const probationPassed = this.isProbationPassed(startDateObj);
    const oneYearCompleted = this.isOneYearCompleted(startDateObj);

    // 查詢當前週年期間的補助統計（使用到職日週年日期範圍）
    const currentPeriodStats$ = this.subsidyStatsService.getUserAllSubsidyStats(
      userId,
      undefined,
      { start: period.periodStart, end: period.periodEnd }
    );

    // 健檢補助：查詢歷年所有已核准的使用量（終身累計制）
    const lifetimeHealthCheckStats$ =
      this.subsidyStatsService.getUserSubsidyStatsByType(
        userId,
        SubsidyType.HealthCheck
      );

    // 筆電補助需要查詢所有時間的領取狀態
    const laptopStatus$ = this.getUserLaptopInstallmentStatus(userId);

    return combineLatest([currentPeriodStats$, lifetimeHealthCheckStats$, laptopStatus$]).pipe(
      map(([currentStats, lifetimeHealthCheck, laptopStatus]) => {
        const subsidies: SubsidyLimitDetail[] = [];
        const today = new Date();
        const policy = getSubsidyLimitPolicy(today);
        const subsidyLimits = this.buildSubsidyLimits(policy);

        // 處理每種補助類型
        Object.values(SubsidyType).forEach((type) => {
          if (typeof type === 'number') {
            const config = subsidyLimits[type];
            // AI Tool 沒有個別額度設定；其使用量會併入 Training 共用池卡片。
            if (!config) {
              return;
            }
            const currentTypeStats = currentStats.byType.find(
              (s) => s.type === type
            );
            const usedAmount = currentTypeStats?.totalAmount || 0;

            // 計算可用額度
            let availableAmount = config.annualLimit;
            let totalLimit = config.annualLimit;
            let laptopInstallmentInfo: LaptopInstallmentInfo | undefined;

            // 筆電補助：特殊處理
            if (type === SubsidyType.Laptop) {
              // 使用已領取的總金額作為「已使用」
              const laptopUsedAmount = laptopStatus.totalReceivedAmount;

              // 筆電補助不顯示可用/總額度，改為顯示領取進度
              if (laptopStatus.ongoingApplicationInfo) {
                laptopInstallmentInfo = {
                  receivedCount: laptopStatus.ongoingApplicationInfo.receivedCount,
                  receivedAmount: laptopStatus.ongoingApplicationInfo.receivedAmount,
                  approvedAmount: laptopStatus.ongoingApplicationInfo.approvedAmount,
                };
              }

              // 判斷資格：滿一年 + 沒有正在領取中的申請
              let eligible = true;
              let ineligibleReason = '';

              if (!oneYearCompleted) {
                eligible = false;
                ineligibleReason = 'Requires 1 year';
              } else if (laptopStatus.hasOngoingApplication) {
                eligible = false;
                ineligibleReason = 'Previous not completed';
              }

              subsidies.push({
                type,
                displayName: config.displayName,
                totalLimit: 0, // 筆電補助不顯示總額度
                usedAmount: laptopUsedAmount,
                availableAmount: 0, // 筆電補助不顯示可用額度
                eligible,
                ineligibleReason,
                annualLimit: config.annualLimit,
                laptopInstallmentInfo,
              });

              return; // 跳過後續的一般處理邏輯
            }

            // 健檢補助：年資累進終身累計制（水桶模型）
            // 每滿一年加 yearlyIncrement，可用餘額上限 maxAvailable，超過即拋棄
            if (type === SubsidyType.HealthCheck && config.lifetimeCumulative) {
              const completedYears = this.calculateCompletedYears(startDateObj, today);
              const applications = lifetimeHealthCheck?.applications || [];

              // 使用水桶模型模擬：逐年加額、扣除使用量、超過上限拋棄
              const maxCap = config.maxAvailable ?? policy.healthCheckMaxAvailable;
              availableAmount = this.calculateHealthCheckBalance(
                startDateObj,
                applications,
                config.yearlyIncrement ?? config.annualLimit,
                maxCap,
                today
              );
              totalLimit = maxCap;

              // 已使用：回調兩年內的核准紀錄（對應 maxAvailable = 2 年份額度）
              const twoYearsAgo = addYears(today, -2);
              const recentUsed = applications
                .filter((app) => app.applicationDate instanceof Timestamp &&
                  !isBefore((app.applicationDate as Timestamp).toDate(), twoYearsAgo))
                .reduce((sum, app) => sum + (app.approvedAmount || 0), 0);

              // 判斷資格
              let eligible = true;
              let ineligibleReason = '';

              if (completedYears < 1) {
                eligible = false;
                ineligibleReason = 'Requires 1 year';
              } else if (availableAmount <= 0) {
                eligible = false;
                ineligibleReason = 'Quota exceeded';
              }

              subsidies.push({
                type,
                displayName: config.displayName,
                totalLimit,
                usedAmount: recentUsed,
                availableAmount: Math.max(0, availableAmount),
                eligible,
                ineligibleReason,
                annualLimit: config.annualLimit,
              });
            } else {
              availableAmount = config.annualLimit - usedAmount;

              // 判斷資格
              let eligible = true;
              let ineligibleReason = '';

              if (config.requiresFullYear && !oneYearCompleted) {
                eligible = false;
                ineligibleReason = 'Requires 1 year';
              } else if (config.requiresProbationEnd && !probationPassed) {
                eligible = false;
                ineligibleReason = 'Requires probation (90d)';
              } else if (availableAmount <= 0) {
                eligible = false;
                ineligibleReason = 'Quota exceeded';
              }

              subsidies.push({
                type,
                displayName: config.displayName,
                totalLimit,
                usedAmount,
                availableAmount: Math.max(0, availableAmount),
                eligible,
                ineligibleReason,
                annualLimit: config.annualLimit,
              });
            }
          }
        });

        // 將兩類統計合併成單一共用池額度卡；AI Tool 不建立個別額度設定或卡片。
        const trainingDetail = subsidies.find(
          (s) => s.type === SubsidyType.Training
        );
        const aiToolUsed = currentStats.byType.find(
          (stats) => stats.type === SubsidyType.AITool
        )?.totalAmount || 0;

        if (trainingDetail) {
          const trainingOnlyUsed = trainingDetail.usedAmount;
          const sharedQuota = calculateTrainingAiSharedQuota(
            trainingOnlyUsed,
            aiToolUsed,
            policy.trainingAiSharedLimit
          );

          trainingDetail.usedAmount = sharedQuota.usedAmount;
          trainingDetail.totalLimit = sharedQuota.totalLimit;
          trainingDetail.availableAmount = sharedQuota.availableAmount;
          trainingDetail.aiToolUsedAmount = sharedQuota.aiToolUsedAmount;
          trainingDetail.trainingOnlyUsedAmount = sharedQuota.trainingUsedAmount;

          // 更新資格狀態
          if (trainingDetail.availableAmount <= 0 && trainingDetail.eligible) {
            trainingDetail.eligible = false;
            trainingDetail.ineligibleReason = 'Quota exceeded';
          }
          trainingDetail.note = `Training 與 AI Tool 共用年度池：${sharedQuota.totalLimit.toLocaleString()}（無個別子上限）`;
        }

        return {
          userId,
          period,
          yearsOfService,
          probationPassed,
          oneYearCompleted,
          subsidies,
        };
      })
    );
  }
}

/**
 * 補助限額配置
 */
export interface SubsidyLimitConfig {
  annualLimit: number;
  requiresFullYear: boolean;
  requiresProbationEnd: boolean;
  canCarryOver: boolean;
  maxCarryOver?: number;
  yearlyIncrement?: number;
  maxAvailable?: number;
  lifetimeCumulative?: boolean;
  displayName: string;
}

/**
 * 到職日週年期間
 */
export interface AnniversaryPeriod {
  periodStart: Date;
  periodEnd: Date;
  isCurrentPeriod: boolean;
  fiscalYear: number;
}

/**
 * 補助限額詳情
 *
 * 數值依當下生效的 SubsidyLimitPolicy（見 SUBSIDY_LIMIT_POLICIES）。
 *
 * HealthCheck 類型：
 * - totalLimit = healthCheckMaxAvailable（固定上限，水桶模型餘額上限）
 * - availableAmount = 水桶模型計算之可用餘額（每年 +healthCheckYearlyIncrement，超額拋棄）
 * - usedAmount = 近兩年內已核准健檢補助總額（對應 maxAvailable = 2 年份額度）
 * - 進度條：usedAmount / (usedAmount + availableAmount)
 *
 * Training + AI Tool 共用池卡片：
 * - usedAmount = Training 實際用量 + AITool 實際用量（合併顯示）
 * - totalLimit = trainingAiSharedLimit（單一共用年度池，無個別子上限）
 * - availableAmount = max(0, totalLimit − Training 用量 − AI Tool 用量)
 * - aiToolUsedAmount / trainingOnlyUsedAmount 供堆疊進度條分色顯示
 * - subsidies 不另外回傳 AITool 額度卡
 */
export interface SubsidyLimitDetail {
  type: SubsidyType;
  displayName: string;
  totalLimit: number;
  usedAmount: number;
  availableAmount: number;
  eligible: boolean;
  ineligibleReason: string;
  annualLimit: number;
  note?: string;
  laptopInstallmentInfo?: LaptopInstallmentInfo;
  /** Training 進度條用：AI Tool 已使用金額（包含在 Training 合計中） */
  aiToolUsedAmount?: number;
  /** Training 進度條用：純 Training 已使用金額 */
  trainingOnlyUsedAmount?: number;
}

export interface TrainingAiSharedQuota {
  totalLimit: number;
  usedAmount: number;
  availableAmount: number;
  trainingUsedAmount: number;
  aiToolUsedAmount: number;
}

/**
 * 使用者補助限額狀態
 */
export interface UserSubsidyLimitStatus {
  userId: string;
  period: AnniversaryPeriod;
  yearsOfService: number;
  probationPassed: boolean;
  oneYearCompleted: boolean;
  subsidies: SubsidyLimitDetail[];
}

/**
 * 筆電補助領取狀態
 */
export interface LaptopInstallmentStatus {
  totalReceivedAmount: number;
  totalReceivedCount: number;
  hasOngoingApplication: boolean;
  ongoingApplicationInfo: {
    receivedCount: number;
    receivedAmount: number;
    approvedAmount: number;
  } | null;
}

/**
 * 筆電補助領取資訊（用於顯示）
 */
export interface LaptopInstallmentInfo {
  receivedCount: number;
  receivedAmount: number;
  approvedAmount: number;
}

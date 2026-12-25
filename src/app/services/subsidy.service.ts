import { inject, Injectable } from '@angular/core';
import {
  DocumentReference,
  FieldValue,
  Firestore,
  Timestamp,
  addDoc,
  and,
  collection,
  collectionData,
  collectionGroup,
  doc,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  where,
} from '@angular/fire/firestore';
import { from, map, Observable, of, switchMap } from 'rxjs';
import { AttachmentService } from './attachment.service';
import { AttachmentMetadata } from '../attachments/attachment.models';
import { ClockService } from './clock.service';
import { isSameRange, monthOf } from '../utils/date-range';
import { serverCollectionData, serverSnapshots } from '../utils/server-snapshots';

export interface SelectOption {
  text: string;
  value: number;
}

export function calculateLaptopSubsidyPlan(invoiceAmount: number) {
  const totalSubsidy = Math.min(invoiceAmount * 0.8, 54000);
  const installmentAmounts: number[] = [];
  let remainingAmount = totalSubsidy;

  for (let installmentNumber = 1; installmentNumber <= 36; installmentNumber++) {
    let amount = 0;
    if (installmentNumber <= 12) {
      amount = Math.min(1000, remainingAmount);
    } else if (installmentNumber <= 24) {
      amount = Math.min(1500, remainingAmount);
    } else {
      amount = Math.min(2000, remainingAmount);
    }

    installmentAmounts.push(amount);
    remainingAmount -= amount;

    if (remainingAmount <= 0) {
      break;
    }
  }

  return {
    totalSubsidy,
    installmentAmounts,
  };
}

export function hasOutstandingLaptopInstallments(
  invoiceAmount: number,
  recordedInstallmentCount: number
): boolean {
  const subsidyInfo = calculateLaptopSubsidyPlan(invoiceAmount);
  return (
    subsidyInfo.totalSubsidy > 0 &&
    recordedInstallmentCount < subsidyInfo.installmentAmounts.length
  );
}

export function countRecordedInstallments(lastInstallmentNumbers: number[]): number {
  return [...lastInstallmentNumbers]
    .sort((a, b) => b - a)
    .reduce(
      (count, installmentNumber, laterInstallments) =>
        Math.max(count, installmentNumber + laterInstallments),
      0
    );
}

@Injectable({
  providedIn: 'root',
})
export class SubsidyService {
  readonly firestore: Firestore = inject(Firestore);
  private readonly attachmentService = inject(AttachmentService);
  private readonly clock = inject(ClockService);

  // 補助類型顯示名稱對應
  private readonly typeNameMap: Record<SubsidyType, string> = {
    [SubsidyType.Laptop]: '筆電補助',
    [SubsidyType.HealthCheck]: '健康檢查',
    [SubsidyType.Training]: '訓練課程',
    [SubsidyType.AITool]: 'AI 工具',
    [SubsidyType.Travel]: '旅遊補助',
  };

  readonly typeList = Object.keys(SubsidyType)
    .filter((key) => isNaN(Number(key)))
    .map((key) => {
      const value = SubsidyType[key as keyof typeof SubsidyType];
      return {
        text: this.typeNameMap[value],
        value: value,
      } as SelectOption;
    });

  create(formValue: any, actorUid: string, files: readonly File[] = []) {
    const data = {
      ...formValue,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    return this.attachmentService.createRequest({
      kind: 'subsidy', collectionName: 'subsidyApplications', data,
      actorUid, files,
    });
  }

  update(
    formValue: any,
    originValue: any,
    actorUid: string,
    files: File[] = [],
    removedAttachmentIds: string[] = []
  ): Observable<any> {
    // updatedAt 由 AttachmentService 在同一 transaction 統一寫入，不納入業務欄位 diff。
    const data = { ...formValue };
    const diff = this.diff(data, originValue);
    if (!diff && !files.length && !removedAttachmentIds.length) {
      return of(null);
    }
    // 只有附件異動時仍需進入 transaction；空 patch 只寫 attachments、updatedAt 與附件專屬 audit。
    return this.attachmentService.updateRequest({
      kind: 'subsidy', collectionName: 'subsidyApplications', requestId: originValue.id,
      patch: diff ?? {}, ownerUid: originValue.userId, actorUid,
      changes: {
        existingAttachmentIds: (originValue.attachments ?? []).map((attachment: AttachmentMetadata) => attachment.id),
        newFiles: files,
        removedAttachmentIds,
      },
    });
  }

  updateStatus(
    data: SubsidyApplication,
    status: SubsidyStatus,
    actionBy: string,
    approvedAmount?: number
  ) {
    const diff: any = { status, updatedAt: serverTimestamp() };
    if (approvedAmount !== undefined) {
      diff.approvedAmount = approvedAmount;
    }

    const auditTrail: SubsidyAuditTrail = {
      action: '狀態變更',
      actionBy: actionBy,
      actionDateTime: serverTimestamp(),
      previousStatus: data.status,
      newStatus: status,
      content: JSON.stringify(diff),
    };

    return from(
      runTransaction(this.firestore, async (transaction) => {
        const subsidyDocRef = doc(
          this.firestore,
          'subsidyApplications',
          data.id!
        );
        const auditTrailRef = doc(collection(subsidyDocRef, 'auditTrail'));
        transaction.update(subsidyDocRef, diff).set(auditTrailRef, auditTrail);
      })
    );
  }

  getMyApplications(userId: string): Observable<SubsidyApplication[]> {
    const collectRef = collection(this.firestore, 'subsidyApplications');
    return collectionData(
      query(
        collectRef,
        where('userId', '==', userId),
        orderBy('applicationDate', 'desc')
      ),
      { idField: 'id' }
    ) as Observable<SubsidyApplication[]>;
  }

  getMyApplicationsByType(
    userId: string,
    type: SubsidyType
  ): Observable<SubsidyApplication[]> {
    const collectRef = collection(this.firestore, 'subsidyApplications');
    return collectionData(
      query(
        collectRef,
        and(where('userId', '==', userId), where('type', '==', type)),
        orderBy('applicationDate', 'desc')
      ),
      { idField: 'id' }
    ) as Observable<SubsidyApplication[]>;
  }

  getPendingApplications(): Observable<SubsidyApplication[]> {
    const collectRef = collection(this.firestore, 'subsidyApplications');
    return collectionData(
      query(
        collectRef,
        where('status', '==', 'pending'),
        orderBy('applicationDate', 'desc')
      ),
      { idField: 'id' }
    ) as Observable<SubsidyApplication[]>;
  }

  getOutstandingLaptopApplications(): Observable<SubsidyApplication[]> {
    const collectRef = collection(this.firestore, 'subsidyApplications');
    const approvedLaptopApplications$ = serverCollectionData<SubsidyApplication>(
      query(
        collectRef,
        and(
          where('status', '==', 'approved'),
          where('type', '==', SubsidyType.Laptop)
        ),
        orderBy('applicationDate', 'asc')
      )
    );

    return approvedLaptopApplications$.pipe(
      switchMap((applications) => {
        const payableApplications = applications.filter(({ invoiceAmount }) =>
          hasOutstandingLaptopInstallments(invoiceAmount ?? 0, 0)
        );

        if (payableApplications.length === 0) {
          return of([]);
        }

        const shortestPlanLength = Math.min(
          ...payableApplications.map(
            ({ invoiceAmount }) =>
              calculateLaptopSubsidyPlan(invoiceAmount ?? 0).installmentAmounts.length
          )
        );

        return this.getLastInstallmentNumbers(shortestPlanLength).pipe(
          map((lastNumbers) =>
            payableApplications
              .filter(({ id, invoiceAmount }) =>
                hasOutstandingLaptopInstallments(
                  invoiceAmount ?? 0,
                  countRecordedInstallments(lastNumbers.get(id) ?? [])
                )
              )
              .reverse()
          )
        );
      })
    );
  }

  private getLastInstallmentNumbers(
    shortestPlanLength: number
  ): Observable<Map<string, number[]>> {
    const installmentsNearCompletion = query(
      collectionGroup(this.firestore, 'installments'),
      where('installmentNumber', '>=', shortestPlanLength - 1)
    );
    return serverSnapshots(installmentsNearCompletion).pipe(
      map(({ docs }) => {
        const numbersByApplication = new Map<string, number[]>();
        docs.forEach((installment) => {
          const applicationId = installment.ref.parent.parent!.id;
          const numbers = numbersByApplication.get(applicationId) ?? [];
          numbersByApplication.set(applicationId, [
            ...numbers,
            installment.get('installmentNumber'),
          ]);
        });
        return numbersByApplication;
      })
    );
  }

  searchByTypeAndDate(
    type: SubsidyType | null,
    startDate: Date,
    endDate: Date
  ): Observable<SubsidyApplication[]> {
    const collectRef = collection(this.firestore, 'subsidyApplications');
    const startTimestamp = Timestamp.fromDate(startDate);
    const endTimestamp = Timestamp.fromDate(endDate);

    const constraints = [
      where('applicationDate', '>=', startTimestamp),
      where('applicationDate', '<', endTimestamp),
    ];

    if (type !== null) {
      constraints.unshift(where('type', '==', type));
    }

    return collectionData(
      query(collectRef, ...constraints, orderBy('applicationDate', 'desc')),
      { idField: 'id' }
    ) as Observable<SubsidyApplication[]>;
  }

  getCurrentMonthApplications(
    type: SubsidyType | null = null,
  ): Observable<SubsidyApplication[]> {
    return this.clock
      .select(monthOf, isSameRange)
      .pipe(
        switchMap(({ start, endExclusive }) =>
          this.searchByTypeAndDate(type, start, endExclusive),
        ),
      );
  }

  recordInstallment(
    applicationId: string,
    installmentNumber: number,
    amount: number,
    recordedBy: string
  ): Observable<void> {
    const installment: Omit<LaptopInstallment, 'id'> = {
      installmentNumber,
      receivedDate: serverTimestamp(),
      amount,
      recordedBy,
      createdAt: serverTimestamp(),
    };

    const subsidyDocRef = doc(
      this.firestore,
      'subsidyApplications',
      applicationId
    );
    const installmentsRef = collection(subsidyDocRef, 'installments');

    return from(addDoc(installmentsRef, installment)).pipe(
      switchMap(() => of(void 0))
    );
  }

  getInstallments(applicationId: string): Observable<LaptopInstallment[]> {
    const subsidyDocRef = doc(
      this.firestore,
      'subsidyApplications',
      applicationId
    );
    const installmentsRef = collection(subsidyDocRef, 'installments');
    return serverCollectionData<LaptopInstallment>(
      query(installmentsRef, orderBy('installmentNumber', 'asc'))
    );
  }

  addAuditTrail(
    docRef: DocumentReference,
    auditTrail: SubsidyAuditTrail
  ): Observable<any> {
    return from(addDoc(collection(docRef, 'auditTrail'), auditTrail));
  }

  getAuditTrail(id: string): Observable<SubsidyAuditTrail[]> {
    const subsidyDocRef = doc(this.firestore, 'subsidyApplications', id);
    const auditTrailCollection = collection(subsidyDocRef, 'auditTrail');
    return collectionData(
      query(auditTrailCollection, orderBy('actionDateTime', 'desc')),
      { idField: 'id' }
    ) as Observable<SubsidyAuditTrail[]>;
  }

  /**
   * 計算筆電補助的總額和每期金額
   * 規則：
   * - 補助總額 = min(發票金額 * 0.8, 54000)
   * - 第1~12期：1000/期
   * - 第13~24期：1500/期
   * - 第25~36期：2000/期
   */
  calculateLaptopSubsidy(invoiceAmount: number) {
    return calculateLaptopSubsidyPlan(invoiceAmount);
  }

  /**
   * 取得特定期數的筆電補助金額
   */
  getLaptopInstallmentAmount(installmentNumber: number, invoiceAmount: number): number {
    const { installmentAmounts } = this.calculateLaptopSubsidy(invoiceAmount);
    return installmentAmounts[installmentNumber - 1] || 0;
  }

  private diff(targetValue: any, originValue: any) {
    const target = { ...targetValue };
    const origin = { ...originValue };

    let diff = {} as any;
    let changed = false;
    Object.keys(target).forEach((key) => {
      if (target[key] != origin[key]) {
        diff[key] = target[key];
        changed = true;
      }
    });

    return changed ? diff : null;
  }
}

export interface SubsidyApplication {
  id?: string;
  userId: string;
  type: SubsidyType;
  status: SubsidyStatus;
  applicationDate: Timestamp | FieldValue;
  approvedAmount?: number;
  createdAt: Timestamp | FieldValue;
  updatedAt: Timestamp | FieldValue;

  content?: string;
  invoiceAmount?: number;

  quarter?: 1 | 2 | 3 | 4;
  carryOverAmount?: number;
  attachments?: AttachmentMetadata[];
}

export enum SubsidyType {
  Laptop = 1,
  HealthCheck = 2,
  Training = 3,
  AITool = 4,
  Travel = 5,
}

export type SubsidyStatus = 'pending' | 'approved' | 'rejected';

export interface LaptopInstallment {
  id?: string;
  installmentNumber: number;
  receivedDate: Timestamp | FieldValue;
  amount: number;
  recordedBy: string;
  createdAt: Timestamp | FieldValue;
}

export interface SubsidyAuditTrail {
  id?: string;
  /** 舊資料（英文）與新資料（中文）皆合法，顯示層統一用 getActionLabel() 轉換 */
  action: 'create' | 'update' | 'status_change' | '建立' | '更新' | '狀態變更';
  actionBy: string;
  actionDateTime: Timestamp | FieldValue;
  content?: string;
  previousStatus?: SubsidyStatus;
  newStatus?: SubsidyStatus;
}

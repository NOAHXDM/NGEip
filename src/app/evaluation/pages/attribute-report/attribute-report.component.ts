/**
 * AttributeReportComponent（T029）
 *
 * 受評者個人職場屬性報告頁面。
 * 路由：/evaluation/my-report
 *
 * 功能：
 *  - 週期選擇器 MatSelect
 *  - 整體評語與具體回饋滾動檢視
 *  - FR-015：評核人數不足警示（validEvaluatorCount < 5）
 *  - 基本資訊卡：CareerArchetypeBadgeComponent、totalScore、validEvaluatorCount
 *  - RadarChartComponent（6 軸分數，小數兩位）
 *  - FR-017：職等及格行為標準說明（依 jobRank J/M/S）
 *  - TrendLineChartComponent（歷史折線圖）
 *  - 「最終結果尚未發布」banner（status=preview 時）
 *  - 空狀態（無快照資料）
 */

import {
  Component,
  ElementRef,
  OnInit,
  ViewChild,
  computed,
  inject,
  signal,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatExpansionModule } from '@angular/material/expansion';
import { MatSelectModule } from '@angular/material/select';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';

import {
  AttributeKey,
  AttributeScores,
  EvaluationCycle,
  EvaluationFeedbackInsight,
  PeriodDataPoint,
  RadarAxis,
  UserAttributeSnapshot,
} from '../../models/evaluation.models';
import { EvaluationCycleService } from '../../services/evaluation-cycle.service';
import { UserAttributeSnapshotService } from '../../services/user-attribute-snapshot.service';
import { RadarChartComponent } from '../../components/radar-chart/radar-chart.component';
import { TrendLineChartComponent } from '../../components/trend-line-chart/trend-line-chart.component';
import { CareerArchetypeBadgeComponent } from '../../components/career-archetype-badge/career-archetype-badge.component';
import { UserJourneyTimelineComponent } from '../../../journey-timeline/components/user-journey-timeline.component';
import { UserService } from '../../../services/user.service';

// ── 職等及格說明 ──────────────────────────────────────────────────────────────

const JOB_RANK_DESCRIPTIONS: Record<
  string,
  { title: string; description: string }
> = {
  J: {
    title: '初階（J）達標說明',
    description:
      '初階員工的基本達標標準：各屬性分數平均達 6 分以上（及格線），能在指導下完成日常工作任務，' +
      '具備基礎溝通與協作能力。建議持續精進技術深度與主動性，以達成中階晉升條件。',
  },
  M: {
    title: '中階（M）達標說明',
    description:
      '中階員工達標標準：六大屬性整體均衡，核心屬性（EXE、COL）建議達 7 分以上。' +
      '具備獨立解決問題的能力，能帶領小組協作並主動分享知識。' +
      '如有 2 項以上屬性低於 6 分，建議制定個人成長計畫。',
  },
  S: {
    title: '資深（S）達標說明',
    description:
      '資深員工達標標準：六大屬性全面均衡且高標，多數屬性應達 7.5 分以上。' +
      '能在組織層面發揮影響力，主導跨部門協作，並具備創新思維與策略洞察力。' +
      '建議以「勇者 Hero」原型為長期目標（全屬性 ≥ 8）。',
  },
};

// ── 屬性 key → 中文標籤 ───────────────────────────────────────────────────────

const ATTRIBUTE_DISPLAY: Record<AttributeKey, string> = {
  EXE: '執行力',
  INS: '洞察力',
  ADP: '應變力',
  COL: '協作力',
  STB: '穩定力',
  INN: '創新力',
};

const ATTRIBUTE_KEYS: AttributeKey[] = [
  'EXE',
  'INS',
  'ADP',
  'COL',
  'STB',
  'INN',
];

// ── 元件 ──────────────────────────────────────────────────────────────────────

@Component({
  selector: 'app-attribute-report',
  standalone: true,
  imports: [
    MatButtonToggleModule,
    MatExpansionModule,
    MatSelectModule,
    MatFormFieldModule,
    MatIconModule,
    TrendLineChartComponent,
    CareerArchetypeBadgeComponent,
    UserJourneyTimelineComponent,
  ],
  templateUrl: './attribute-report.component.html',
  styleUrl: './attribute-report.component.scss',
})
export class AttributeReportComponent implements OnInit {
  private readonly snapshotService = inject(UserAttributeSnapshotService);
  private readonly cycleService = inject(EvaluationCycleService);
  private readonly userService = inject(UserService);

  readonly currentUser = toSignal(this.userService.currentUser$);
  readonly personalEventPermissions = {
    canCreate: false,
    canUpdate: false,
    canDelete: false,
  } as const;

  readonly attributeKeys = ATTRIBUTE_KEYS;

  // ── 狀態 ──────────────────────────────────────────────────────────────────

  isLoading = signal(true);
  selectedCycleId = signal<string | null>(null);
  showRawScores = signal(false);
  private insightsPanelElement: HTMLDivElement | null = null;

  @ViewChild('insightsScrollPanel')
  set insightsScrollPanel(ref: ElementRef<HTMLDivElement> | undefined) {
    this.insightsPanelElement = ref?.nativeElement ?? null;
  }

  // ── 快照資料（來自 service） ──────────────────────────────────────────────

  private readonly snapshots$ = this.snapshotService.getMySnapshots();
  allSnapshots = toSignal(this.snapshots$, {
    initialValue: [] as UserAttributeSnapshot[],
  });
  allCycles = toSignal(this.cycleService.getCycles(), {
    initialValue: [] as EvaluationCycle[],
  });

  // ── 衍生計算值 ────────────────────────────────────────────────────────────

  hasSnapshots = computed(() => this.allSnapshots().length > 0);

  /** 目前選中的快照 */
  currentSnapshot = computed<UserAttributeSnapshot | null>(() => {
    const cycleId = this.selectedCycleId();
    if (!cycleId) return null;
    return this.allSnapshots().find((s) => s.cycleId === cycleId) ?? null;
  });

  /** 目前整體評語 */
  currentComments = computed<string[]>(() => {
    const snapshot = this.currentSnapshot();
    if (!snapshot) return [];
    return snapshot.overallComments ?? [];
  });

  currentFeedbackInsights = computed<EvaluationFeedbackInsight[]>(() => {
    const snapshot = this.currentSnapshot();
    if (!snapshot) return [];
    return snapshot.feedbackInsights ?? [];
  });

  feedbackInsightCount = computed<number>(
    () => this.currentFeedbackInsights().length,
  );

  /** 是否有原始加總平均分數資料 */
  hasRawData = computed<boolean>(() => {
    const snapshot = this.currentSnapshot();
    if (!snapshot) return false;
    return !!snapshot.rawAttributes;
  });

  /** 目前顯示的屬性分數（依 toggle 切換） */
  displayAttributes = computed<AttributeScores>(() => {
    const snapshot = this.currentSnapshot();
    if (!snapshot) return { EXE: 0, INS: 0, ADP: 0, COL: 0, STB: 0, INN: 0 };
    if (this.showRawScores() && snapshot.rawAttributes) {
      return snapshot.rawAttributes;
    }
    return (
      snapshot.attributes ?? { EXE: 0, INS: 0, ADP: 0, COL: 0, STB: 0, INN: 0 }
    );
  });

  /** 目前顯示的總分（依 toggle 切換） */
  displayTotalScore = computed<number>(() => {
    const snapshot = this.currentSnapshot();
    if (!snapshot) return 0;
    if (this.showRawScores() && snapshot.rawTotalScore != null) {
      return snapshot.rawTotalScore;
    }
    return snapshot.totalScore ?? 0;
  });

  /** 目前雷達圖 axes */
  currentRadarAxes = computed<RadarAxis[]>(() => {
    const snapshot = this.currentSnapshot();
    if (!snapshot) return [];

    const attrs = this.displayAttributes();
    return ATTRIBUTE_KEYS.map((key) => ({
      key,
      label: `${key} ${ATTRIBUTE_DISPLAY[key]}`,
      value: attrs[key] ?? 0,
      passingMark: 6,
    }));
  });

  /** 歷史趨勢資料 */
  trendData = computed<PeriodDataPoint[]>(() => {
    const snapshots = [...this.allSnapshots()].reverse(); // 由舊到新
    const useRaw = this.showRawScores();
    return snapshots.map((s) => ({
      cycleLabel: s.cycleId,
      scores:
        useRaw && s.rawAttributes
          ? s.rawAttributes
          : (s.attributes ?? {
              EXE: 0,
              INS: 0,
              ADP: 0,
              COL: 0,
              STB: 0,
              INN: 0,
            }),
    }));
  });

  private readonly cycleNameById = computed<Record<string, string>>(() => {
    return this.allCycles().reduce(
      (acc, cycle) => {
        acc[cycle.id] = cycle.name;
        return acc;
      },
      {} as Record<string, string>,
    );
  });

  /** 職等達標說明 */
  rankDescription = computed(() => {
    const snapshot = this.currentSnapshot();
    if (!snapshot) return null;
    const rank = snapshot.jobRank;
    return JOB_RANK_DESCRIPTIONS[rank] ?? null;
  });

  // ── 生命週期 ──────────────────────────────────────────────────────────────

  ngOnInit(): void {
    // 監聽快照，自動選擇最新週期
    this.snapshots$.subscribe((snapshots) => {
      this.isLoading.set(false);
      if (snapshots.length > 0 && !this.selectedCycleId()) {
        this.selectedCycleId.set(snapshots[0].cycleId);
      }
    });
  }

  // ── 事件處理 ──────────────────────────────────────────────────────────────

  onCycleChange(cycleId: string): void {
    this.selectedCycleId.set(cycleId);
    if (this.insightsPanelElement) {
      this.insightsPanelElement.scrollTop = 0;
    }
  }

  getCycleLabel(cycleId: string): string {
    return this.cycleNameById()[cycleId] ?? cycleId;
  }

  getAttributeLabel(key: AttributeKey): string {
    return ATTRIBUTE_DISPLAY[key];
  }

  /** Firestore 文件欄位可能缺失，提供 runtime 安全的 toFixed(2) */
  safeScore(value: number | undefined | null): string {
    return (value ?? 0).toFixed(2);
  }

  safeNum(value: number | undefined | null): number {
    return value ?? 0;
  }
}

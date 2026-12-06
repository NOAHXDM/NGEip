/**
 * EvaluationOverviewAdminComponent（v11）
 *
 * 管理者評核總覽頁面。路由：/evaluation/admin/overview（authGuard＋adminGuard）
 *
 * 版面（v11 overview／overview-operations，明細沿用 v10 overview-detail）：
 *  - 頁首右側 outlined「週期操作」選單：重新結算加總平均分數…、重新結算職業原型…、結束並發布…
 *  - 週期選擇、完成率（文字＋進度條）、原始／Z-score Segmented Button、排名視圖
 *  - 摘要表整列點擊展開明細（尾端箭頭）；手機為卡片
 *  - 所有重算／發布皆以確認 Dialog 執行，失敗保留 Dialog 並顯示原因
 *
 * 讀取成本：
 *  - 週期清單只監聽一次（toSignal）；受評者姓名取自 UserService.list$ 的共用快取，
 *    不再逐筆讀取 users 文件。
 *  - 考評表於展開時才讀取並快取；重算後只重載快照，保留已展開列與已讀取的考評表。
 */

import { DatePipe, DecimalPipe } from '@angular/common';
import {
  Component,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatDialog } from '@angular/material/dialog';
import { MatDividerModule } from '@angular/material/divider';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule } from '@angular/material/menu';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatSnackBar } from '@angular/material/snack-bar';
import { firstValueFrom, map } from 'rxjs';

import { UserService } from '../../../services/user.service';
import {
  ActionConfirmDialogComponent,
  ActionConfirmDialogData,
  ActionConfirmResult,
} from '../../components/action-confirm-dialog/action-confirm-dialog.component';
import { CareerArchetypeBadgeComponent } from '../../components/career-archetype-badge/career-archetype-badge.component';
import {
  CycleStatus,
  EvaluationCycle,
  EvaluationForm,
  UserAttributeSnapshot,
} from '../../models/evaluation.models';
import { EvaluationCycleService } from '../../services/evaluation-cycle.service';
import { EvaluationFormService } from '../../services/evaluation-form.service';
import { UserAttributeSnapshotService } from '../../services/user-attribute-snapshot.service';
import { completionRate } from '../../utils/cycle-period.util';
import {
  CyclePublishConfirmDialogComponent,
  CyclePublishConfirmDialogData,
} from '../evaluation-cycles-admin/cycle-publish-confirm-dialog.component';
import { CYCLE_STATUS_VIEW } from '../../utils/cycle-status';
import {
  ATTRIBUTE_KEYS,
  ATTRIBUTE_LABELS,
  MIN_VALID_EVALUATORS,
  SORT_FIELDS,
  ScoreMode,
  SortField,
  SortOrder,
  anomalyLabels,
  attributeBarPercent,
  displayAttribute,
  displayTotal,
  hasAnomaly,
  scoreGroups,
  sortSnapshots,
} from './overview-view.util';

type LoadState = 'idle' | 'loading' | 'ready' | 'error';

export interface FormsState {
  status: 'loading' | 'ready' | 'error';
  forms: EvaluationForm[];
}

export interface OverviewRow {
  snapshot: UserAttributeSnapshot;
  name: string;
}

@Component({
  selector: 'app-evaluation-overview-admin',
  standalone: true,
  imports: [
    DatePipe,
    DecimalPipe,
    MatButtonModule,
    MatButtonToggleModule,
    MatDividerModule,
    MatIconModule,
    MatMenuModule,
    MatProgressBarModule,
    CareerArchetypeBadgeComponent,
  ],
  templateUrl: './evaluation-overview-admin.component.html',
  styleUrl: './evaluation-overview-admin.component.scss',
})
export class EvaluationOverviewAdminComponent {
  private readonly cycleService = inject(EvaluationCycleService);
  private readonly snapshotService = inject(UserAttributeSnapshotService);
  private readonly formService = inject(EvaluationFormService);
  private readonly dialog = inject(MatDialog);
  private readonly snackBar = inject(MatSnackBar);

  readonly sortFields = SORT_FIELDS;
  readonly attributeKeys = ATTRIBUTE_KEYS;
  readonly attributeLabels = ATTRIBUTE_LABELS;
  readonly minValidEvaluators = MIN_VALID_EVALUATORS;

  // ── 狀態 ──────────────────────────────────────────────────────────────

  readonly selectedCycleId = signal<string | null>(null);
  readonly loadState = signal<LoadState>('idle');
  readonly snapshots = signal<UserAttributeSnapshot[]>([]);
  readonly expanded = signal<ReadonlySet<string>>(new Set());
  readonly formsByUser = signal<ReadonlyMap<string, FormsState>>(new Map());
  readonly scoreMode = signal<ScoreMode>('zscore');
  readonly rankingView = signal(false);
  readonly sortField = signal<SortField>('totalScore');
  readonly sortOrder = signal<SortOrder>('desc');

  /** 每次載入遞增；較舊的請求回來時直接丟棄，避免快速切換週期時資料錯置 */
  private loadToken = 0;

  // ── 資料 ──────────────────────────────────────────────────────────────

  readonly cycles = toSignal(this.cycleService.getCycles(), {
    initialValue: [] as EvaluationCycle[],
  });

  private readonly userNames = toSignal(
    inject(UserService).list$.pipe(
      map((users) => new Map(users.map((user) => [user.uid ?? '', user.name]))),
    ),
    { initialValue: new Map<string, string>() },
  );

  readonly selectedCycle = computed<EvaluationCycle | null>(() => {
    const id = this.selectedCycleId();
    return this.cycles().find((cycle) => cycle.id === id) ?? null;
  });

  /** 目前週期的已完成指派數（#50：由指派 status 即時計算，不再讀週期文件上的計數欄位） */
  readonly completedCount = signal<number | null>(null);

  readonly completion = computed(() => {
    const cycle = this.selectedCycle();
    const count = this.completedCount();
    return cycle && count !== null ? completionRate(count, cycle.totalAssignments) : 0;
  });

  readonly rows = computed<OverviewRow[]>(() =>
    sortSnapshots(
      this.snapshots().map((snapshot) => ({ snapshot, name: this.nameOf(snapshot.userId) })),
      {
        ranking: this.rankingView(),
        field: this.sortField(),
        order: this.sortOrder(),
        mode: this.scoreMode(),
      },
    ),
  );

  readonly sortFieldLabel = computed(
    () => SORT_FIELDS.find((field) => field.value === this.sortField())?.label ?? '總分',
  );

  constructor() {
    // 週期清單載入後自動選擇第一個週期（只在尚未選擇時）。
    effect(() => {
      const cycles = this.cycles();
      untracked(() => {
        if (cycles.length && !this.selectedCycleId()) this.selectCycle(cycles[0].id);
      });
    });
  }

  // ── 顯示輔助 ──────────────────────────────────────────────────────────

  nameOf(uid: string): string {
    return this.userNames().get(uid) ?? '未知使用者';
  }

  statusOf(status: CycleStatus) {
    return CYCLE_STATUS_VIEW[status] ?? CYCLE_STATUS_VIEW.active;
  }

  total(snapshot: UserAttributeSnapshot): number {
    return displayTotal(snapshot, this.scoreMode());
  }

  attribute(snapshot: UserAttributeSnapshot, key: (typeof ATTRIBUTE_KEYS)[number]): number {
    return displayAttribute(snapshot, key, this.scoreMode());
  }

  barPercent(value: number): number {
    return attributeBarPercent(value);
  }

  formsOf(uid: string): FormsState | undefined {
    return this.formsByUser().get(uid);
  }

  rowHasAnomaly(uid: string): boolean {
    const state = this.formsOf(uid);
    return state?.status === 'ready' && hasAnomaly(state.forms);
  }

  anomalies(form: EvaluationForm): string[] {
    return anomalyLabels(form);
  }

  scoreGroups(form: EvaluationForm): [string, string] {
    return scoreGroups(form.scores as unknown as Record<string, number>);
  }

  isExpanded(uid: string): boolean {
    return this.expanded().has(uid);
  }

  // ── 週期與快照 ────────────────────────────────────────────────────────

  selectCycle(cycleId: string): void {
    if (cycleId === this.selectedCycleId() && this.loadState() !== 'error') return;
    this.selectedCycleId.set(cycleId);
    this.expanded.set(new Set());
    this.formsByUser.set(new Map());
    this.completedCount.set(null);
    void this.loadSnapshots();
  }

  /** 重新載入目前週期的快照；保留已展開列與已讀取的考評表 */
  async loadSnapshots(): Promise<void> {
    const cycleId = this.selectedCycleId();
    if (!cycleId) return;
    const token = ++this.loadToken;
    this.loadState.set('loading');
    try {
      const snapshots = await firstValueFrom(this.snapshotService.getAllSnapshotsByCycle(cycleId));
      if (token !== this.loadToken) return;
      this.snapshots.set(snapshots);
      this.loadState.set('ready');
      // 已完成數獨立載入，失敗不影響快照清單（完成率維持 0）
      void this.cycleService
        .getCompletedAssignmentCount(cycleId)
        .then((count) => {
          if (token === this.loadToken) this.completedCount.set(count);
        })
        .catch((err) => {
          console.error('載入已完成數失敗：', err);
        });
    } catch (err) {
      if (token !== this.loadToken) return;
      console.error('載入考評快照失敗：', err);
      this.snapshots.set([]);
      this.loadState.set('error');
    }
  }

  // ── 明細 ──────────────────────────────────────────────────────────────

  toggleRow(uid: string): void {
    const next = new Set(this.expanded());
    if (next.has(uid)) {
      next.delete(uid);
    } else {
      next.add(uid);
      const state = this.formsOf(uid);
      if (!state || state.status === 'error') void this.loadForms(uid);
    }
    this.expanded.set(next);
  }

  async loadForms(uid: string): Promise<void> {
    const cycleId = this.selectedCycleId();
    if (!cycleId) return;
    this.setForms(uid, { status: 'loading', forms: [] });
    try {
      const forms = await firstValueFrom(this.formService.getFormsByEvaluatee(cycleId, uid));
      if (cycleId !== this.selectedCycleId()) return;
      this.setForms(uid, { status: 'ready', forms });
    } catch (err) {
      if (cycleId !== this.selectedCycleId()) return;
      console.error('載入考評表失敗：', err);
      this.setForms(uid, { status: 'error', forms: [] });
    }
  }

  private setForms(uid: string, state: FormsState): void {
    const next = new Map(this.formsByUser());
    next.set(uid, state);
    this.formsByUser.set(next);
  }

  // ── 排名視圖 ──────────────────────────────────────────────────────────

  toggleSortOrder(): void {
    this.sortOrder.set(this.sortOrder() === 'desc' ? 'asc' : 'desc');
  }

  // ── 週期操作（確認 Dialog） ─────────────────────────────────────────

  recalculateRawScores(): void {
    const cycle = this.selectedCycle();
    if (!cycle) return;
    this.runConfirmed(
      {
        title: '重新結算加總平均分數',
        scope: cycle.name,
        message: '將從已提交的考評表重新計算所有受評者的原始平均分數，並覆寫目前的加總平均結果。',
        confirmLabel: '確認重算',
        busyLabel: '重算中…',
        errorMessage: '重新結算失敗，結果維持原狀。請確認連線後重試。',
        action: () => this.cycleService.recalculateRawScores(cycle.id),
      },
      () => '加總平均分數已重新結算',
    );
  }

  recalculateCareerArchetypes(): void {
    const cycle = this.selectedCycle();
    if (!cycle) return;
    this.runConfirmed(
      {
        title: '重新結算職業原型',
        scope: cycle.name,
        message: '將依目前分數重新判定所有受評者的職業原型，並覆寫目前結果。',
        confirmLabel: '確認重算',
        busyLabel: '重算中…',
        errorMessage: '重新結算失敗，結果維持原狀。請確認連線後重試。',
        action: () => this.cycleService.recalculateCareerArchetypes(cycle.id),
      },
      () => '職業原型已重新結算',
    );
  }

  recalculateArchetypeFor(row: OverviewRow, trigger?: HTMLElement): void {
    const cycle = this.selectedCycle();
    if (!cycle) return;
    this.runConfirmed<boolean>(
      {
        title: '重算此人職業原型',
        scope: `${row.name} · ${cycle.name}`,
        message: '只依此受評者目前的分數重新判定職業原型，不影響其他人。',
        confirmLabel: '確認重算',
        busyLabel: '重算中…',
        errorMessage: '重算失敗，結果維持原狀。請確認連線後重試。',
        action: () =>
          this.cycleService.recalculateCareerArchetypeForEvaluatee(cycle.id, row.snapshot.userId),
      },
      (updated) =>
        updated
          ? `已重算「${row.name}」的職業原型`
          : `「${row.name}」缺少可用的考評表或快照，未進行更新`,
      trigger,
    );
  }

  /** 發布確認對話框開啟中（避免 await 期間連點開出多個對話框） */
  private publishing = false;

  async closeAndPublish(): Promise<void> {
    const cycle = this.selectedCycle();
    if (!cycle || cycle.status === 'closed' || this.publishing) return;
    this.publishing = true;
    // 發布決策使用即時計數（#50）；取不到時不以 0 或舊值充數，中止並提示錯誤。
    let completed: number;
    try {
      completed = await this.cycleService.getCompletedAssignmentCount(cycle.id);
    } catch (err) {
      console.error('取得已完成數失敗：', err);
      this.notify('無法取得已完成數，請確認連線後再試。');
      this.publishing = false;
      return;
    }
    try {
      this.dialog
        .open(CyclePublishConfirmDialogComponent, {
          width: '520px',
          maxWidth: 'calc(100vw - 32px)',
          data: {
            cycleId: cycle.id,
            cycleName: cycle.name,
            completedAssignments: completed,
            totalAssignments: cycle.totalAssignments,
          } satisfies CyclePublishConfirmDialogData,
        })
        .afterClosed()
        .subscribe((published) => {
          this.publishing = false;
          if (!published) return;
          this.notify(`已結束並發布「${cycle.name}」`);
          void this.loadSnapshots();
        });
    } catch (err) {
      // dialog.open 同步失敗時復位旗標並提示，不再重新拋出
      this.publishing = false;
      console.error('開啟發布確認對話框失敗：', err);
      this.notify('開啟發布確認對話框失敗，請稍後再試。');
    }
  }

  private runConfirmed<T>(
    data: ActionConfirmDialogData<T>,
    successMessage: (result: T) => string,
    restoreFocusTo?: HTMLElement,
  ): void {
    this.dialog
      .open<ActionConfirmDialogComponent<T>, ActionConfirmDialogData<T>, ActionConfirmResult<T>>(
        ActionConfirmDialogComponent,
        { width: '520px', maxWidth: 'calc(100vw - 32px)', data },
      )
      .afterClosed()
      .subscribe((outcome) => {
        if (outcome) {
          this.notify(successMessage(outcome.result));
          void this.loadSnapshots();
        }
        if (restoreFocusTo) setTimeout(() => restoreFocusTo.focus());
      });
  }

  private notify(message: string): void {
    this.snackBar.open(message, '關閉', { duration: 5000, verticalPosition: 'top' });
  }
}

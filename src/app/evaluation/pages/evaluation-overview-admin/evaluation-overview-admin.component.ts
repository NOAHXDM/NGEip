import { MatMenuModule } from '@angular/material/menu';
/**
 * EvaluationOverviewAdminComponent（T033）
 *
 * 管理者評核總覽頁面。
 * 路由：/evaluation/admin/overview
 *
 * 功能：
 *  - 週期選擇下拉（MatSelect）
 *  - 完成率進度條（completedAssignments / totalAssignments）
 *  - 受評者摘要表格：
 *    - 預設：評核人數、總分與標記；屬性及職業原型放在展開明細
 *    - 可展開查看該受評者的所有考評表明細
 *  - 「開啟排名視圖」toggle：
 *    - 排序欄位選擇（totalScore/EXE/INS/ADP/COL/STB/INN）
 *    - 升降冪選擇
 *    - 顯示名次
 *  - 「結束並發布」按鈕（週期 status=closed 後停用）
 *  - 「重新結算職業原型」：支援週期全量與單一受評者
 *    - 單一受評者操作位於卡片展開區，並顯示最近一次重算時間
 *  - 空狀態引導
 */

import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { firstValueFrom, switchMap, of } from 'rxjs';
import { Firestore, doc, getDoc } from '@angular/fire/firestore';

import { MatCardModule } from '@angular/material/card';
import { MatSelectModule } from '@angular/material/select';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { MatDividerModule } from '@angular/material/divider';
import { MatTooltipModule } from '@angular/material/tooltip';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MatChipsModule } from '@angular/material/chips';
import { MatExpansionModule } from '@angular/material/expansion';
import { DecimalPipe } from '@angular/common';

import {
  AttributeKey,
  EvaluationCycle,
  EvaluationForm,
  UserAttributeSnapshot,
} from '../../models/evaluation.models';
import { EvaluationCycleService } from '../../services/evaluation-cycle.service';
import { UserAttributeSnapshotService } from '../../services/user-attribute-snapshot.service';
import { EvaluationFormService } from '../../services/evaluation-form.service';
import { CareerArchetypeBadgeComponent } from '../../components/career-archetype-badge/career-archetype-badge.component';
import { FirestoreTimestampPipe } from '../../../pipes/firestore-timestamp.pipe';

// ── 排序欄位定義 ──────────────────────────────────────────────────────────────

type SortField = 'totalScore' | AttributeKey;

const SORT_FIELDS: { value: SortField; label: string }[] = [
  { value: 'totalScore', label: '總分' },
  { value: 'EXE', label: 'EXE 執行力' },
  { value: 'INS', label: 'INS 洞察力' },
  { value: 'ADP', label: 'ADP 應變力' },
  { value: 'COL', label: 'COL 協作力' },
  { value: 'STB', label: 'STB 穩定力' },
  { value: 'INN', label: 'INN 創新力' },
];

const ATTRIBUTE_KEYS: AttributeKey[] = [
  'EXE',
  'INS',
  'ADP',
  'COL',
  'STB',
  'INN',
];

// ── 受評者卡片資料結構 ────────────────────────────────────────────────────────

interface EvaluateeCard {
  snapshot: UserAttributeSnapshot;
  evaluateeName: string;
  forms?: EvaluationForm[];
  formsLoaded: boolean;
  isExpanded: boolean;
}

// ── 元件 ──────────────────────────────────────────────────────────────────────

@Component({
  selector: 'app-evaluation-overview-admin',
  standalone: true,
  imports: [
    DecimalPipe,
    MatCardModule,
    MatMenuModule,
    MatSelectModule,
    MatFormFieldModule,
    MatButtonModule,
    MatIconModule,
    MatProgressBarModule,
    MatProgressSpinnerModule,
    MatSlideToggleModule,
    MatDividerModule,
    MatTooltipModule,
    MatChipsModule,
    MatExpansionModule,
    CareerArchetypeBadgeComponent,
    FirestoreTimestampPipe,
  ],
  templateUrl: './evaluation-overview-admin.component.html',
  styleUrl: './evaluation-overview-admin.component.scss',

})
export class EvaluationOverviewAdminComponent implements OnInit {
  private readonly cycleService = inject(EvaluationCycleService);
  private readonly snapshotService = inject(UserAttributeSnapshotService);
  private readonly formService = inject(EvaluationFormService);
  private readonly snackBar = inject(MatSnackBar);
  private readonly firestore = inject(Firestore);

  readonly sortFields = SORT_FIELDS;
  readonly attributeKeys = ATTRIBUTE_KEYS;
  readonly questionKeys = [
    'q1',
    'q2',
    'q3',
    'q4',
    'q5',
    'q6',
    'q7',
    'q8',
    'q9',
    'q10',
  ] as const;

  // ── 狀態 ──────────────────────────────────────────────────────────────────

  selectedCycleId = signal<string | null>(null);
  isLoadingSnapshots = signal(false);
  isClosing = signal(false);
  isRecalculating = signal(false);
  isRecalculatingArchetypes = signal(false);
  recalculatingEvaluateeUid = signal<string | null>(null);
  rankingViewEnabled = signal(false);
  showRawScores = signal(false);
  sortField = signal<SortField>('totalScore');
  sortOrder = signal<'asc' | 'desc'>('desc');

  // ── 資料 ──────────────────────────────────────────────────────────────────

  cycles = toSignal(this.cycleService.getCycles(), {
    initialValue: [] as EvaluationCycle[],
  });
  private readonly _evaluateeCards = signal<EvaluateeCard[]>([]);
  evaluateeCards = this._evaluateeCards.asReadonly();

  // ── 衍生計算 ──────────────────────────────────────────────────────────────

  selectedCycle = computed<EvaluationCycle | null>(() => {
    const id = this.selectedCycleId();
    if (!id) return null;
    return this.cycles().find((c) => c.id === id) ?? null;
  });

  completionRate = computed<number>(() => {
    const cycle = this.selectedCycle();
    if (!cycle || !cycle.totalAssignments) return 0;
    return (cycle.completedAssignments / cycle.totalAssignments) * 100;
  });

  /** 排序後的受評者卡片 */
  sortedCards = computed<EvaluateeCard[]>(() => {
    const cards = [...this._evaluateeCards()];
    if (!this.rankingViewEnabled()) return cards;

    const field = this.sortField();
    const order = this.sortOrder();

    return cards.sort((a, b) => {
      let aVal: number;
      let bVal: number;
      const useRaw = this.showRawScores();

      if (field === 'totalScore') {
        aVal = useRaw
          ? (a.snapshot.rawTotalScore ?? a.snapshot.totalScore ?? 0)
          : (a.snapshot.totalScore ?? 0);
        bVal = useRaw
          ? (b.snapshot.rawTotalScore ?? b.snapshot.totalScore ?? 0)
          : (b.snapshot.totalScore ?? 0);
      } else {
        const aAttrs = useRaw
          ? (a.snapshot.rawAttributes ?? a.snapshot.attributes)
          : a.snapshot.attributes;
        const bAttrs = useRaw
          ? (b.snapshot.rawAttributes ?? b.snapshot.attributes)
          : b.snapshot.attributes;
        aVal = aAttrs?.[field] ?? 0;
        bVal = bAttrs?.[field] ?? 0;
      }

      return order === 'desc' ? bVal - aVal : aVal - bVal;
    });
  });

  // ── 生命週期 ──────────────────────────────────────────────────────────────

  ngOnInit(): void {
    // 自動選擇第一個週期
    this.cycleService.getCycles().subscribe((cycles) => {
      if (cycles.length > 0 && !this.selectedCycleId()) {
        this.onCycleChange(cycles[0].id);
      }
    });
  }

  // ── 事件處理 ──────────────────────────────────────────────────────────────

  async onCycleChange(cycleId: string): Promise<void> {
    this.selectedCycleId.set(cycleId);
    this.isLoadingSnapshots.set(true);
    this._evaluateeCards.set([]);

    try {
      const snapshots = await firstValueFrom(
        this.snapshotService.getAllSnapshotsByCycle(cycleId),
      );

      const cards: EvaluateeCard[] = await Promise.all(
        snapshots.map(async (snapshot) => {
          // 嘗試從 users 集合取得受評者姓名
          const userName = await this.fetchUserName(snapshot.userId);
          return {
            snapshot,
            evaluateeName: userName,
            formsLoaded: false,
            isExpanded: false,
          };
        }),
      );

      this._evaluateeCards.set(cards);
    } finally {
      this.isLoadingSnapshots.set(false);
    }
  }

  async toggleExpandCard(card: EvaluateeCard): Promise<void> {
    card.isExpanded = !card.isExpanded;

    if (card.isExpanded && !card.formsLoaded) {
      const cycleId = this.selectedCycleId();
      if (!cycleId) return;

      const forms = await firstValueFrom(
        this.formService.getFormsByEvaluatee(cycleId, card.snapshot.userId),
      );
      card.forms = forms;
      card.formsLoaded = true;
    }

    // 觸發更新
    this._evaluateeCards.set([...this._evaluateeCards()]);
  }

  async closeAndPublish(): Promise<void> {
    const cycleId = this.selectedCycleId();
    if (!cycleId) return;

    const confirmed = window.confirm(
      `確定要結束並發布週期「${this.selectedCycle()?.name}」嗎？\n` +
        `此操作將計算所有受評者的最終 Z-score 校正分數，且無法復原。`,
    );
    if (!confirmed) return;

    this.isClosing.set(true);
    try {
      await this.cycleService.closeAndPublish(cycleId);
      this.snackBar.open(
        '週期已成功結束並發布！快照狀態已更新為 final。',
        '關閉',
        {
          duration: 5000,
        },
      );
      // 重新載入資料
      await this.onCycleChange(cycleId);
    } catch (error) {
      const msg =
        error instanceof Error ? error.message : '發布失敗，請稍後再試';
      this.snackBar.open(`❌ ${msg}`, '關閉', { duration: 8000 });
    } finally {
      this.isClosing.set(false);
    }
  }

  toggleSortOrder(): void {
    this.sortOrder.set(this.sortOrder() === 'desc' ? 'asc' : 'desc');
  }

  hasAnomaly(card: EvaluateeCard): boolean {
    if (!card.forms || card.forms.length === 0) return false;
    return card.forms.some(
      (f) =>
        f.anomalyFlags.reciprocalHighScore || f.anomalyFlags.outlierEvaluator,
    );
  }

  /** 依 toggle 取得卡片的顯示總分 */
  getDisplayTotalScore(card: EvaluateeCard): number {
    if (this.showRawScores()) {
      return card.snapshot.rawTotalScore ?? card.snapshot.totalScore ?? 0;
    }
    return card.snapshot.totalScore ?? 0;
  }

  /** 依 toggle 取得卡片的單一屬性分數 */
  getDisplayAttrValue(card: EvaluateeCard, key: AttributeKey): number {
    if (this.showRawScores()) {
      return (
        card.snapshot.rawAttributes?.[key] ??
        card.snapshot.attributes?.[key] ??
        0
      );
    }
    return card.snapshot.attributes?.[key] ?? 0;
  }

  /** 觸發重新結算加總平均分數 */
  async recalculateRawScores(): Promise<void> {
    const cycleId = this.selectedCycleId();
    if (!cycleId) return;

    const confirmed = window.confirm(
      `確定要重新結算週期「${this.selectedCycle()?.name}」的加總平均分數嗎？\n` +
        `此操作將從考評表重新計算所有受評者的原始平均分數。`,
    );
    if (!confirmed) return;

    this.isRecalculating.set(true);
    try {
      await this.cycleService.recalculateRawScores(cycleId);
      this.snackBar.open('加總平均分數已重新結算完成！', '關閉', {
        duration: 5000,
      });
      await this.onCycleChange(cycleId);
    } catch (error) {
      const msg =
        error instanceof Error ? error.message : '結算失敗，請稍後再試';
      this.snackBar.open(`❌ ${msg}`, '關閉', { duration: 8000 });
    } finally {
      this.isRecalculating.set(false);
    }
  }

  /** 觸發重新結算職業原型 */
  async recalculateCareerArchetypes(): Promise<void> {
    const cycleId = this.selectedCycleId();
    if (!cycleId) return;

    const confirmed = window.confirm(
      `確定要重新結算週期「${this.selectedCycle()?.name}」的職業原型嗎？\n` +
        `此操作將依據目前分數重新判定所有受評者的職業原型。`,
    );
    if (!confirmed) return;

    this.isRecalculatingArchetypes.set(true);
    try {
      await this.cycleService.recalculateCareerArchetypes(cycleId);
      this.snackBar.open('職業原型已重新結算完成！', '關閉', {
        duration: 5000,
      });
      await this.onCycleChange(cycleId);
    } catch (error) {
      const msg =
        error instanceof Error ? error.message : '結算失敗，請稍後再試';
      this.snackBar.open(`❌ ${msg}`, '關閉', { duration: 8000 });
    } finally {
      this.isRecalculatingArchetypes.set(false);
    }
  }

  /** 觸發單一受評者的職業原型重算 */
  async recalculateCareerArchetypeForEvaluatee(
    card: EvaluateeCard,
  ): Promise<void> {
    const cycleId = this.selectedCycleId();
    if (!cycleId) return;

    const confirmed = window.confirm(
      `確定只重算「${card.evaluateeName}」在週期「${this.selectedCycle()?.name}」的職業原型嗎？`,
    );
    if (!confirmed) return;

    this.recalculatingEvaluateeUid.set(card.snapshot.userId);
    try {
      const updated =
        await this.cycleService.recalculateCareerArchetypeForEvaluatee(
          cycleId,
          card.snapshot.userId,
        );

      if (updated) {
        this.snackBar.open(
          `已完成「${card.evaluateeName}」職業原型重算。`,
          '關閉',
          {
            duration: 5000,
          },
        );
      } else {
        this.snackBar.open(
          `「${card.evaluateeName}」缺少可用表單或快照，未進行更新。`,
          '關閉',
          { duration: 7000 },
        );
      }

      await this.onCycleChange(cycleId);
    } catch (error) {
      const msg =
        error instanceof Error ? error.message : '重算失敗，請稍後再試';
      this.snackBar.open(`❌ ${msg}`, '關閉', { duration: 8000 });
    } finally {
      this.recalculatingEvaluateeUid.set(null);
    }
  }

  // ── 私有輔助 ──────────────────────────────────────────────────────────────

  private async fetchUserName(uid: string): Promise<string> {
    try {
      const userDoc = await getDoc(doc(this.firestore, 'users', uid));
      if (userDoc.exists()) {
        const data = userDoc.data();
        return (data['displayName'] ?? data['name'] ?? uid) as string;
      }
    } catch {
      // 無法取得，使用 uid 作為 fallback
    }
    return uid;
  }
}

/**
 * EvaluationTasksComponent（T019）
 *
 * 評核者的考評任務清單頁面。
 *
 * 功能：
 *  - 兩個分頁：「待填寫」（pending / overdue）、「已填寫」（completed）
 *  - 從 EvaluationAssignmentService 取得所有指派
 *  - 合併受評者資訊（name / jobTitle / jobRank，來源 Firestore users/{uid}）與週期資訊（EvaluationCycleService）
 *  - 截止日期已過 → 顯示警示 chip
 *  - 已完成 → 顯示「已填寫」chip
 *  - 已完成且未截止 → 可從「已填寫」分頁進入編輯
 *  - 已填寫任務依 completedAt 由新到舊排序
 *  - 待填寫且未截止 → 顯示「填寫考評表」按鈕
 *  - 各分頁空狀態提示
 */

import { Component, computed, inject } from '@angular/core';
import { DatePipe } from '@angular/common';
import { Router } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { combineLatest, from, of, switchMap } from 'rxjs';
import { map, take } from 'rxjs/operators';
import { Firestore, doc, getDoc } from '@angular/fire/firestore';
import { Timestamp } from 'firebase/firestore';

import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { EvaluationFormPreviewDialogComponent } from '../../components/evaluation-form-preview-dialog/evaluation-form-preview-dialog.component';

import { MatTabsModule } from '@angular/material/tabs';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';

import { EvaluationAssignment } from '../../models/evaluation.models';
import { EvaluationAssignmentService } from '../../services/evaluation-assignment.service';
import { EvaluationCycleService } from '../../services/evaluation-cycle.service';
import { User } from '../../../services/user.service';

// ── 資料結構 ──────────────────────────────────────────────────────────────────

interface EnrichedAssignment {
  assignment: EvaluationAssignment;
  evaluateeName: string;
  evaluateeJobTitle: string;
  evaluateeJobRank: string;
  cycleName: string;
  deadline: Timestamp | null;
  isDeadlinePassed: boolean;
}

// ── 元件 ──────────────────────────────────────────────────────────────────────

@Component({
  selector: 'app-evaluation-tasks',
  standalone: true,
  imports: [
    DatePipe,
    MatDialogModule,
    MatTabsModule,
    MatButtonModule,
    MatIconModule,
  ],
  templateUrl: './evaluation-tasks.component.html',
  styleUrl: './evaluation-tasks.component.scss',
})
export class EvaluationTasksComponent {
  // ── 相依注入 ─────────────────────────────────────────────────────────────

  private readonly assignmentService = inject(EvaluationAssignmentService);
  private readonly cycleService = inject(EvaluationCycleService);
  private readonly firestore = inject(Firestore);
  private readonly router = inject(Router);
  private readonly dialog = inject(MatDialog);

  // ── 資料串流：指派 + 受評者姓名 + 週期資訊 ───────────────────────────────

  private readonly enrichedAssignments$ = this.assignmentService
    .getMyAssignments()
    .pipe(
      switchMap((assignments: EvaluationAssignment[]) => {
        if (!assignments.length) {
          return of([] as EnrichedAssignment[]);
        }

        // 為每一筆指派並行取得受評者姓名與週期資訊
        const enriched$ = assignments.map((assignment) =>
          combineLatest([
            // 受評者姓名：直接讀取 users/{uid}（單次快照）
            from(
              getDoc(
                doc(this.firestore, 'users', assignment.evaluateeUid),
              ).then((snap) => {
                if (!snap.exists()) {
                  return {
                    name: '未知用戶',
                    jobTitle: '職稱未設定',
                    jobRank: '職等未設定',
                  };
                }

                const user = snap.data() as User;
                return {
                  name: user.name?.trim() || '未知用戶',
                  jobTitle: user.jobTitle?.trim() || '職稱未設定',
                  jobRank: user.jobRank?.trim() || '職等未設定',
                };
              }),
            ),
            // 週期資訊：取第一次發射值即完成
            this.cycleService.getCycleById(assignment.cycleId).pipe(take(1)),
          ]).pipe(
            map(([evaluatee, cycle]) => {
              const deadline = cycle?.deadline ?? null;
              return {
                assignment,
                evaluateeName: evaluatee.name,
                evaluateeJobTitle: evaluatee.jobTitle,
                evaluateeJobRank: evaluatee.jobRank,
                cycleName: cycle?.name ?? '未知週期',
                deadline,
                isDeadlinePassed: deadline
                  ? deadline.toDate() < new Date()
                  : false,
              } satisfies EnrichedAssignment;
            }),
          ),
        );

        return combineLatest(enriched$);
      }),
    );

  // ── Signal 狀態 ──────────────────────────────────────────────────────────

  /** null 表示尚未收到第一次資料（載入中） */
  readonly enrichedAssignments = toSignal(this.enrichedAssignments$, {
    initialValue: null,
  });

  readonly isLoading = computed(() => this.enrichedAssignments() === null);

  /** 待填寫：pending（含 overdue，表示截止後仍未提交） */
  readonly pendingAssignments = computed(() =>
    (this.enrichedAssignments() ?? []).filter(
      (a) =>
        a.assignment.status === 'pending' || a.assignment.status === 'overdue',
    ),
  );

  /** 已填寫：completed */
  readonly completedAssignments = computed(() =>
    (this.enrichedAssignments() ?? [])
      .filter((a) => a.assignment.status === 'completed')
      .sort((a, b) => {
        const aTime = a.assignment.completedAt?.toMillis() ?? 0;
        const bTime = b.assignment.completedAt?.toMillis() ?? 0;
        return bTime - aTime;
      }),
  );

  // ── 導航 ─────────────────────────────────────────────────────────────────

  viewSubmittedForm(item: EnrichedAssignment): void {
    this.dialog.open(EvaluationFormPreviewDialogComponent, {
      data: {
        cycleId: item.assignment.cycleId,
        evaluateeUid: item.assignment.evaluateeUid,
        evaluateeName: item.evaluateeName,
        cycleName: item.cycleName,
      },
      width: '760px',
      maxWidth: 'calc(100vw - 32px)',
      maxHeight: '90dvh',
      autoFocus: 'dialog',
    });
  }

  navigateToForm(assignmentId: string): void {
    this.router.navigate(['/evaluation/tasks', assignmentId, 'form']);
  }
}

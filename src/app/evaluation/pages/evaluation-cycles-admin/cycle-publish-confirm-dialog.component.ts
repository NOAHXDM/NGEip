/**
 * 結束並發布確認 Dialog（v11 確認型 Dialog：頁尾「取消」＋單一主要動作，不放 ✕）
 *
 * 由 Dialog 自行執行發布：送出期間停用按鈕，失敗時保留 Dialog 並顯示原因，
 * 成功才以 true 關閉，讓頁面回饋結果。
 */
import { Component, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import {
  MAT_DIALOG_DATA,
  MatDialogModule,
  MatDialogRef,
} from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';

import { EvaluationCycleService } from '../../services/evaluation-cycle.service';

export interface CyclePublishConfirmDialogData {
  cycleId: string;
  cycleName: string;
  completedAssignments: number;
  totalAssignments: number;
}

/** 依完成狀況產生需要特別提醒的內容；全部完成時回傳 null */
export function publishWarning(
  completed: number,
  total: number,
): string | null {
  if (!total) return '此週期沒有任何指派，發布後不會產生任何考評結果。';
  const remaining = Math.max(0, total - completed);
  if (remaining > 0) {
    return `尚有 ${remaining} 份考評未完成，發布後將無法再填寫或修改。`;
  }
  return null;
}

@Component({
  selector: 'app-cycle-publish-confirm-dialog',
  standalone: true,
  imports: [MatButtonModule, MatDialogModule, MatIconModule],
  template: `
    <h2 mat-dialog-title>結束並發布「{{ data.cycleName }}」？</h2>
    <mat-dialog-content>
      <p>
        將關閉此週期，並為受評者計算與發布最終報告。<strong>此操作無法還原。</strong>
      </p>
      <p class="summary">
        已完成 {{ data.completedAssignments }} / {{ data.totalAssignments }} 份考評
      </p>
      @if (warning) {
        <p class="warning"><mat-icon aria-hidden="true">warning</mat-icon>{{ warning }}</p>
      }
      @if (error()) {
        <p class="error" role="alert">{{ error() }}</p>
      }
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-button type="button" [disabled]="busy()" (click)="close(false)">
        取消
      </button>
      <button
        mat-flat-button
        class="danger"
        type="button"
        cdkFocusInitial
        [disabled]="busy()"
        (click)="publish()"
      >
        {{ busy() ? '發布中…' : '結束並發布' }}
      </button>
    </mat-dialog-actions>
  `,
  styles: [
    `
      :host { display: block; color: var(--app-text); }
      p { margin: 0 0 12px; }
      .summary { color: var(--app-secondary); }
      .warning {
        display: flex; gap: 8px; align-items: flex-start;
        padding: 12px 16px; border-radius: 12px;
        color: var(--app-pending); background: var(--app-pending-bg);
      }
      .warning .mat-icon { flex: none; }
      .error { color: var(--app-error); }
      .danger { --mdc-filled-button-container-color: var(--app-error); --mat-button-filled-container-color: var(--app-error); }
      button { min-height: 48px; }
    `,
  ],
})
export class CyclePublishConfirmDialogComponent {
  readonly data = inject<CyclePublishConfirmDialogData>(MAT_DIALOG_DATA);
  private readonly dialogRef = inject<
    MatDialogRef<CyclePublishConfirmDialogComponent, boolean>
  >(MatDialogRef);
  private readonly cycleService = inject(EvaluationCycleService);

  readonly busy = signal(false);
  readonly error = signal('');
  readonly warning = publishWarning(
    this.data.completedAssignments,
    this.data.totalAssignments,
  );

  constructor() {
    // 發布期間不可關閉；其餘時間仍可按 Escape 或點背景取消。
    this.dialogRef.disableClose = true;
    this.dialogRef.keydownEvents().subscribe((event) => {
      if (event.key === 'Escape') this.close(false);
    });
    this.dialogRef.backdropClick().subscribe(() => this.close(false));
  }

  close(result: boolean): void {
    if (this.busy()) return;
    this.dialogRef.close(result);
  }

  async publish(): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true);
    this.error.set('');
    try {
      await this.cycleService.closeAndPublish(this.data.cycleId);
      this.dialogRef.close(true);
    } catch (err) {
      console.error('結束並發布失敗：', err);
      this.error.set('無法確認發布是否完成，報告可能已更新。請確認連線與週期狀態，若週期尚未關閉，再按一次「結束並發布」。');
    } finally {
      this.busy.set(false);
    }
  }
}

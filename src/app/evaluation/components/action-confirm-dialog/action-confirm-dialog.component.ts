/**
 * 考評管理的通用確認 Dialog（v10 overview-confirm-*／v11 確認型 Dialog）
 *
 * 版面：標題、作用範圍、說明，頁尾「取消」＋單一主要動作，不放 ✕。
 * 由 Dialog 執行傳入的 action：送出期間停用按鈕且不可關閉；
 * 失敗時保留 Dialog 並顯示原因；成功才以 action 的結果關閉。
 */
import { Component, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import {
  MAT_DIALOG_DATA,
  MatDialogModule,
  MatDialogRef,
} from '@angular/material/dialog';

export interface ActionConfirmDialogData<T = unknown> {
  title: string;
  /** 作用範圍（例如週期名稱，或「受評者 · 週期」） */
  scope: string;
  message: string;
  confirmLabel: string;
  busyLabel?: string;
  /** 危險操作使用錯誤色主要按鈕 */
  danger?: boolean;
  errorMessage?: string;
  action: () => Promise<T>;
}

/** Dialog 關閉結果：取消為 undefined；成功為 { result } */
export interface ActionConfirmResult<T = unknown> {
  result: T;
}

@Component({
  selector: 'app-action-confirm-dialog',
  standalone: true,
  imports: [MatButtonModule, MatDialogModule],
  template: `
    <h2 mat-dialog-title>{{ data.title }}</h2>
    <mat-dialog-content>
      <dl class="scope">
        <dt>作用範圍</dt>
        <dd>{{ data.scope }}</dd>
      </dl>
      <p>{{ data.message }}</p>
      @if (error()) {
        <p class="error" role="alert">{{ error() }}</p>
      }
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-button type="button" [disabled]="busy()" (click)="close()">取消</button>
      <button
        mat-flat-button
        type="button"
        cdkFocusInitial
        [class.danger]="data.danger"
        [disabled]="busy()"
        (click)="confirm()"
      >
        {{ busy() ? (data.busyLabel ?? '處理中…') : data.confirmLabel }}
      </button>
    </mat-dialog-actions>
  `,
  styles: [
    `
      :host { display: block; color: var(--app-text); }
      .scope { margin: 0 0 12px; }
      .scope dt { font-size: 14px; font-weight: 400; color: var(--app-secondary); }
      .scope dd { margin: 2px 0 0; font-weight: 600; }
      p { margin: 0 0 12px; }
      .error { color: var(--app-error); }
      .danger { --mdc-filled-button-container-color: var(--app-error); --mat-button-filled-container-color: var(--app-error); }
      button { min-height: 48px; }
    `,
  ],
})
export class ActionConfirmDialogComponent<T = unknown> {
  readonly data = inject<ActionConfirmDialogData<T>>(MAT_DIALOG_DATA);
  private readonly dialogRef = inject<
    MatDialogRef<ActionConfirmDialogComponent<T>, ActionConfirmResult<T>>
  >(MatDialogRef);

  readonly busy = signal(false);
  readonly error = signal('');

  constructor() {
    // 執行中不可關閉；其餘時間 Escape 與點背景皆視為取消。
    this.dialogRef.disableClose = true;
    this.dialogRef.keydownEvents().subscribe((event) => {
      if (event.key === 'Escape') this.close();
    });
    this.dialogRef.backdropClick().subscribe(() => this.close());
  }

  close(): void {
    if (!this.busy()) this.dialogRef.close();
  }

  async confirm(): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true);
    this.error.set('');
    try {
      const result = await this.data.action();
      this.dialogRef.close({ result });
    } catch (err) {
      console.error(`${this.data.title}失敗：`, err);
      const detail = err instanceof Error && err.message ? `（${err.message}）` : '';
      this.error.set(`${this.data.errorMessage ?? '操作失敗，請確認連線後重試。'}${detail}`);
    } finally {
      this.busy.set(false);
    }
  }
}

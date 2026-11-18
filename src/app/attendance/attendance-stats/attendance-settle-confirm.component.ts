import { Component, inject } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule } from '@angular/material/dialog';

export interface AttendanceSettleConfirmData {
  period: string;
}

/** v11 確認 Dialog：頁尾「取消」＋單一主要動作，不放 ✕。 */
@Component({
  selector: 'app-attendance-settle-confirm',
  standalone: true,
  imports: [MatButtonModule, MatDialogModule],
  template: `<h2 mat-dialog-title>結算 {{ data.period }} 出勤統計？</h2>
    <mat-dialog-content>
      <p>結算會依目前的申請紀錄重新計算此期統計，並覆寫先前的結算結果。</p>
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-button type="button" [mat-dialog-close]="false">取消</button>
      <button mat-flat-button type="button" [mat-dialog-close]="true" cdkFocusInitial>
        確認結算
      </button>
    </mat-dialog-actions>`,
})
export class AttendanceSettleConfirmComponent {
  readonly data = inject<AttendanceSettleConfirmData>(MAT_DIALOG_DATA);
}

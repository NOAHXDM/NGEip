import { AsyncPipe } from '@angular/common';
import { Component, Inject, Optional } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import {
  MAT_DIALOG_DATA,
  MatDialogClose,
  MatDialogContent,
  MatDialogTitle,
} from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { BehaviorSubject, Observable, catchError, map, of, startWith, switchMap } from 'rxjs';

import { AttendanceService } from '../../services/attendance.service';
import { FirestoreTimestampPipe } from '../../pipes/firestore-timestamp.pipe';
import { UserNamePipe } from '../../pipes/user-name.pipe';
import { getAttachmentAuditContentLabel } from '../../utils/attachment-format';
import {
  ATTENDANCE_STATUS_LABEL,
  attendanceStatusIcon,
  attendanceStatusLabel,
} from '../../utils/attendance-status';

export interface AttendanceHistoryState {
  items: any[];
  error: boolean;
}

/** v11 閱讀型 Dialog：時間軸呈現 auditTrail，右上 ✕ 是唯一關閉。 */
@Component({
  selector: 'app-attendance-history',
  standalone: true,
  imports: [
    AsyncPipe,
    FirestoreTimestampPipe,
    UserNamePipe,
    MatButtonModule,
    MatDialogClose,
    MatDialogTitle,
    MatDialogContent,
    MatIconModule,
  ],
  templateUrl: './attendance-history.component.html',
  styleUrl: './attendance-history.component.scss',
})
export class AttendanceHistoryComponent {
  private readonly reload$ = new BehaviorSubject<void>(undefined);
  readonly state$: Observable<AttendanceHistoryState | null>;

  private readonly actionLabelMap: Record<string, string> = {
    'create': '建立',
    'update': '更新',
  };

  constructor(
    private attendanceService: AttendanceService,
    @Optional() @Inject(MAT_DIALOG_DATA) protected data: any
  ) {
    this.state$ = this.reload$.pipe(
      switchMap(() =>
        this.attendanceService.getAuditTrail(this.data.id).pipe(
          map((items) => ({ items, error: false })),
          catchError(() => of({ items: [], error: true })),
          // 重試時先回到載入狀態，清除前一次的錯誤。
          startWith(null),
        ),
      ),
    );
  }

  reload(): void {
    this.reload$.next();
  }

  /** 將舊英文值轉為中文顯示；新中文值直接回傳 */
  getActionLabel(action: string): string {
    return this.actionLabelMap[action] ?? action;
  }

  /** 只變更狀態的稽核內容（{"status":"approved"}）改以狀態 chip 呈現。 */
  statusChange(content: string | undefined): string | null {
    if (!content) return null;
    try {
      const parsed = JSON.parse(content);
      const keys = parsed && typeof parsed === 'object' ? Object.keys(parsed) : [];
      return keys.length === 1 && keys[0] === 'status' && parsed.status in ATTENDANCE_STATUS_LABEL
        ? parsed.status
        : null;
    } catch {
      return null;
    }
  }

  statusLabel(status: string): string {
    return attendanceStatusLabel(status);
  }

  statusIcon(status: string): string {
    return attendanceStatusIcon(status);
  }

  getContentLabel(content: string | undefined, action: string): string {
    return getAttachmentAuditContentLabel(content, action);
  }
}

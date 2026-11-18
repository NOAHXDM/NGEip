import { AttendanceTypePipe } from '../../pipes/attendance-type.pipe';
import { FirestoreTimestampPipe } from '../../pipes/firestore-timestamp.pipe';
import { UserNamePipe } from '../../pipes/user-name.pipe';
import { Component, Inject, signal } from '@angular/core';
import { MatButton } from '@angular/material/button';
import {
  MAT_DIALOG_DATA,
  MatDialogActions,
  MatDialogClose,
  MatDialogContent,
  MatDialogRef,
  MatDialogTitle,
} from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';

import { UserService } from '../../services/user.service';
import {
  AttendanceLog,
  AttendanceService,
  AttendanceType,
} from '../../services/attendance.service';
import { finalize, switchMap, take } from 'rxjs';
import { AttachmentListComponent } from '../../attachments/attachment-list.component';
import {
  attendanceStatusIcon,
  attendanceStatusLabel,
} from '../../utils/attendance-status';

type TargetStatus = 'pending' | 'approved' | 'rejected';

/** v10 confirm 稿：標題與主要動作直接說出要做的事。 */
const DECISION_COPY: Record<TargetStatus, { title: string; action: string }> = {
  approved: { title: '確認核准這筆申請', action: '確認核准' },
  rejected: { title: '確認拒絕這筆申請', action: '確認拒絕' },
  pending: { title: '確認轉回待審核', action: '確認轉回' },
};

@Component({
  selector: 'app-attendance-status-change',
  standalone: true,
  imports: [
    MatButton,
    AttendanceTypePipe,
    FirestoreTimestampPipe,
    UserNamePipe,
    MatDialogActions,
    MatDialogClose,
    MatDialogContent,
    MatDialogTitle,
    MatIconModule,
    AttachmentListComponent,
  ],
  templateUrl: './attendance-status-change.component.html',
  styleUrl: './attendance-status-change.component.scss',
})
export class AttendanceStatusChangeComponent {
  readonly warningVisible = signal(false);
  readonly busy = signal(false);
  readonly errorMessage = signal('');
  readonly copy: { title: string; action: string };
  readonly statusLabel: string;
  readonly statusIcon: string;
  readonly targetLabel: string;

  constructor(
    private dialogRef: MatDialogRef<AttendanceStatusChangeComponent>,
    private userService: UserService,
    private attendanceService: AttendanceService,
    @Inject(MAT_DIALOG_DATA)
    protected data: {
      attendance: AttendanceLog;
      newStatus: 'pending' | 'approved' | 'rejected';
    },
  ) {
    this.copy = DECISION_COPY[this.data.newStatus];
    this.statusLabel = attendanceStatusLabel(this.data.attendance.status);
    this.statusIcon = attendanceStatusIcon(this.data.attendance.status);
    this.targetLabel = attendanceStatusLabel(this.data.newStatus);
    const originalStatus = this.data.attendance.status;
    const newStatus = this.data.newStatus;

    this.warningVisible.set(
      this.data.attendance.type == AttendanceType.AnnualLeave &&
        ((originalStatus == 'pending' && newStatus == 'approved') ||
          (originalStatus == 'approved' && newStatus == 'pending')),
    );
  }

  updateStatus() {
    if (this.busy()) return;
    this.busy.set(true);
    this.dialogRef.disableClose = true;
    this.errorMessage.set('');
    this.userService.currentUser$
      .pipe(
        take(1),
        switchMap((user) =>
          this.attendanceService.updateStatus(
            this.data.attendance,
            this.data.newStatus,
            user.uid!,
          ),
        ),
        finalize(() => {
          this.busy.set(false);
          this.dialogRef.disableClose = false;
        }),
      )
      .subscribe({
        next: () =>
          this.dialogRef.close(`申請已改為${this.targetLabel}`),
        // v11：失敗時保留 Dialog，讓使用者看到原因後重試或取消。
        error: (error: unknown) =>
          this.errorMessage.set(
            error instanceof Error && error.message
              ? error.message
              : '狀態更新失敗，請稍後再試。',
          ),
      });
  }
}

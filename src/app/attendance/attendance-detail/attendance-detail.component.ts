import { Component, inject } from '@angular/core';
import { MAT_DIALOG_DATA, MatDialogModule } from '@angular/material/dialog';
import { MatButtonModule } from '@angular/material/button';
import { AttendanceLog } from '../../services/attendance.service';
import { AttendanceTypePipe } from '../../pipes/attendance-type.pipe';
import { FirestoreTimestampPipe } from '../../pipes/firestore-timestamp.pipe';
import { ReasonPriorityPipe } from '../../pipes/reason-priority.pipe';
import { UserNamePipe } from '../../pipes/user-name.pipe';
import { AttachmentListComponent } from '../../attachments/attachment-list.component';
@Component({
  selector: 'app-attendance-detail',
  standalone: true,
  imports: [
    MatDialogModule,
    MatButtonModule,
    AttendanceTypePipe,
    FirestoreTimestampPipe,
    ReasonPriorityPipe,
    UserNamePipe,
    AttachmentListComponent,
  ],
  template: `<h2 mat-dialog-title>申請詳情</h2>
    <mat-dialog-content
      ><dl>
        <dt>申請人</dt>
        <dd>{{ data.userId | userName }}</dd>
        <dt>類型</dt>
        <dd>{{ data.type | attendanceType }}</dd>
        <dt>開始時間</dt>
        <dd>{{ $any(data.startDateTime) | firestoreTimestamp }}</dd>
        <dt>結束時間</dt>
        <dd>{{ $any(data.endDateTime) | firestoreTimestamp }}</dd>
        <dt>時數</dt>
        <dd>{{ data.hours }} 小時</dd>
        <dt>原因</dt>
        <dd class="reason">{{ data.reason || '未填寫' }}</dd>
        <dt>原因優先序</dt>
        <dd>{{ data.reasonPriority ?? 0 | reasonPriority }}</dd>
        <dt>代理人</dt>
        <dd>{{ data.proxyUserId ?? '' | userName }}</dd>
        <dt>加班通報</dt>
        <dd>{{ data.callout ?? '' | userName }}</dd>
      </dl>
      <app-attachment-list
        [attachments]="data.attachments ?? []"
        [canManage]="false" /></mat-dialog-content
    ><mat-dialog-actions align="end"
      ><button mat-button mat-dialog-close>關閉</button></mat-dialog-actions
    >`,
  styles: [
    `
      dl {
        display: grid;
        grid-template-columns: 96px minmax(0, 1fr);
        gap: 16px;
      }
      dt {
        color: var(--app-secondary);
      }
      dd {
        margin: 0;
        overflow-wrap: anywhere;
      }
      .reason {
        white-space: pre-wrap;
      }
    `,
  ],
})
export class AttendanceDetailComponent {
  readonly data = inject<AttendanceLog>(MAT_DIALOG_DATA);
}

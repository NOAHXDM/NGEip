import { Component, inject } from '@angular/core';
import {
  MAT_DIALOG_DATA,
  MatDialog,
  MatDialogModule,
} from '@angular/material/dialog';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import {
  AttendanceLog,
  AttendanceType,
} from '../../services/attendance.service';
import { AttendanceTypePipe } from '../../pipes/attendance-type.pipe';
import { FirestoreTimestampPipe } from '../../pipes/firestore-timestamp.pipe';
import { ReasonPriorityPipe } from '../../pipes/reason-priority.pipe';
import { UserNamePipe } from '../../pipes/user-name.pipe';
import { AttachmentListComponent } from '../../attachments/attachment-list.component';
import { AttendanceHistoryComponent } from '../attendance-history/attendance-history.component';
import {
  attendanceStatusIcon,
  attendanceStatusLabel,
} from '../../utils/attendance-status';

/**
 * v11 閱讀型 Dialog：右上 ✕ 是唯一關閉，不放頁尾「關閉」。
 * 加班專屬欄位（原因優先序、加班通報）只在加班申請顯示；代理人只在非加班顯示。
 */
@Component({
  selector: 'app-attendance-detail',
  standalone: true,
  imports: [
    MatDialogModule,
    MatButtonModule,
    MatIconModule,
    AttendanceTypePipe,
    FirestoreTimestampPipe,
    ReasonPriorityPipe,
    UserNamePipe,
    AttachmentListComponent,
  ],
  template: `<div class="dialog-header">
      <h2 mat-dialog-title>申請詳情</h2>
      <button mat-icon-button mat-dialog-close aria-label="關閉申請詳情">
        <mat-icon>close</mat-icon>
      </button>
    </div>
    <mat-dialog-content>
      <span class="app-status" [class]="'app-status ' + data.status"
        ><mat-icon aria-hidden="true">{{ statusIcon }}</mat-icon
        >{{ statusLabel }}</span
      >
      <dl>
        <div>
          <dt>申請人／類型</dt>
          <dd>
            {{ data.userId | userName }} · {{ data.type | attendanceType }}
          </dd>
        </div>
        <div>
          <dt>開始時間</dt>
          <dd>{{ $any(data.startDateTime) | firestoreTimestamp: 'yyyy/MM/dd HH:mm' }}</dd>
        </div>
        <div>
          <dt>結束時間</dt>
          <dd>{{ $any(data.endDateTime) | firestoreTimestamp: 'yyyy/MM/dd HH:mm' }}</dd>
        </div>
        <div>
          <dt>時數</dt>
          <dd>{{ data.hours }} 小時</dd>
        </div>
        <div>
          <dt>原因</dt>
          <dd class="reason">{{ data.reason || '未填寫' }}</dd>
        </div>
        @if (isOvertime) {
          <div>
            <dt>原因優先序</dt>
            <dd>{{ data.reasonPriority ?? 0 | reasonPriority }}</dd>
          </div>
          <div>
            <dt>加班通報</dt>
            <dd>{{ data.callout ? (data.callout | userName) : '未指定' }}</dd>
          </div>
        } @else {
          <div>
            <dt>代理人</dt>
            <dd>
              {{ data.proxyUserId ? (data.proxyUserId | userName) : '無' }}
            </dd>
          </div>
        }
      </dl>
      @if (data.attachments?.length) {
        <app-attachment-list
          [attachments]="data.attachments ?? []"
          [canManage]="false"
        />
      } @else {
        <p class="no-attachment">附件：尚無附件</p>
      }
      <button mat-stroked-button type="button" (click)="openHistory()">
        <mat-icon>history</mat-icon>查看歷史
      </button>
    </mat-dialog-content>`,
  styles: [
    `
      .dialog-header {
        display: flex;
        align-items: center;
        justify-content: space-between;
        padding-right: 12px;
      }
      dl {
        display: grid;
        gap: 16px;
        margin: 20px 0;
      }
      dt {
        font-size: 14px;
        font-weight: 400;
        color: var(--app-secondary);
      }
      dd {
        margin: 2px 0 0;
        font-size: 16px;
        color: var(--app-text);
        overflow-wrap: anywhere;
      }
      .reason {
        white-space: pre-wrap;
      }
      .no-attachment {
        margin: 0 0 16px;
        font-size: 14px;
        color: var(--app-secondary);
      }
    `,
  ],
})
export class AttendanceDetailComponent {
  readonly data = inject<AttendanceLog>(MAT_DIALOG_DATA);
  private readonly dialog = inject(MatDialog);
  readonly statusLabel = attendanceStatusLabel(this.data.status);
  readonly statusIcon = attendanceStatusIcon(this.data.status);
  readonly isOvertime = this.data.type === AttendanceType.Overtime;

  openHistory() {
    this.dialog.open(AttendanceHistoryComponent, {
      data: { id: this.data.id },
      width: '560px',
      maxWidth: 'calc(100vw - 32px)',
      maxHeight: '90dvh',
    });
  }
}

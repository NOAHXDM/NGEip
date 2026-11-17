import { Component, Inject, signal } from '@angular/core';
import { DecimalPipe } from '@angular/common';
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
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { FormControl, ReactiveFormsModule, Validators } from '@angular/forms';

import { UserService } from '../../services/user.service';
import {
  SubsidyApplication,
  SubsidyService,
  SubsidyStatus,
} from '../../services/subsidy.service';
import { switchMap, take } from 'rxjs';
import { AttachmentListComponent } from '../../attachments/attachment-list.component';
import { UserNamePipe } from '../../pipes/user-name.pipe';
import { SubsidyTypePipe } from '../../pipes/subsidy-type.pipe';
import { FirestoreTimestampPipe } from '../../pipes/firestore-timestamp.pipe';

@Component({
  selector: 'app-subsidy-status-change',
  standalone: true,
  imports: [
    MatButton,
    MatDialogActions,
    MatDialogClose,
    MatDialogContent,
    MatDialogTitle,
    MatIconModule,
    MatFormFieldModule,
    MatInputModule,
    ReactiveFormsModule,
    AttachmentListComponent,
    DecimalPipe,
    UserNamePipe,
    SubsidyTypePipe,
    FirestoreTimestampPipe,
  ],
  templateUrl: './subsidy-status-change.component.html',
  styleUrl: './subsidy-status-change.component.scss',
})
export class SubsidyStatusChangeComponent {
  readonly statusIconMap = new Map<SubsidyStatus, StatusIcon>();
  sourceStatusIcon: StatusIcon;
  targetStatusIcon: StatusIcon;
  readonly busy = signal(false);
  readonly errorMessage = signal('');
  approvedAmountControl = new FormControl<number | null>(null, [
    Validators.required,
    Validators.min(0),
  ]);

  constructor(
    private dialogRef: MatDialogRef<SubsidyStatusChangeComponent>,
    private userService: UserService,
    private subsidyService: SubsidyService,
    @Inject(MAT_DIALOG_DATA)
    protected data: {
      application: SubsidyApplication;
      newStatus: SubsidyStatus;
    }
  ) {
    this.statusIconMap.set('pending', {
      color: 'gray',
      name: 'pending_actions',
      text: '待審核',
    });
    this.statusIconMap.set('approved', {
      color: 'green',
      name: 'check_circle',
      text: '核准',
    });
    this.statusIconMap.set('rejected', {
      color: 'red',
      name: 'cancel',
      text: '拒絕',
    });

    const originalStatus = this.data.application.status;
    const newStatus = this.data.newStatus;
    this.sourceStatusIcon = this.statusIconMap.get(originalStatus)!;
    this.targetStatusIcon = this.statusIconMap.get(newStatus)!;

    // 如果核准，預設填入申請補助金額
    if (newStatus === 'approved' && this.data.application.approvedAmount) {
      this.approvedAmountControl.setValue(
        this.data.application.approvedAmount
      );
    }
  }

  get isApprove(): boolean {
    return this.data.newStatus === 'approved';
  }

  updateStatus() {
    if (this.busy()) {
      return;
    }
    if (this.data.newStatus === 'approved' && this.approvedAmountControl.invalid) {
      return;
    }
    this.busy.set(true);
    this.errorMessage.set('');

    const approvedAmount =
      this.data.newStatus === 'approved'
        ? this.approvedAmountControl.value
        : undefined;

    this.userService.currentUser$
      .pipe(
        take(1),
        switchMap((user) =>
          this.subsidyService.updateStatus(
            this.data.application,
            this.data.newStatus,
            user.uid!,
            approvedAmount!
          )
        )
      )
      .subscribe({
        next: () => this.dialogRef.close('狀態已成功更新'),
        // 失敗時保留 Dialog 與輸入，讓管理員可直接重試。
        error: (error) => {
          this.busy.set(false);
          this.errorMessage.set(`更新失敗：${error?.message ?? '請稍後再試'}`);
        },
      });
  }
}

interface StatusIcon {
  color: string;
  name: string;
  text: string;
}

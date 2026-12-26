import { AsyncPipe } from '@angular/common';
import { Component, OnInit, OnDestroy, Inject, signal } from '@angular/core';
import {
  AbstractControl,
  FormControl,
  FormGroup,
  ReactiveFormsModule,
  ValidationErrors,
  Validators,
} from '@angular/forms';
import { Timestamp } from '@angular/fire/firestore';
import { MatButton } from '@angular/material/button';
import { MAT_DATE_LOCALE } from '@angular/material/core';
import {
  MAT_DIALOG_DATA,
  MatDialogActions,
  MatDialogClose,
  MatDialogContent,
  MatDialogRef,
  MatDialogTitle,
} from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MtxDatetimepickerModule } from '@ng-matero/extensions/datetimepicker';
import { provideDateFnsDatetimeAdapter } from '@ng-matero/extensions-date-fns-adapter';

import { startOfMonth, addMonths, subMonths } from 'date-fns';
import { enUS } from 'date-fns/locale';
import { debounceTime, Observable, Subject, take, takeUntil } from 'rxjs';

import {
  AttendanceLog,
  AttendanceService,
  AttendanceType,
  SelectOption,
} from '../services/attendance.service';
import { UserService, User } from '../services/user.service';
import { TimezoneService } from '../services/timezone.service';
import { AttachmentListComponent } from '../attachments/attachment-list.component';
import { AttachmentMetadata } from '../attachments/attachment.models';
import {
  canChangeAttendanceRequester,
  canManageAttendanceAttachments,
  canReassignAttendanceProxy,
  isActiveCallout,
} from '../utils/attendance-permission';

/**
 * 結束時間必須晚於開始時間。時間尚未選定（初始空字串）或非法日期時不判定，
 * 交由各欄位自身的 required 驗證處理，避免開啟表單即報錯。
 */
export function attendanceDateTimeOrderValidator(
  group: AbstractControl
): ValidationErrors | null {
  const start = group.get('startDateTime')?.value;
  const end = group.get('endDateTime')?.value;
  if (!(start instanceof Date) || !(end instanceof Date)) return null;
  if (isNaN(start.getTime()) || isNaN(end.getTime())) return null;
  return end.getTime() > start.getTime() ? null : { endBeforeStart: true };
}

@Component({
  selector: 'app-attendance',
  standalone: true,
  imports: [
    AsyncPipe,
    ReactiveFormsModule,
    MatButton,
    MatDialogActions,
    MatDialogClose,
    MatDialogContent,
    MatDialogTitle,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
    MtxDatetimepickerModule,
    AttachmentListComponent,
  ],
  providers: [
    provideDateFnsDatetimeAdapter({
      parse: {
        dateInput: 'yyyy-MM-dd',
        monthInput: 'MMMM',
        yearInput: 'yyyy',
        timeInput: 'HH:mm:ss',
        datetimeInput: 'yyyy-MM-dd HH:mm:ss',
      },
      display: {
        dateInput: 'yyyy-MM-dd',
        monthInput: 'MMMM',
        yearInput: 'yyyy',
        timeInput: 'HH:mm:ss',
        datetimeInput: 'yyyy-MM-dd HH:mm:ss',
        monthYearLabel: 'yyyy MMMM',
        dateA11yLabel: 'PP',
        monthYearA11yLabel: 'MMMM yyyy',
        popupHeaderDateLabel: 'MMM dd, EEE',
      },
    }),
    { provide: MAT_DATE_LOCALE, useValue: enUS },
  ],
  templateUrl: './attendance.component.html',
  styleUrl: './attendance.component.scss',
})
export class AttendanceComponent implements OnInit, OnDestroy {
  private readonly destroyed = new Subject<void>();
  ngOnDestroy(): void { this.destroyed.next(); this.destroyed.complete(); }
  users: User[] = [];
  readonly isActiveCallout = isActiveCallout;
  private initialContent = '';

  get calloutOptions(): User[] {
    const requester = this.attendanceForm.controls.userId.value;
    const previous = this.data.attendance?.callout;
    return this.users.filter((user) => user.uid !== requester
      && (isActiveCallout(user) || user.uid === previous));
  }

  private validateCallout(group: AbstractControl): ValidationErrors | null {
    const value = group.getRawValue();
    if (Number(value.type) !== AttendanceType.Overtime) return null;
    // 純附件異動不要求歷史資料補填；內容一旦異動便套用驗證。
    if (this.data.attendance && JSON.stringify(value) === this.initialContent) return null;
    if (!value.callout) return { calloutInvalid: '請選擇加班通報人。' };
    if (value.callout === value.userId) return { calloutInvalid: '加班通報人不得為申請人本人。' };
    const user = this.users.find((item) => item.uid === value.callout);
    if (!user) return { calloutInvalid: '加班通報人不存在，請重新選擇。' };
    const retained = this.data.attendance?.type === AttendanceType.Overtime
      && this.data.attendance.callout === value.callout;
    if (!retained && !isActiveCallout(user)) return { calloutInvalid: '請選擇在職的加班通報人。' };
    return null;
  }
  typeList: SelectOption[] = [];
  reasonPriorityList: SelectOption[] = [];
  attendanceForm = new FormGroup({
    type: new FormControl<string | number>('', [Validators.required]),
    reason: new FormControl('', [
      Validators.required,
      Validators.maxLength(400),
    ]),
    reasonPriority: new FormControl<string | number>(''),
    status: new FormControl('pending'),
    userId: new FormControl('', [Validators.required]),
    callout: new FormControl(''),
    hours: new FormControl(0.5, [Validators.min(0.5)]),
    proxyUserId: new FormControl(''),
    startDateTime: new FormControl('', [Validators.required]),
    endDateTime: new FormControl('', [Validators.required]),
  }, { validators: attendanceDateTimeOrderValidator });
  reasonPriorityVisible = signal(false);
  calloutVisible = signal(false);
  proxyVisible = signal(true);
  readonly userList$: Observable<User[]>;
  readonly leaveSelectableUserList$: Observable<User[]>;
  endDatetimePickerMaxDate: Date | null = null;
  startDatetimePickerMinDate: Date | null = null;
  currentUser: User | null = null;
  pendingFiles: File[] = [];
  removedAttachmentIds = new Set<string>();
  saving = false;
  saveError = '';

  get visibleAttachments(): AttachmentMetadata[] {
    return (this.data.attendance?.attachments ?? []).filter(
      (attachment) => !this.removedAttachmentIds.has(attachment.id)
    );
  }

  get canManageAttachments(): boolean {
    if (!this.data.attendance) return true;
    return canManageAttendanceAttachments(this.data.attendance, this.currentUser);
  }

  constructor(
    private dialogRef: MatDialogRef<AttendanceComponent>,
    private attendanceService: AttendanceService,
    private userService: UserService,
    private timezoneService: TimezoneService,
    @Inject(MAT_DIALOG_DATA)
    protected data: { title: string; attendance?: AttendanceLog }
  ) {
    this.userList$ = this.userService.list$;
    this.leaveSelectableUserList$ = this.userService.getUsersWithinExitWindow();
  }

  ngOnInit() {
    this.attendanceForm.addValidators((group) => this.validateCallout(group));
    this.userList$.pipe(takeUntil(this.destroyed)).subscribe((users) => {
      this.users = users;
      this.attendanceForm.updateValueAndValidity();
    });
    this.typeList = this.attendanceService.typeList;
    this.reasonPriorityList = this.attendanceService.reasonPriorityList;
    this.userService.currentUser$.pipe(take(1)).subscribe((user) => {
      this.currentUser = user;
      if (!this.data.attendance && user?.uid) this.attendanceForm.get('userId')?.setValue(user.uid);
      this.applyFieldPermissions();
    });
    // Detect attendanceForm type changes
    this.attendanceForm.get('type')?.valueChanges.subscribe({
      next: (value) => {
        if (value == AttendanceType.Overtime) {
          this.attendanceForm
            .get('reasonPriority')
            ?.setValidators([Validators.required]);
          this.reasonPriorityVisible.set(true);
          this.calloutVisible.set(true);
          this.proxyVisible.set(false);
          // Clear proxyUserId value
          this.attendanceForm.get('proxyUserId')?.setValue('');
        } else {
          this.attendanceForm.get('reasonPriority')?.clearValidators();
          this.reasonPriorityVisible.set(false);
          this.calloutVisible.set(false);
          this.proxyVisible.set(true);
          // Clear reasonPriority value and callout value
          this.attendanceForm.get('reasonPriority')?.setValue('');
          this.attendanceForm.get('callout')?.setValue('');
        }

        this.attendanceForm.get('reasonPriority')?.updateValueAndValidity();
      },
    });

    if (this.data.attendance) {
      // Set attendance data to the form
      const value: any = {
        ...this.data.attendance,
        startDateTime: this.timezoneService.convertDateByClientTimezone(
          this.data.attendance.startDateTime as Timestamp
        ),
        endDateTime: this.timezoneService.convertDateByClientTimezone(
          this.data.attendance.endDateTime as Timestamp
        ),
      };
      this.attendanceForm.patchValue(value);
    }

    this.initialContent = JSON.stringify(this.attendanceForm.getRawValue());
    this.attendanceForm.updateValueAndValidity();

    this.attendanceForm
      .get('startDateTime')
      ?.valueChanges.pipe(debounceTime(500), takeUntil(this.destroyed))
      .subscribe({
        next: (startDateTime: any) => {
          if (startDateTime instanceof Date) {
            const endDateTimeMax = startOfMonth(addMonths(startDateTime, 1));
            this.endDatetimePickerMaxDate = endDateTimeMax;
          } else {
            this.endDatetimePickerMaxDate = null;
          }
        },
      });

    this.attendanceForm
      .get('endDateTime')
      ?.valueChanges.pipe(debounceTime(500), takeUntil(this.destroyed))
      .subscribe({
        next: (endDateTime: any) => {
          if (endDateTime instanceof Date) {
            const startDateTimeMin = startOfMonth(subMonths(endDateTime, 1));
            this.startDatetimePickerMinDate = startDateTimeMin;
          } else {
            this.startDatetimePickerMinDate = null;
          }
        },
      });
  }

  /**
   * 依 firestore.rules 的不變量鎖住欄位：申請人僅 admin 可改；代理人不可改派代理人。
   * 不鎖住的話送出會被 Security Rules 拒絕，又回到 issue #38 的誤導訊息。
   * disabled 控制項不會出現在 attendanceForm.value，因此也不會進入 diff 的 patch。
   */
  private applyFieldPermissions(): void {
    if (!this.data.attendance) return;
    if (!canChangeAttendanceRequester(this.currentUser)) {
      this.attendanceForm.get('userId')?.disable({ emitEvent: false });
    }
    if (!canReassignAttendanceProxy(this.data.attendance, this.currentUser)) {
      this.attendanceForm.get('proxyUserId')?.disable({ emitEvent: false });
    }
  }

  save() {
    if (this.saving || this.attendanceForm.invalid) return;
    const actorUid = this.currentUser?.uid;
    if (!actorUid) {
      this.saveError = '登入狀態已逾期，請重新整理後再試。';
      return;
    }
    this.saving = true;
    this.dialogRef.disableClose = true;
    this.saveError = '';
    if (!this.data.attendance) {
      this.attendanceService.create(this.attendanceForm.value, actorUid, this.pendingFiles)
        .pipe(take(1))
        .subscribe({
          next: () => {
            this.saving = false;
            this.dialogRef.disableClose = false;
            this.dialogRef.close(true);
          },
          error: (error) => {
            this.saving = false;
            this.dialogRef.disableClose = false;
            this.saveError = error instanceof Error ? error.message : '操作失敗，請重試。';
          },
        });
    } else {
      this.attendanceService.update(
        this.attendanceForm.value,
        this.data.attendance,
        actorUid,
        this.pendingFiles,
        [...this.removedAttachmentIds]
      )
        .pipe(take(1))
        .subscribe({
          next: (result: any) => {
            this.saving = false;
            this.dialogRef.disableClose = false;
            this.dialogRef.close(
              result ? '申請已成功更新' : '沒有異動'
            );
          },
          error: (error) => {
            this.saving = false;
            this.dialogRef.disableClose = false;
            this.saveError = error instanceof Error ? error.message : '操作失敗，請重試。';
          },
        });
    }
  }

  addFiles(files: File[]): void { this.pendingFiles = [...this.pendingFiles, ...files]; }
  removePending(file: File): void { this.pendingFiles = this.pendingFiles.filter((item) => item !== file); }
  removeExisting(id: string): void { this.removedAttachmentIds.add(id); }
}

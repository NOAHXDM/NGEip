import { Component, inject } from '@angular/core';
import { startOfDay } from 'date-fns';
import { AsyncPipe } from '@angular/common';
import {
  FormControl,
  FormGroup,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
import {
  MAT_DIALOG_DATA,
  MatDialogModule,
  MatDialogRef,
} from '@angular/material/dialog';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatSelectModule } from '@angular/material/select';
import { MatDatepickerModule } from '@angular/material/datepicker';
import { provideNativeDateAdapter } from '@angular/material/core';
import { combineLatest, map } from 'rxjs';
import { AttendanceService } from '../../services/attendance.service';
import { UserService } from '../../services/user.service';
import { UserNamePipe } from '../../pipes/user-name.pipe';
import {
  CALLOUT_UNSET,
  calloutOptions,
  knownName,
} from '../../utils/attendance-callout-filter';
export interface AttendanceFilters {
  period: string;
  start: Date | null;
  end: Date | null;
  requesters: string[];
  types: number[];
  /** v13：加班通報人 UID；'__unset__' 代表未填通報人。 */
  callouts: string[];
  sort: string;
}
@Component({
  selector: 'app-attendance-filter',
  standalone: true,
  imports: [
    AsyncPipe,
    ReactiveFormsModule,
    MatDialogModule,
    MatButtonModule,
    MatFormFieldModule,
    MatSelectModule,
    MatDatepickerModule,
  ],
  providers: [provideNativeDateAdapter(), UserNamePipe],
  template: `<h2 mat-dialog-title>篩選申請紀錄</h2>
    <mat-dialog-content
      ><form [formGroup]="form">
        <mat-form-field appearance="outline"
          ><mat-label>時間範圍</mat-label
          ><mat-select formControlName="period"
            ><mat-option value="0">今天</mat-option
            ><mat-option value="1">本週</mat-option
            ><mat-option value="2">本月</mat-option
            ><mat-option value="3">上個月</mat-option>
            @if (data.allowCustom) {
              <mat-option value="4">自訂日期</mat-option>
            }
          </mat-select></mat-form-field
        >
        @if (form.controls.period.value === '4') {
          <mat-form-field appearance="outline"
            ><mat-label>開始與結束日期</mat-label
            ><mat-date-range-input
              [formGroup]="form"
              [rangePicker]="picker"
              ><input
                aria-label="開始日期"
                matStartDate
                formControlName="start"
                placeholder="開始日期" /><input
                aria-label="結束日期"
                matEndDate
                formControlName="end"
                placeholder="結束日期" /></mat-date-range-input
            ><mat-datepicker-toggle
              matIconSuffix
              [for]="picker"
            /><mat-date-range-picker #picker /><mat-error
              >請選擇有效範圍</mat-error
            ></mat-form-field
          >
        }
        <mat-form-field appearance="outline"
          ><mat-label>申請人（未選表示全部）</mat-label
          ><mat-select formControlName="requesters" multiple>
            @for (user of users$ | async; track user.uid) {
              <mat-option [value]="user.name">{{ user.name }}</mat-option>
            }
          </mat-select></mat-form-field
        >
        <mat-form-field appearance="outline"
          ><mat-label>類型（未選表示全部）</mat-label
          ><mat-select formControlName="types" multiple>
            @for (type of typeList; track type.value) {
              <mat-option [value]="type.value">{{ type.text }}</mat-option>
            }
          </mat-select></mat-form-field
        >
        @if (calloutOptions$ | async; as opts) {
          <mat-form-field appearance="outline"
            ><mat-label>加班通報（未選表示全部）</mat-label
            ><mat-select formControlName="callouts" multiple>
              @if (opts.me) {
                <mat-option [value]="opts.me.uid"
                  >我（{{ opts.me.name }}）</mat-option
                >
              }
              @for (user of opts.others; track user.uid) {
                <mat-option [value]="user.uid"
                  >{{ user.name }}{{ user.departed ? "（已離職）" : "" }}</mat-option
                >
              }
              <mat-option [value]="calloutUnset"
                >未填通報人<span class="option-hint">舊資料</span></mat-option
              >
            </mat-select
            ><mat-hint>只列出由所選通報人通報的加班申請</mat-hint></mat-form-field
          >
        }
        <mat-form-field appearance="outline"
          ><mat-label>排序</mat-label
          ><mat-select formControlName="sort"
            ><mat-option value="date-desc">日期由新到舊</mat-option
            ><mat-option value="date-asc">日期由舊到新</mat-option
            ><mat-option value="name">申請人姓名</mat-option
            ><mat-option value="type">類型</mat-option></mat-select
          ></mat-form-field
        >
      </form></mat-dialog-content
    ><mat-dialog-actions align="end"
      ><button mat-button mat-dialog-close>取消</button
      ><button mat-flat-button [disabled]="!valid" (click)="apply()">
        套用篩選
      </button></mat-dialog-actions
    >`,
  styles: [
    `
      .option-hint {
        margin-left: 12px;
        font-size: 13px;
        color: var(--app-secondary);
      }
      form {
        display: flex;
        flex-direction: column;
        gap: 16px;
        padding-top: 12px;
      }
    `,
  ],
})
export class AttendanceFilterComponent {
  readonly data = inject<
    AttendanceFilters & { allowCustom: boolean }
  >(MAT_DIALOG_DATA);
  readonly ref = inject(MatDialogRef<AttendanceFilterComponent>);
  private readonly userService = inject(UserService);
  private readonly userNamePipe = inject(UserNamePipe);
  readonly users$ = this.userService.getUsersWithinExitWindow();
  readonly typeList = inject(AttendanceService).typeList;
  readonly calloutUnset = CALLOUT_UNSET;
  readonly calloutOptions$ = combineLatest([
    this.users$,
    this.userService.currentUser$,
  ]).pipe(
    map(([users, me]) =>
      calloutOptions(users, me?.uid, this.data.callouts ?? [], (uid) =>
        knownName(this.userNamePipe.transform(uid)),
      ),
    ),
  );
  readonly form = new FormGroup({
    period: new FormControl(this.data.period, {
      nonNullable: true,
      validators: Validators.required,
    }),
    start: new FormControl(this.data.start),
    end: new FormControl(this.data.end),
    requesters: new FormControl(this.data.requesters, { nonNullable: true }),
    types: new FormControl(this.data.types, { nonNullable: true }),
    callouts: new FormControl(this.data.callouts ?? [], { nonNullable: true }),
    sort: new FormControl(this.data.sort, { nonNullable: true }),
  });
  get valid() {
    const v = this.form.getRawValue();
    return (
      this.form.valid &&
      (v.period !== '4' ||
        !!(
          v.start &&
          v.end &&
          startOfDay(v.start) <= startOfDay(v.end)
        ))
    );
  }
  apply() {
    if (this.valid) this.ref.close(this.form.getRawValue());
  }
}

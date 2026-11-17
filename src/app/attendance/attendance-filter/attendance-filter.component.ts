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
import { UserService } from '../../services/user.service';
export interface AttendanceFilters {
  period: string;
  start: Date | null;
  end: Date | null;
  requesters: string[];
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
  providers: [provideNativeDateAdapter()],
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
              [min]="data.min"
              [max]="data.max"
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
    AttendanceFilters & { allowCustom: boolean; min: Date; max: Date }
  >(MAT_DIALOG_DATA);
  readonly ref = inject(MatDialogRef<AttendanceFilterComponent>);
  readonly users$ = inject(UserService).getUsersWithinExitWindow();
  readonly form = new FormGroup({
    period: new FormControl(this.data.period, {
      nonNullable: true,
      validators: Validators.required,
    }),
    start: new FormControl(this.data.start),
    end: new FormControl(this.data.end),
    requesters: new FormControl(this.data.requesters, { nonNullable: true }),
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
          // 日期選擇器以日為單位，邊界不得保留父元件建立時的時分秒。
          startOfDay(v.start) <= startOfDay(v.end) &&
          startOfDay(v.start) >= startOfDay(this.data.min) &&
          startOfDay(v.end) <= startOfDay(this.data.max)
        ))
    );
  }
  apply() {
    if (this.valid) this.ref.close(this.form.getRawValue());
  }
}

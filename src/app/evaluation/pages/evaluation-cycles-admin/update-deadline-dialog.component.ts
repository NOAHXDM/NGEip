/**
 * 修改截止日期對話框（考核週期管理）。
 * 截止日一律以當天 23:59:59.999 儲存，讓同仁在截止日當天仍可填寫。
 */

import { DatePipe } from '@angular/common';
import { Component, inject, signal } from '@angular/core';
import {
  FormControl,
  FormGroup,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatDatepickerModule } from '@angular/material/datepicker';
import {
  MAT_DIALOG_DATA,
  MatDialogModule,
  MatDialogRef,
} from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { Timestamp } from '@angular/fire/firestore';

import { EvaluationCycleService } from '../../services/evaluation-cycle.service';
import { endOfDay, isDeadlineBeforeStart } from '../../utils/cycle-period.util';
import { DATE_PROVIDERS, FORM_DIALOG_STYLES } from './cycle-form-dialog.shared';

export interface UpdateDeadlineDialogData {
  cycleId: string;
  cycleName: string;
  startDate: Date;
  currentDeadline: Date;
}

@Component({
  selector: 'app-update-deadline-dialog',
  standalone: true,
  imports: [
    DatePipe,
    ReactiveFormsModule,
    MatButtonModule,
    MatDialogModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatDatepickerModule,
  ],
  providers: DATE_PROVIDERS,
  template: `
    <div class="dialog-header">
      <h2 mat-dialog-title>修改截止日期</h2>
      <button mat-icon-button type="button" aria-label="關閉" [disabled]="isSubmitting()" (click)="cancel()">
        <mat-icon>close</mat-icon>
      </button>
    </div>

    <mat-dialog-content>
      <dl class="context">
        <div><dt>週期</dt><dd>{{ data.cycleName }}</dd></div>
        <div><dt>原截止日</dt><dd>{{ data.currentDeadline | date: 'yyyy/MM/dd' }}</dd></div>
      </dl>
      <form id="update-deadline-form" [formGroup]="form" (ngSubmit)="submit()">
        <mat-form-field appearance="outline">
          <mat-label>新截止日期</mat-label>
          <input matInput [matDatepicker]="deadlinePicker" formControlName="deadline" [min]="data.startDate" placeholder="yyyy/MM/dd" />
          <mat-datepicker-toggle matIconSuffix [for]="deadlinePicker" />
          <mat-datepicker #deadlinePicker />
          <mat-hint>同仁可填寫至截止日當天結束</mat-hint>
          @if (form.controls.deadline.hasError('required')) {
            <mat-error>截止日期為必填</mat-error>
          } @else if (form.controls.deadline.hasError('deadlineBeforeStart')) {
            <mat-error>截止日期不可早於開始日期（{{ data.startDate | date: 'yyyy/MM/dd' }}）</mat-error>
          }
        </mat-form-field>
      </form>
      @if (submitError()) {
        <p class="submit-error" role="alert">{{ submitError() }}</p>
      }
    </mat-dialog-content>

    <mat-dialog-actions align="end">
      <button mat-button type="button" [disabled]="isSubmitting()" (click)="cancel()">取消</button>
      <button mat-flat-button type="submit" form="update-deadline-form" [disabled]="isSubmitting()">
        {{ isSubmitting() ? '更新中…' : '更新' }}
      </button>
    </mat-dialog-actions>
  `,
  styles: [FORM_DIALOG_STYLES],
})
export class UpdateDeadlineDialogComponent {
  private readonly dialogRef = inject<MatDialogRef<UpdateDeadlineDialogComponent, boolean>>(MatDialogRef);
  private readonly cycleService = inject(EvaluationCycleService);
  readonly data: UpdateDeadlineDialogData = inject(MAT_DIALOG_DATA);

  readonly isSubmitting = signal(false);
  readonly submitError = signal('');

  readonly form = new FormGroup({
    deadline: new FormControl<Date | null>(this.data.currentDeadline, [
      Validators.required,
      (control) =>
        isDeadlineBeforeStart(this.data.startDate, control.value as Date | null)
          ? { deadlineBeforeStart: true }
          : null,
    ]),
  });

  cancel(): void {
    if (!this.isSubmitting()) this.dialogRef.close();
  }

  async submit(): Promise<void> {
    if (this.isSubmitting()) return;
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }

    this.isSubmitting.set(true);
    this.submitError.set('');
    try {
      const deadline = endOfDay(this.form.getRawValue().deadline!);
      await this.cycleService.updateDeadline(this.data.cycleId, Timestamp.fromDate(deadline));
      this.dialogRef.close(true);
    } catch (err) {
      console.error('更新截止日期失敗：', err);
      this.submitError.set('更新失敗，請確認連線或權限後重試；已保留你的輸入。');
    } finally {
      this.isSubmitting.set(false);
    }
  }
}

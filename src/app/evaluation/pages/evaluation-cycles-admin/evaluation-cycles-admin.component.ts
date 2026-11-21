/**
 * 考核週期管理頁面（v11）
 *
 * 功能：
 *  - 列出所有考核週期（狀態 chip、期間、完成率進度條、列「⋯」選單）
 *  - 新增週期（表單 Dialog）
 *  - 修改截止日期（表單 Dialog）
 *  - 結束並發布（確認 Dialog，見 cycle-publish-confirm-dialog.component.ts）
 *  - 開啟指派管理對話框
 *
 * 截止日一律以當天 23:59:59.999 儲存，讓同仁在截止日當天仍可填寫。
 */

import { AsyncPipe, DatePipe } from '@angular/common';
import { Component, ElementRef, inject, signal } from '@angular/core';
import {
  FormControl,
  FormGroup,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import {
  MAT_DATE_LOCALE,
  provideNativeDateAdapter,
} from '@angular/material/core';
import { MatDatepickerModule } from '@angular/material/datepicker';
import {
  MAT_DIALOG_DATA,
  MatDialog,
  MatDialogModule,
  MatDialogRef,
} from '@angular/material/dialog';
import { MatDividerModule } from '@angular/material/divider';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatMenuModule } from '@angular/material/menu';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatSelectModule } from '@angular/material/select';
import { MatSnackBar } from '@angular/material/snack-bar';
import { Timestamp } from '@angular/fire/firestore';
import { Observable } from 'rxjs';

import { CycleStatus, EvaluationCycle } from '../../models/evaluation.models';
import { EvaluationCycleService } from '../../services/evaluation-cycle.service';
import {
  completionRate,
  cyclePeriodValidator,
  endOfDay,
  formatCyclePeriod,
  isDeadlineBeforeStart,
} from '../../utils/cycle-period.util';
import { AssignmentManagementDialogComponent } from './assignment-management-dialog.component';
import {
  CyclePublishConfirmDialogComponent,
  CyclePublishConfirmDialogData,
} from './cycle-publish-confirm-dialog.component';

/** Datepicker 以 zh-TW 顯示 yyyy/MM/dd，與設計稿一致 */
const DATE_PROVIDERS = [
  provideNativeDateAdapter(),
  { provide: MAT_DATE_LOCALE, useValue: 'zh-TW' },
];

const FORM_DIALOG_STYLES = `
  :host { display: block; color: var(--app-text); }
  /* 與其他 Dialog 相同：保留 mat-dialog-title 內距，✕ 置於右上 */
  .dialog-header { display: flex; align-items: center; justify-content: space-between; padding-right: 12px; }
  .dialog-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    column-gap: 16px;
    row-gap: 4px;
    padding-top: 8px;
  }
  mat-form-field { width: 100%; }
  .context { display: grid; gap: 12px; margin: 4px 0 20px; }
  .context dt { font-size: 14px; font-weight: 400; color: var(--app-secondary); }
  .context dd { margin: 2px 0 0; font-weight: 600; }
  .submit-error { margin: 4px 0 0; color: var(--app-error); }
  mat-dialog-actions button { min-height: 48px; min-width: 88px; }
  @media (max-width: 599px) {
    .dialog-grid { grid-template-columns: minmax(0, 1fr); }
  }
`;

// =====================================================================
// 新增週期對話框
// =====================================================================

@Component({
  selector: 'app-create-cycle-dialog',
  standalone: true,
  imports: [
    ReactiveFormsModule,
    MatButtonModule,
    MatDialogModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatSelectModule,
    MatDatepickerModule,
  ],
  providers: DATE_PROVIDERS,
  template: `
    <div class="dialog-header">
      <h2 mat-dialog-title>新增考核週期</h2>
      <button mat-icon-button type="button" aria-label="關閉" [disabled]="isSubmitting()" (click)="cancel()">
        <mat-icon>close</mat-icon>
      </button>
    </div>

    <mat-dialog-content>
      <form id="create-cycle-form" [formGroup]="form" class="dialog-grid" (ngSubmit)="submit()">
        <mat-form-field appearance="outline">
          <mat-label>週期名稱</mat-label>
          <input matInput formControlName="name" placeholder="例：2026 下半年度考核" />
          @if (form.controls.name.hasError('required')) {
            <mat-error>週期名稱為必填</mat-error>
          }
        </mat-form-field>

        <mat-form-field appearance="outline">
          <mat-label>年份</mat-label>
          <input matInput type="number" formControlName="year" min="2000" max="2100" step="1" />
          @if (form.controls.year.invalid) {
            <mat-error>請輸入 2000–2100 之間的年份</mat-error>
          }
        </mat-form-field>

        <mat-form-field appearance="outline">
          <mat-label>類型</mat-label>
          <mat-select formControlName="type">
            <mat-option value="H1">H1（上半年）</mat-option>
            <mat-option value="H2">H2（下半年）</mat-option>
          </mat-select>
        </mat-form-field>

        <mat-form-field appearance="outline">
          <mat-label>開始日期</mat-label>
          <input matInput [matDatepicker]="startPicker" formControlName="startDate" placeholder="yyyy/MM/dd" />
          <mat-datepicker-toggle matIconSuffix [for]="startPicker" />
          <mat-datepicker #startPicker />
          @if (form.controls.startDate.hasError('required')) {
            <mat-error>開始日期為必填</mat-error>
          } @else if (form.controls.startDate.hasError('startOutsideYear')) {
            <mat-error>開始日期需在 {{ form.controls.year.value }} 年內</mat-error>
          }
        </mat-form-field>

        <mat-form-field appearance="outline">
          <mat-label>截止日期</mat-label>
          <input matInput [matDatepicker]="deadlinePicker" formControlName="deadline" [min]="form.controls.startDate.value" placeholder="yyyy/MM/dd" />
          <mat-datepicker-toggle matIconSuffix [for]="deadlinePicker" />
          <mat-datepicker #deadlinePicker />
          <mat-hint>同仁可填寫至截止日當天結束</mat-hint>
          @if (form.controls.deadline.hasError('required')) {
            <mat-error>截止日期為必填</mat-error>
          } @else if (form.controls.deadline.hasError('deadlineBeforeStart')) {
            <mat-error>截止日期不可早於開始日期</mat-error>
          }
        </mat-form-field>
      </form>
      @if (submitError()) {
        <p class="submit-error" role="alert">{{ submitError() }}</p>
      }
    </mat-dialog-content>

    <mat-dialog-actions align="end">
      <button mat-button type="button" [disabled]="isSubmitting()" (click)="cancel()">取消</button>
      <button mat-flat-button type="submit" form="create-cycle-form" [disabled]="isSubmitting()">
        {{ isSubmitting() ? '建立中…' : '建立' }}
      </button>
    </mat-dialog-actions>
  `,
  styles: [FORM_DIALOG_STYLES],
})
export class CreateCycleDialogComponent {
  private readonly dialogRef = inject<MatDialogRef<CreateCycleDialogComponent, string>>(MatDialogRef);
  private readonly cycleService = inject(EvaluationCycleService);

  readonly isSubmitting = signal(false);
  readonly submitError = signal('');

  readonly form = new FormGroup(
    {
      name: new FormControl('', {
        nonNullable: true,
        validators: [Validators.required, Validators.pattern(/\S/)],
      }),
      year: new FormControl<number>(new Date().getFullYear(), {
        nonNullable: true,
        validators: [Validators.required, Validators.min(2000), Validators.max(2100)],
      }),
      type: new FormControl<'H1' | 'H2'>(new Date().getMonth() < 6 ? 'H1' : 'H2', {
        nonNullable: true,
        validators: [Validators.required],
      }),
      startDate: new FormControl<Date | null>(null, [Validators.required]),
      deadline: new FormControl<Date | null>(null, [Validators.required]),
    },
    { validators: cyclePeriodValidator({ start: 'startDate', deadline: 'deadline', year: 'year' }) },
  );

  constructor() {
    // 表單層級的期間錯誤同步到欄位，讓 mat-error 顯示在對應欄位下方。
    this.form.statusChanges.subscribe(() => this.syncPeriodErrors());
  }

  private syncPeriodErrors(): void {
    syncGroupError(this.form.controls.deadline, 'deadlineBeforeStart', this.form.hasError('deadlineBeforeStart'));
    syncGroupError(this.form.controls.startDate, 'startOutsideYear', this.form.hasError('startOutsideYear'));
  }

  cancel(): void {
    if (!this.isSubmitting()) this.dialogRef.close();
  }

  async submit(): Promise<void> {
    if (this.isSubmitting()) return;
    this.syncPeriodErrors();
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }

    this.isSubmitting.set(true);
    this.submitError.set('');
    try {
      const raw = this.form.getRawValue();
      const name = raw.name.trim();
      await this.cycleService.createCycle({
        name,
        year: Number(raw.year),
        type: raw.type,
        startDate: Timestamp.fromDate(raw.startDate!),
        deadline: Timestamp.fromDate(endOfDay(raw.deadline!)),
      });
      this.dialogRef.close(name);
    } catch (err) {
      console.error('建立週期失敗：', err);
      this.submitError.set('建立失敗，請確認連線或權限後重試；已保留你的輸入。');
    } finally {
      this.isSubmitting.set(false);
    }
  }
}

/** 把 FormGroup 層級錯誤加到／移出欄位，保留欄位原本的其他錯誤 */
function syncGroupError(
  control: FormControl,
  key: string,
  hasError: boolean,
): void {
  const current = { ...(control.errors ?? {}) };
  if (hasError === !!current[key]) return;
  if (hasError) current[key] = true;
  else delete current[key];
  control.setErrors(Object.keys(current).length ? current : null, { emitEvent: false });
}

// =====================================================================
// 修改截止日期對話框
// =====================================================================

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

// =====================================================================
// 狀態對應表
// =====================================================================

export const CYCLE_STATUS_VIEW: Record<CycleStatus, { label: string; icon: string; tone: string }> = {
  active: { label: '進行中', icon: 'radio_button_checked', tone: 'approved' },
  expired_pending: { label: '已截止，待確認', icon: 'hourglass_bottom', tone: 'pending' },
  closed: { label: '已關閉', icon: 'lock', tone: '' },
};

// =====================================================================
// 主頁面：考核週期管理
// =====================================================================

@Component({
  selector: 'app-evaluation-cycles-admin',
  standalone: true,
  imports: [
    AsyncPipe,
    DatePipe,
    MatButtonModule,
    MatDialogModule,
    MatDividerModule,
    MatIconModule,
    MatMenuModule,
    MatProgressBarModule,
  ],
  templateUrl: './evaluation-cycles-admin.component.html',
  styleUrl: './evaluation-cycles-admin.component.scss',
})
export class EvaluationCyclesAdminComponent {
  private readonly cycleService = inject(EvaluationCycleService);
  private readonly dialog = inject(MatDialog);
  private readonly snackBar = inject(MatSnackBar);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  readonly cycles$: Observable<EvaluationCycle[]> = this.cycleService.getCycles();

  statusOf(cycle: EvaluationCycle) {
    return CYCLE_STATUS_VIEW[cycle.status] ?? CYCLE_STATUS_VIEW.active;
  }

  /** 期間：同年只顯示月日（年份已在週期名稱下方）；跨年才顯示完整日期 */
  periodLabel(cycle: EvaluationCycle): string {
    return formatCyclePeriod(cycle.startDate.toDate(), cycle.deadline.toDate());
  }

  completionRate(cycle: EvaluationCycle): number {
    return completionRate(cycle.completedAssignments, cycle.totalAssignments);
  }

  openCreateDialog(): void {
    this.dialog
      .open(CreateCycleDialogComponent, {
        width: '720px',
        maxWidth: 'calc(100vw - 32px)',
        maxHeight: '90dvh',
        disableClose: true,
      })
      .afterClosed()
      .subscribe((name) => {
        if (name) this.notify(`已新增考核週期「${name}」`);
      });
  }

  openUpdateDeadlineDialog(cycle: EvaluationCycle): void {
    this.dialog
      .open(UpdateDeadlineDialogComponent, {
        width: '560px',
        maxWidth: 'calc(100vw - 32px)',
        maxHeight: '90dvh',
        disableClose: true,
        data: {
          cycleId: cycle.id,
          cycleName: cycle.name,
          startDate: cycle.startDate.toDate(),
          currentDeadline: cycle.deadline.toDate(),
        } satisfies UpdateDeadlineDialogData,
      })
      .afterClosed()
      .subscribe((updated) => {
        if (updated) this.notify(`已更新「${cycle.name}」的截止日期`);
        this.restoreRowFocus(cycle.id);
      });
  }

  openAssignmentDialog(cycle: EvaluationCycle): void {
    this.dialog
      .open(AssignmentManagementDialogComponent, {
        width: '860px',
        maxWidth: 'calc(100vw - 32px)',
        maxHeight: '90dvh',
        data: {
          cycleId: cycle.id,
          cycleName: cycle.name,
          deadline: cycle.deadline,
        },
      })
      .afterClosed()
      .subscribe(() => this.restoreRowFocus(cycle.id));
  }

  closeAndPublish(cycle: EvaluationCycle): void {
    if (cycle.status === 'closed') return;
    this.dialog
      .open(CyclePublishConfirmDialogComponent, {
        width: '520px',
        maxWidth: 'calc(100vw - 32px)',
        data: {
          cycleId: cycle.id,
          cycleName: cycle.name,
          completedAssignments: cycle.completedAssignments,
          totalAssignments: cycle.totalAssignments,
        } satisfies CyclePublishConfirmDialogData,
      })
      .afterClosed()
      .subscribe((published) => {
        if (published) this.notify(`已結束並發布「${cycle.name}」`);
        this.restoreRowFocus(cycle.id);
      });
  }

  private notify(message: string): void {
    this.snackBar.open(message, '關閉', { duration: 5000, verticalPosition: 'top' });
  }

  /** 選單項目在 Dialog 開啟時已移除，需手動把焦點還給該列的「⋯」 */
  private restoreRowFocus(cycleId: string): void {
    setTimeout(() =>
      this.host.nativeElement
        .querySelector<HTMLButtonElement>(`.row-menu[data-cycle-id="${CSS.escape(cycleId)}"]`)
        ?.focus(),
    );
  }
}

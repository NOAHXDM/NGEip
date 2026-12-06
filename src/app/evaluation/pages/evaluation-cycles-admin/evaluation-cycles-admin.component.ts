/**
 * 考核週期管理頁面（v11）
 *
 * 功能：
 *  - 列出所有考核週期（狀態 chip、期間、完成率進度條、列「⋯」選單）
 *  - 新增週期（表單 Dialog）
 *  - 修改截止日期（表單 Dialog，見 update-deadline-dialog.component.ts）
 *  - 結束並發布（確認 Dialog，見 cycle-publish-confirm-dialog.component.ts）
 *  - 開啟指派管理對話框
 *
 * 截止日一律以當天 23:59:59.999 儲存，讓同仁在截止日當天仍可填寫。
 */

import { AsyncPipe, DatePipe } from '@angular/common';
import { Component, DestroyRef, ElementRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  FormControl,
  FormGroup,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatDatepickerModule } from '@angular/material/datepicker';
import {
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

import { EvaluationCycle } from '../../models/evaluation.models';
import { CYCLE_STATUS_VIEW } from '../../utils/cycle-status';
import { EvaluationCycleService } from '../../services/evaluation-cycle.service';
import {
  completionRate,
  cyclePeriodValidator,
  endOfDay,
  formatCyclePeriod,
} from '../../utils/cycle-period.util';
import { AssignmentManagementDialogComponent } from './assignment-management-dialog.component';
import { DATE_PROVIDERS, FORM_DIALOG_STYLES } from './cycle-form-dialog.shared';
import {
  UpdateDeadlineDialogComponent,
  UpdateDeadlineDialogData,
} from './update-deadline-dialog.component';
import {
  CyclePublishConfirmDialogComponent,
  CyclePublishConfirmDialogData,
} from './cycle-publish-confirm-dialog.component';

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

  /** 各週期已完成指派數（#50：由指派 status 即時計算，不再讀週期文件上的計數欄位） */
  readonly completedCounts = signal<ReadonlyMap<string, number>>(new Map());

  /** 發布確認對話框開啟中（避免 await 期間連點開出多個對話框） */
  private publishing = false;

  /** 計數查詢進行中（避免同一週期重複發出查詢） */
  private readonly countLoading = new Set<string>();
  /** 查詢進行中又收到新排放的週期：查詢完成後補查一次，避免數字停在舊值 */
  private readonly countRecheck = new Set<string>();

  constructor() {
    this.cycles$.pipe(takeUntilDestroyed(inject(DestroyRef))).subscribe((cycles) => {
      for (const cycle of cycles) {
        // 只快取 closed 週期（計數不再變動）；active 週期每次排放都重查，避免數字過期。
        if (cycle.status === 'closed' && this.completedCounts().has(cycle.id)) continue;
        if (this.countLoading.has(cycle.id)) {
          this.countRecheck.add(cycle.id);
          continue;
        }
        this.loadCompletedCount(cycle);
      }
    });
  }

  private loadCompletedCount(cycle: EvaluationCycle): void {
    this.countLoading.add(cycle.id);
    void this.cycleService
      .getCompletedAssignmentCount(cycle.id)
      .then((count) => {
        this.completedCounts.update((m) => new Map(m).set(cycle.id, count));
      })
      .catch((err) => {
        console.error(`載入「${cycle.name}」已完成數失敗：`, err);
      })
      .finally(() => {
        this.countLoading.delete(cycle.id);
        if (this.countRecheck.delete(cycle.id)) this.loadCompletedCount(cycle);
      });
  }

  statusOf(cycle: EvaluationCycle) {
    return CYCLE_STATUS_VIEW[cycle.status] ?? CYCLE_STATUS_VIEW.active;
  }

  /** 期間：同年只顯示月日（年份已在週期名稱下方）；跨年才顯示完整日期 */
  periodLabel(cycle: EvaluationCycle): string {
    return formatCyclePeriod(cycle.startDate.toDate(), cycle.deadline.toDate());
  }

  completionRate(cycle: EvaluationCycle): number {
    return completionRate(this.completedCounts().get(cycle.id) ?? 0, cycle.totalAssignments);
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

  async closeAndPublish(cycle: EvaluationCycle): Promise<void> {
    if (cycle.status === 'closed' || this.publishing) return;
    this.publishing = true;
    // 發布決策一律現查即時計數（#50），不使用清單快取（可能過期）。
    // 計數取不到時不以 0 充數：中止並提示錯誤（發布不可逆）。
    let completed: number;
    try {
      completed = await this.cycleService.getCompletedAssignmentCount(cycle.id);
    } catch (err) {
      console.error('取得已完成數失敗：', err);
      this.notify('無法取得已完成數，請確認連線後再試。');
      this.publishing = false;
      return;
    }
    try {
      this.dialog
        .open(CyclePublishConfirmDialogComponent, {
          width: '520px',
          maxWidth: 'calc(100vw - 32px)',
          data: {
            cycleId: cycle.id,
            cycleName: cycle.name,
            completedAssignments: completed,
            totalAssignments: cycle.totalAssignments,
          } satisfies CyclePublishConfirmDialogData,
        })
        .afterClosed()
        .subscribe((published) => {
          this.publishing = false;
          if (published) this.notify(`已結束並發布「${cycle.name}」`);
          this.restoreRowFocus(cycle.id);
        });
    } catch (err) {
      // dialog.open 同步失敗時復位旗標並提示，不再重新拋出
      this.publishing = false;
      console.error('開啟發布確認對話框失敗：', err);
      this.notify('開啟發布確認對話框失敗，請稍後再試。');
    }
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

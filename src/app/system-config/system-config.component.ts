import { Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  FormArray,
  FormControl,
  FormGroup,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatSnackBar } from '@angular/material/snack-bar';
import { Subscription, finalize, take } from 'rxjs';

import { AttendanceService } from '../services/attendance.service';
import { License, SystemConfigService } from '../services/system-config.service';
import { UserService } from '../services/user.service';

/** 與 firestore.rules 的 validLicenseSettings 同步 */
export const MAX_USERS_LIMIT = 10000;
export const SETTLEMENT_YEAR_MIN = 2000;
export const SETTLEMENT_YEAR_MAX = 2100;

interface ReasonOption {
  value: number;
  text: string;
}

/** 將 license 的原因 enum 陣列轉為與選項順序一致的勾選狀態 */
export function toReasonFlags(
  selected: readonly number[] | undefined,
  options: readonly ReasonOption[],
): boolean[] {
  const set = new Set(selected ?? []);
  return options.map((option) => set.has(option.value));
}

/** 將勾選狀態轉回原因 enum 陣列（依選項順序） */
export function toReasonValues(
  flags: readonly (boolean | null | undefined)[] | undefined,
  options: readonly ReasonOption[],
): number[] {
  return options
    .filter((_, idx) => !!flags?.[idx])
    .map((option) => option.value);
}

type LoadState = 'loading' | 'ready' | 'error';

@Component({
  selector: 'app-system-config',
  standalone: true,
  imports: [
    MatButtonModule,
    MatCheckboxModule,
    MatFormFieldModule,
    MatInputModule,
    MatProgressBarModule,
    ReactiveFormsModule,
  ],
  templateUrl: './system-config.component.html',
  styleUrl: './system-config.component.scss',
})
export class SystemConfigComponent {
  private readonly systemConfigService = inject(SystemConfigService);
  private readonly snackBar = inject(MatSnackBar);
  private readonly destroyRef = inject(DestroyRef);
  readonly reasonPriorityList = inject(AttendanceService).reasonPriorityList;

  readonly loadState = signal<LoadState>('loading');
  readonly saving = signal(false);
  readonly saveError = signal('');

  readonly configForm = new FormGroup({
    currentUsers: new FormControl({ value: 0, disabled: true }),
    maxUsers: new FormControl<number | null>(null, [
      Validators.required,
      Validators.min(1),
      Validators.max(MAX_USERS_LIMIT),
      Validators.pattern(/^\d+$/),
    ]),
    initialSettlementYear: new FormControl<number | null>(null, [
      Validators.required,
      Validators.min(SETTLEMENT_YEAR_MIN),
      Validators.max(SETTLEMENT_YEAR_MAX),
      Validators.pattern(/^\d+$/),
    ]),
    timeFilterRange: new FormControl(false, { nonNullable: true }),
    overtimePriorityReplacedByLeave: new FormArray(
      this.reasonPriorityList.map(
        () => new FormControl(false, { nonNullable: true }),
      ),
    ),
  });

  private licenseSub?: Subscription;

  constructor() {
    this.loadLicense();
    inject(UserService)
      .list$.pipe(takeUntilDestroyed())
      .subscribe((users) => {
        this.configForm.controls.currentUsers.setValue(
          users.filter((user) => !user.exitDate).length,
        );
      });
  }

  maxUsersError(): string {
    const control = this.configForm.controls.maxUsers;
    if (control.hasError('max')) {
      return `最大使用者數不可超過 ${MAX_USERS_LIMIT}。`;
    }
    if (control.hasError('pattern')) return '請輸入整數。';
    return '最大使用者數至少為 1。';
  }

  reload(): void {
    this.loadLicense();
  }

  /**
   * 授權設定為即時串流；使用者編輯中（dirty）時不以遠端值覆蓋，
   * 避免其他管理員儲存時吃掉尚未送出的修改。
   */
  private loadLicense(): void {
    this.licenseSub?.unsubscribe();
    this.loadState.set('loading');
    this.licenseSub = this.systemConfigService.license$
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (license) => this.applyLicense(license),
        error: () => this.loadState.set('error'),
      });
  }

  private applyLicense(license: License | undefined): void {
    if (!license) {
      this.loadState.set('error');
      return;
    }
    if (this.loadState() === 'ready' && this.configForm.dirty) return;
    this.configForm.patchValue({
      maxUsers: license.maxUsers,
      initialSettlementYear: license.initialSettlementYear,
      timeFilterRange: !!license.timeFilterRange,
      overtimePriorityReplacedByLeave: toReasonFlags(
        license.overtimePriorityReplacedByLeave,
        this.reasonPriorityList,
      ),
    });
    this.configForm.markAsPristine();
    this.loadState.set('ready');
  }

  updateLicense(): void {
    if (this.saving() || this.loadState() !== 'ready') return;
    if (this.configForm.invalid) {
      this.configForm.markAllAsTouched();
      return;
    }
    this.saving.set(true);
    this.saveError.set('');
    const value = this.configForm.getRawValue();

    this.systemConfigService
      .updateLicense(
        Number(value.maxUsers),
        Number(value.initialSettlementYear),
        value.timeFilterRange,
        toReasonValues(
          value.overtimePriorityReplacedByLeave,
          this.reasonPriorityList,
        ),
      )
      .pipe(
        take(1),
        finalize(() => this.saving.set(false)),
      )
      .subscribe({
        next: () => {
          this.configForm.markAsPristine();
          this.snackBar.open('系統設定已更新', '關閉', {
            horizontalPosition: 'center',
            verticalPosition: 'top',
            duration: 5000,
          });
        },
        error: () => {
          this.saveError.set('更新失敗，請確認連線後重試；已保留你的輸入。');
        },
      });
  }
}

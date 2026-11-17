import { AsyncPipe, CommonModule } from '@angular/common';
import { Component, Inject, inject, signal } from '@angular/core';
import {
  MAT_DIALOG_DATA,
  MatDialogTitle,
  MatDialogContent,
  MatDialogActions,
  MatDialogClose,
} from '@angular/material/dialog';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatTableModule } from '@angular/material/table';
import { MatSnackBar, MatSnackBarModule } from '@angular/material/snack-bar';
import { Observable, take, switchMap, map } from 'rxjs';

import {
  LaptopInstallment,
  SubsidyApplication,
  SubsidyService,
} from '../../services/subsidy.service';
import { UserService } from '../../services/user.service';
import { FirestoreTimestampPipe } from '../../pipes/firestore-timestamp.pipe';
import { UserNamePipe } from '../../pipes/user-name.pipe';

@Component({
  selector: 'app-laptop-installment-dialog',
  standalone: true,
  imports: [
    AsyncPipe,
    CommonModule,
    MatDialogTitle,
    MatDialogContent,
    MatDialogActions,
    MatDialogClose,
    MatButtonModule,
    MatIconModule,
    MatTableModule,
    MatSnackBarModule,
    FirestoreTimestampPipe,
    UserNamePipe,
  ],
  templateUrl: './laptop-installment-dialog.component.html',
  styleUrl: './laptop-installment-dialog.component.scss',
})
export class LaptopInstallmentDialogComponent {
  readonly subsidyService = inject(SubsidyService);
  readonly userService = inject(UserService);
  readonly snackBar = inject(MatSnackBar);

  installmentsList$: Observable<LaptopInstallment[]>;
  displayedColumns: string[] = [
    'installmentNumber',
    'receivedDate',
    'amount',
    'recordedBy',
  ];

  // 計算補助資訊
  subsidyInfo: {
    totalSubsidy: number;
    installmentAmounts: number[];
  };

  constructor(
    @Inject(MAT_DIALOG_DATA) public data: { application: SubsidyApplication }
  ) {
    this.installmentsList$ = this.subsidyService.getInstallments(
      this.data.application.id!
    );

    // 計算筆電補助資訊
    const invoiceAmount = this.data.application.invoiceAmount || 0;
    this.subsidyInfo = this.subsidyService.calculateLaptopSubsidy(invoiceAmount);
  }

  readonly busy = signal(false);

  summarize(installments: readonly Pick<LaptopInstallment, 'amount'>[]): InstallmentSummary {
    return summarizeInstallments(installments, this.subsidyInfo);
  }

  getInstallmentAmount(installmentNumber: number): number {
    return this.subsidyInfo.installmentAmounts[installmentNumber - 1] || 0;
  }

  recordNextInstallment() {
    this.installmentsList$.pipe(take(1)).subscribe({
      next: (installments) => {
        const nextNumber = installments.length + 1;

        // 檢查是否超過36期
        if (nextNumber > 36) {
          this.openSnackBar('所有 36 期分期記錄已完成');
          return;
        }

        // 取得該期應領取的金額
        const installmentAmount = this.getInstallmentAmount(nextNumber);

        // 如果該期金額為0，表示補助已領完
        if (installmentAmount === 0) {
          this.openSnackBar('所有補助金額已全數收取');
          return;
        }

        this.busy.set(true);
        this.userService.currentUser$
          .pipe(
            take(1),
            switchMap((user) =>
              this.subsidyService.recordInstallment(
                this.data.application.id!,
                nextNumber,
                installmentAmount,
                user.uid!
              )
            )
          )
          .subscribe({
            next: () => {
              this.busy.set(false);
              this.openSnackBar(`第 ${nextNumber} 期已記錄（NT$ ${installmentAmount.toLocaleString('zh-TW')}）`);
            },
            error: (error) => {
              this.busy.set(false);
              this.openSnackBar(`記錄失敗：${error.message}`);
            },
          });
      },
    });
  }

  recordCustomInstallment() {
    this.installmentsList$.pipe(take(1)).subscribe({
      next: (installments) => {
        const nextNumber = installments.length + 1;

        // 檢查是否超過36期
        if (nextNumber > 36) {
          this.openSnackBar('所有 36 期分期記錄已完成');
          return;
        }

        // 提示使用者輸入金額
        const amountInput = window.prompt(
          `請輸入第 ${nextNumber} 期的金額:`,
          ''
        );

        // 使用者取消輸入
        if (amountInput === null) {
          return;
        }

        // 驗證輸入
        const amount = parseFloat(amountInput);
        if (isNaN(amount) || amount <= 0) {
          this.openSnackBar('請輸入有效金額（必須大於 0）');
          return;
        }

        this.busy.set(true);
        this.userService.currentUser$
          .pipe(
            take(1),
            switchMap((user) =>
              this.subsidyService.recordInstallment(
                this.data.application.id!,
                nextNumber,
                amount,
                user.uid!
              )
            )
          )
          .subscribe({
            next: () => {
              this.busy.set(false);
              this.openSnackBar(`第 ${nextNumber} 期已記錄（NT$ ${amount.toLocaleString('zh-TW')}）`);
            },
            error: (error) => {
              this.busy.set(false);
              this.openSnackBar(`記錄失敗：${error.message}`);
            },
          });
      },
    });
  }

  openSnackBar(message: string) {
    this.snackBar.open(message, '關閉', {
      horizontalPosition: 'center',
      verticalPosition: 'top',
      duration: 5000,
    });
  }
}

export interface InstallmentSummary {
  recordedCount: number;
  recordedAmount: number;
  remainingAmount: number;
  /** 0–1，用於進度條 */
  ratio: number;
  nextNumber: number;
  nextAmount: number;
  complete: boolean;
}

/** 彙整已記錄分期；下一期沿用 recordNextInstallment 的「已記錄筆數＋1」規則。 */
export function summarizeInstallments(
  installments: readonly Pick<LaptopInstallment, 'amount'>[],
  plan: { totalSubsidy: number; installmentAmounts: number[] },
): InstallmentSummary {
  const recordedCount = installments.length;
  const recordedAmount = installments.reduce((sum, item) => sum + (Number(item.amount) || 0), 0);
  const nextNumber = recordedCount + 1;
  const nextAmount = plan.installmentAmounts[nextNumber - 1] || 0;
  return {
    recordedCount,
    recordedAmount,
    remainingAmount: Math.max(plan.totalSubsidy - recordedAmount, 0),
    ratio: plan.totalSubsidy > 0 ? Math.min(recordedAmount / plan.totalSubsidy, 1) : 0,
    nextNumber,
    nextAmount,
    complete: recordedCount >= plan.installmentAmounts.length || nextAmount === 0,
  };
}

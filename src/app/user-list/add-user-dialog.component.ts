import { Component, inject, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSnackBar } from '@angular/material/snack-bar';
import { firstValueFrom } from 'rxjs';

import { normalizeEmail, USER_NAME_MAX_LENGTH, UserService } from '../services/user.service';

interface AccountError {
  message: string;
  details?: { reason?: string };
}

@Component({
  selector: 'app-add-user-dialog',
  standalone: true,
  imports: [MatButtonModule, MatDialogModule, MatFormFieldModule, MatInputModule, ReactiveFormsModule],
  templateUrl: './add-user-dialog.component.html',
  styleUrl: './add-user-dialog.component.scss',
})
export class AddUserDialogComponent {
  private readonly userService = inject(UserService);
  private readonly snackBar = inject(MatSnackBar);
  private readonly dialogRef = inject<MatDialogRef<AddUserDialogComponent>>(MatDialogRef);

  readonly nameMaxLength = USER_NAME_MAX_LENGTH;
  readonly busy = signal(false);
  readonly errorMessage = signal('');
  readonly mailFailedEmail = signal('');
  readonly form = new FormGroup({
    name: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.pattern(/\S/), Validators.maxLength(USER_NAME_MAX_LENGTH)],
    }),
    email: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.email] }),
  });

  async create(): Promise<void> {
    if (this.busy()) return;
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const { name, email } = this.form.getRawValue();
    this.setBusy(true);
    this.errorMessage.set('');
    try {
      await firstValueFrom(this.userService.createAccount(name, email));
    } catch (error) {
      this.errorMessage.set(accountErrorMessage(error as AccountError));
      this.setBusy(false);
      return;
    }
    try {
      await firstValueFrom(this.userService.sendPasswordReset(email));
      this.snackBar.open(`已建立${name.trim()}的帳號，設定密碼信已寄出`, '關閉', { duration: 5000 });
      this.dialogRef.close();
    } catch {
      this.mailFailedEmail.set(normalizeEmail(email));
      this.busy.set(false);
    }
  }

  private setBusy(busy: boolean): void {
    this.busy.set(busy);
    this.dialogRef.disableClose = busy;
  }
}

function accountErrorMessage({ message, details }: AccountError): string {
  return details?.reason && details.reason !== 'INTERNAL'
    ? message.replace(/ \[\d+\]$/, '')
    : '無法確認是否建立成功。請先查看同仁清單，若已出現這位同仁請勿重複新增，並請對方在登入頁使用「忘記密碼」。';
}

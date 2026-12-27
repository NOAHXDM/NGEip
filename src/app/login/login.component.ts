import { Component, signal } from '@angular/core';
import {
  FormControl,
  FormGroup,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatDividerModule } from '@angular/material/divider';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatSnackBar } from '@angular/material/snack-bar';

import { UserService } from '../services/user.service';
import { finalize, take } from 'rxjs';

@Component({
  selector: 'app-login',
  standalone: true,
  imports: [
    RouterLink,
    ReactiveFormsModule,
    MatButtonModule,
    MatDividerModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
  ],
  templateUrl: './login.component.html',
  styleUrl: './login.component.scss',
})
export class LoginComponent {
  inProgress = false;
  errorMessage = '';
  resetMessage = '';
  passwordVisible = signal(false);
  loginForm = new FormGroup({
    email: new FormControl('', [Validators.required, Validators.email]),
    password: new FormControl('', [Validators.required]),
  });

  constructor(
    private userService: UserService,
    private _snackBar: MatSnackBar,
    private _router: Router,
  ) {}

  login() {
    if (this.inProgress || this.loginForm.invalid) {
      this.loginForm.markAllAsTouched();
      return;
    }
    this.errorMessage = '';
    this.resetMessage = '';
    this.inProgress = true;
    const { email, password } = this.loginForm.value;

    this.userService
      .login(email!, password!)
      .pipe(
        take(1),
        finalize(() => {
          this.inProgress = false;
        }),
      )
      .subscribe({
        next: () => this._router.navigate(['/']),
        error: () => {
          this.errorMessage = '登入失敗，請確認電子郵件與密碼，或稍後再試。';
        },
      });
  }

  resetPassword() {
    if (this.inProgress) return;
    this.errorMessage = '';
    this.resetMessage = '';
    const email = this.loginForm.controls.email;
    if (email.invalid) {
      email.markAsTouched();
      this.errorMessage = '請先在上方輸入電子郵件，再按「忘記密碼」。';
      return;
    }
    this.inProgress = true;
    this.userService
      .sendPasswordReset(email.value!)
      .pipe(finalize(() => (this.inProgress = false)))
      .subscribe({
        next: () => this.showResetResult(),
        error: (error: { code?: string }) => {
          if (error.code === 'auth/network-request-failed') {
            this.errorMessage = '無法連線，請確認網路後再試。';
          } else {
            this.showResetResult();
          }
        },
      });
  }

  private showResetResult() {
    this.resetMessage = '若此電子郵件已有帳號，你會收到設定密碼的信件。請一併檢查垃圾郵件匣。';
  }

  openSnackBar(message: string) {
    this._snackBar.open(message, '關閉', {
      horizontalPosition: 'center',
      verticalPosition: 'top',
      duration: 5000,
    });
  }

  passwordVisibleToggle(event: MouseEvent) {
    this.passwordVisible.update((value) => !value);
    event.stopPropagation();
  }
}

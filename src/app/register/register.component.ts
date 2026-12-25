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
import { MatSnackBar, MatSnackBarModule } from '@angular/material/snack-bar';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { finalize, take } from 'rxjs';

import {
  License,
  SystemConfigService,
} from '../services/system-config.service';
import { USER_NAME_MAX_LENGTH, UserService } from '../services/user.service';

@Component({
  selector: 'app-register',
  standalone: true,
  imports: [
    RouterLink,
    ReactiveFormsModule,
    MatButtonModule,
    MatDividerModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatSnackBarModule,
  ],
  templateUrl: './register.component.html',
  styleUrl: './register.component.scss',
})
export class RegisterComponent {
  inProgress = false;
  registerForm = new FormGroup({
    email: new FormControl('', [Validators.required, Validators.email]),
    password: new FormControl('', [Validators.required]),
    name: new FormControl('', [
      Validators.required,
      Validators.pattern(/\S/),
      Validators.maxLength(USER_NAME_MAX_LENGTH),
    ]),
  });
  readonly nameMaxLength = USER_NAME_MAX_LENGTH;
  errorMessage = '';
  passwordVisible = signal(false);
  license?: License;
  licenseState: 'loading' | 'active' | 'inactive' | 'error' = 'loading';

  constructor(
    private systemConfigService: SystemConfigService,
    private userService: UserService,
    private _snackBar: MatSnackBar,
    private _router: Router,
  ) {
    this.systemConfigService.createLicenseIfNotExists().subscribe();
    this.systemConfigService.license$.pipe(takeUntilDestroyed()).subscribe({
      next: (license) => {
        this.license = license;
        this.licenseState = license ? 'active' : 'inactive';
      },
      error: () => {
        this.licenseState = 'error';
      },
    });
  }

  register() {
    if (this.inProgress || this.registerForm.invalid) {
      this.registerForm.markAllAsTouched();
      return;
    }
    this.errorMessage = '';
    if (!this.license) {
      this.openSnackBar('您的授權尚未啟用，請先啟用後再繼續。');
      return;
    }

    this.inProgress = true;
    const { email, password, name } = this.registerForm.value;
    this.userService
      .createUser(email!, password!, name!)
      .pipe(
        take(1),
        finalize(() => {
          this.inProgress = false;
        }),
      )
      .subscribe({
        next: () => this._router.navigate(['/']),
        error: () => {
          this.errorMessage = '建立帳號失敗，請確認輸入資料或稍後再試。';
        },
        complete: () => (this.inProgress = false),
      });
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

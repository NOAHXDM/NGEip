import { Component, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatDialog } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { Router, RouterOutlet } from '@angular/router';
import { FormControl, ReactiveFormsModule } from '@angular/forms';

import { catchError, exhaustMap, filter, of } from 'rxjs';

import { TimezoneService } from './services/timezone.service';
import { UserService } from './services/user.service';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [RouterOutlet, ReactiveFormsModule],
  templateUrl: './app.component.html',
  styleUrl: './app.component.scss',
})
export class AppComponent {
  timezoneService = inject(TimezoneService);
  timezoneOptions = this.timezoneService.getTimezoneOptions();
  timezoneSelected = new FormControl(0);
  private readonly dialog = inject(MatDialog);
  private readonly snackBar = inject(MatSnackBar);
  private readonly router = inject(Router);

  constructor() {
    const userService = inject(UserService);
    userService.access$
      .pipe(
        filter((access) => access === 'denied'),
        exhaustMap(() => userService.logout().pipe(catchError(() => of(undefined)))),
        takeUntilDestroyed()
      )
      .subscribe(() => {
        this.dialog.closeAll();
        this.snackBar.open('此帳號沒有在職同仁資料，已為你登出。如有疑問請聯繫管理員。', '關閉');
        void this.router.navigateByUrl('/Login');
      });
  }

  ngOnInit() {
    const clientTimezoneOption = this.timezoneService.getCurrentTimezoneOption();
    this.timezoneSelected.setValue(clientTimezoneOption.offset);

    this.timezoneSelected.valueChanges.subscribe({
      next: (value) => {
        this.timezoneService.setClientTimezone(Number(value));
        // TODO: Smoothly update the UI instead of refreshing the entire webpage.
        location.reload();
      },
    });
  }
}

import { openUserDetail } from '../user-detail/open-user-detail';
import { Component, Input } from '@angular/core';
import { Observable, take } from 'rxjs';
import { MatBadgeModule } from '@angular/material/badge';
import {
  telegramProfileUrl,
  User,
  UserService,
} from '../services/user.service';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';

@Component({
  selector: 'app-user-card-easy',
  standalone: true,
  imports: [MatIconModule, MatDialogModule, MatBadgeModule],
  templateUrl: './user-card-easy.component.html',
  styleUrl: './user-card-easy.component.scss',
})
export class UserCardEasyComponent {
  @Input() user!: User;
  readonly isAdmin$: Observable<boolean>;

  constructor(
    private userService: UserService,
    private _dialog: MatDialog,
  ) {
    this.isAdmin$ = this.userService.isAdmin$;
  }

  openUserProfileDialog() {
    openUserDetail(this._dialog, this.user);
  }

  telegramUrl(): string | null {
    return telegramProfileUrl(this.user.telegramUsername);
  }
}

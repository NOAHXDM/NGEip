import { Component, inject, Input } from '@angular/core';
import { MatDialog } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';

import { User } from '../services/user.service';
import { openUserDetail } from '../user-detail/open-user-detail';

/** 首頁側欄的同仁卡片：點擊開啟同仁詳情（管理員可再進入編輯）。 */
@Component({
  selector: 'app-user-card-easy',
  standalone: true,
  templateUrl: './user-card-easy.component.html',
  styleUrl: './user-card-easy.component.scss',
})
export class UserCardEasyComponent {
  @Input() user!: User;
  private readonly dialog = inject(MatDialog);
  private readonly snackBar = inject(MatSnackBar);

  openDetail() {
    openUserDetail(this.dialog, this.snackBar, this.user);
  }
}

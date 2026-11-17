import { MatDialog } from '@angular/material/dialog';

import { User } from '../services/user.service';
import { UserProfileComponent } from '../user-profile/user-profile.component';
import { USER_DETAIL_EDIT, UserDetailComponent } from './user-detail.component';

/**
 * 開啟同仁詳情；管理員按「編輯資料」後接著開啟個人資料編輯。
 * 首頁同仁卡片與 /Users 共用，避免某個入口漏接編輯結果。
 */
export function openUserDetail(dialog: MatDialog, user: User): void {
  dialog
    .open(UserDetailComponent, {
      data: user,
      width: '600px',
      maxWidth: 'calc(100vw - 32px)',
      maxHeight: '90dvh',
    })
    .afterClosed()
    .subscribe((result) => {
      if (result === USER_DETAIL_EDIT) openUserProfileEditor(dialog, user);
    });
}

export function openUserProfileEditor(dialog: MatDialog, user: User): void {
  dialog.open(UserProfileComponent, {
    data: { user },
    width: '896px',
    maxWidth: 'calc(100vw - 32px)',
    maxHeight: '90dvh',
  });
}

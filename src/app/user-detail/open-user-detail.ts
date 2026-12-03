import { MatDialog } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';

import { User } from '../services/user.service';
import { USER_DETAIL_EDIT, UserDetailComponent } from './user-detail.component';

/**
 * 開啟同仁詳情；管理員按「編輯資料」後接著開啟個人資料編輯。
 * 首頁同仁卡片與 /Users 共用，避免某個入口漏接編輯結果。
 */
export function openUserDetail(dialog: MatDialog, snackBar: MatSnackBar, user: User): void {
  dialog
    .open(UserDetailComponent, {
      data: user,
      width: '600px',
      maxWidth: 'calc(100vw - 32px)',
      maxHeight: '90dvh',
    })
    .afterClosed()
    .subscribe((result) => {
      if (result === USER_DETAIL_EDIT) void openUserProfileEditor(dialog, snackBar, user);
    });
}

export async function openUserProfileEditor(
  dialog: MatDialog,
  snackBar: MatSnackBar,
  user: User,
  loadEditor = () => import('../user-profile/user-profile.component'),
): Promise<void> {
  let editor: Awaited<ReturnType<typeof loadEditor>>;
  try {
    editor = await loadEditor();
  } catch {
    snackBar.open('無法載入個人資料編輯器，請確認網路連線後重新整理頁面，再試一次。', '關閉');
    return;
  }
  dialog.open(editor.UserProfileComponent, {
    data: { user },
    width: '896px',
    maxWidth: 'calc(100vw - 32px)',
    maxHeight: '90dvh',
  });
}

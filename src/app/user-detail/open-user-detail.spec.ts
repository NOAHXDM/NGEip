import { MatDialog } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { Subject } from 'rxjs';

import { User } from '../services/user.service';
import { UserProfileComponent } from '../user-profile/user-profile.component';
import { openUserDetail, openUserProfileEditor } from './open-user-detail';
import { UserDetailComponent } from './user-detail.component';

describe('openUserDetail（首頁與 /Users 共用）', () => {
  const user = { uid: 'u1', name: '陳怡君' } as User;

  const snackBar = jasmine.createSpyObj<MatSnackBar>('MatSnackBar', ['open']);

  function setup() {
    const closed = new Subject<unknown>();
    const open = jasmine.createSpy('open').and.returnValue({ afterClosed: () => closed });
    return { dialog: { open } as unknown as MatDialog, open, closed };
  }

  it('管理員按「編輯資料」後開啟個人資料編輯', async () => {
    const { dialog, open, closed } = setup();
    openUserDetail(dialog, snackBar, user);
    expect(open.calls.mostRecent().args[0]).toBe(UserDetailComponent);
    const editorOpened = new Promise<void>((resolve) => open.and.callFake(() => resolve()));
    closed.next('edit');
    await editorOpened;
    expect(open).toHaveBeenCalledTimes(2);
    expect(open.calls.mostRecent().args[0]).toBe(UserProfileComponent);
    expect(open.calls.mostRecent().args[1]?.data).toEqual({ user });
  });

  it('編輯器下載失敗時只提示一次，並保留目前頁面', async () => {
    const { dialog, open } = setup();
    snackBar.open.calls.reset();
    await openUserProfileEditor(dialog, snackBar, user, async () => {
      throw new TypeError('Failed to fetch dynamically imported module');
    });
    expect(open).not.toHaveBeenCalled();
    expect(snackBar.open).toHaveBeenCalledOnceWith(
      '無法載入個人資料編輯器，請確認網路連線後重新整理頁面，再試一次。',
      '關閉',
    );
  });

  it('一般關閉不開啟編輯', () => {
    const { dialog, open, closed } = setup();
    openUserDetail(dialog, snackBar, user);
    closed.next(undefined);
    expect(open).toHaveBeenCalledTimes(1);
  });

});

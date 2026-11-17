import { MatDialog } from '@angular/material/dialog';
import { Subject } from 'rxjs';

import { User } from '../services/user.service';
import { UserProfileComponent } from '../user-profile/user-profile.component';
import { openUserDetail } from './open-user-detail';
import { UserDetailComponent } from './user-detail.component';

describe('openUserDetail（首頁與 /Users 共用）', () => {
  const user = { uid: 'u1', name: '陳怡君' } as User;

  function setup() {
    const closed = new Subject<unknown>();
    const open = jasmine.createSpy('open').and.returnValue({ afterClosed: () => closed });
    return { dialog: { open } as unknown as MatDialog, open, closed };
  }

  it('管理員按「編輯資料」後開啟個人資料編輯', () => {
    const { dialog, open, closed } = setup();
    openUserDetail(dialog, user);
    expect(open.calls.mostRecent().args[0]).toBe(UserDetailComponent);
    closed.next('edit');
    expect(open).toHaveBeenCalledTimes(2);
    expect(open.calls.mostRecent().args[0]).toBe(UserProfileComponent);
    expect(open.calls.mostRecent().args[1]?.data).toEqual({ user });
  });

  it('一般關閉不開啟編輯', () => {
    const { dialog, open, closed } = setup();
    openUserDetail(dialog, user);
    closed.next(undefined);
    expect(open).toHaveBeenCalledTimes(1);
  });

});

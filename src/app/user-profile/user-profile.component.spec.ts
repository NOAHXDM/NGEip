import { signal } from '@angular/core';

import { NotificationService } from '../services/notification.service';
import { UserProfileComponent } from './user-profile.component';

describe('UserProfileComponent 通知設定', () => {
  let component: UserProfileComponent;
  let notificationService: jasmine.SpyObj<NotificationService>;
  let snackBar: jasmine.SpyObj<{ open: (...args: unknown[]) => void }>;

  beforeEach(() => {
    notificationService = jasmine.createSpyObj<NotificationService>(
      'NotificationService',
      [
        'isMessagingSupported',
        'getPermissionState',
        'isOptedIn',
        'enableNotifications',
        'disableNotifications',
      ]
    );
    notificationService.isMessagingSupported.and.resolveTo(true);
    notificationService.getPermissionState.and.returnValue('granted');
    notificationService.isOptedIn.and.returnValue(true);
    notificationService.enableNotifications.and.resolveTo(true);
    notificationService.disableNotifications.and.resolveTo();
    snackBar = jasmine.createSpyObj('MatSnackBar', ['open']);

    component = Object.create(UserProfileComponent.prototype);
    Object.assign(component as object, {
      notificationSupported: signal(false),
      notificationPermission: signal<NotificationPermission | 'unsupported'>(
        'unsupported'
      ),
      notificationOptIn: signal(false),
      notificationService,
      _snackBar: snackBar,
    });
  });

  it('刷新此瀏覽器的支援度、權限與 opt-in 狀態', async () => {
    await component.refreshNotificationState();

    expect(component.notificationSupported()).toBeTrue();
    expect(component.notificationPermission()).toBe('granted');
    expect(component.notificationOptIn()).toBeTrue();
  });

  it('啟用成功後刷新狀態並顯示結果', async () => {
    const refresh = spyOn(component, 'refreshNotificationState').and.resolveTo();

    await component.enableNotifications();

    expect(notificationService.enableNotifications).toHaveBeenCalled();
    expect(refresh).toHaveBeenCalled();
    expect(snackBar.open).toHaveBeenCalledWith(
      '推播通知已啟用',
      '關閉',
      jasmine.any(Object)
    );
  });

  it('停用後刷新狀態並顯示結果', async () => {
    const refresh = spyOn(component, 'refreshNotificationState').and.resolveTo();

    await component.disableNotifications();

    expect(notificationService.disableNotifications).toHaveBeenCalled();
    expect(refresh).toHaveBeenCalled();
    expect(snackBar.open).toHaveBeenCalledWith(
      '已停用此裝置的推播通知',
      '關閉',
      jasmine.any(Object)
    );
  });
});

describe('UserProfileComponent 遠距工作推薦人選項', () => {
  const exited = { seconds: 1, nanoseconds: 0 } as never;
  const users = [
    { uid: 'me', name: '本人', remoteWorkRecommender: ['b'] },
    { uid: 'target', name: '受編輯者', remoteWorkRecommender: [] },
    { uid: 'a', name: '在職甲' },
    { uid: 'b', name: '已離職乙', exitDate: exited },
  ] as never[];

  function create(props: object): UserProfileComponent {
    return Object.assign(Object.create(UserProfileComponent.prototype), props);
  }

  it('個人資料模式以目前使用者為準，保留其已選的離職推薦人', () => {
    const component = create({ myProfileMode: true, data: null });
    expect(component.buildRecommenderOptions(users).map((o) => `${o.uid}:${o.resigned}`)).toEqual([
      'target:false',
      'a:false',
      'b:true',
    ]);
  });

  it('管理員編輯他人時排除受編輯者本人與未選的離職者', () => {
    const component = create({ myProfileMode: false, data: { user: { uid: 'target' } } });
    expect(component.buildRecommenderOptions(users).map((o) => o.uid)).toEqual(['me', 'a']);
  });
});

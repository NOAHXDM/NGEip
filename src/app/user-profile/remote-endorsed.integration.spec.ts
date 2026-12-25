import { Component, input } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialog, MatDialogRef } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { BehaviorSubject, defer, firstValueFrom, Observable, of, throwError } from 'rxjs';

import { AnnualLeaveService } from '../services/annual-leave.service';
import { NotificationService } from '../services/notification.service';
import { StorageService } from '../services/storage.service';
import { SubsidyLimitService } from '../services/subsidy-limit.service';
import { TimezoneService } from '../services/timezone.service';
import { User, UserService } from '../services/user.service';
import { UserDetailComponent } from '../user-detail/user-detail.component';
import { UserAttributeReportEmbedComponent } from '../evaluation/components/user-attribute-report-embed/user-attribute-report-embed.component';
import { UserProfileComponent } from './user-profile.component';

/** 職場屬性報告分頁與本功能無關，以同 selector 的空元件取代，避免牽動 Firestore。 */
@Component({ selector: 'app-user-attribute-report-embed', standalone: true, template: '' })
class ReportEmbedStub {
  readonly userId = input<string>();
}

/**
 * v14「推薦的同仁」整合測試：以實際個人資料模板渲染，模擬 `UserService.list$`
 * （Firestore 即時清單）推送，驗證反查、點擊、管理員模式與草稿保留。
 */
describe('UserProfileComponent 推薦的同仁（v14 整合）', () => {
  const exited = { seconds: 1, nanoseconds: 0 };
  const users = [
    { uid: 'me', name: '王小明', jobTitle: '工程師', jobRank: 'P3', remoteWorkEligibility: 'WFH2', remoteWorkRecommender: [] },
    { uid: 'a', name: '陳怡君', jobTitle: '設計師', jobRank: 'P2', remoteWorkEligibility: 'WFH4.5', remoteWorkRecommender: ['me'] },
    { uid: 'target', name: '林志豪', jobTitle: '工程師', jobRank: 'P2', remoteWorkEligibility: 'N/A', remoteWorkRecommender: ['me'] },
    { uid: 'c', name: '張雅婷', exitDate: exited, remoteWorkRecommender: ['me', 'target'] },
    { uid: 'd', name: '李建宏', remoteWorkRecommender: [] },
  ] as unknown as User[];

  let dialog: jasmine.SpyObj<MatDialog>;

  async function setup(list$: Observable<User[]>, dialogData: unknown = null) {
    dialog = jasmine.createSpyObj<MatDialog>('MatDialog', ['open']);
    dialog.open.and.returnValue({ afterClosed: () => of(undefined) } as never);
    const providers: unknown[] = [
      provideNoopAnimations(),
      { provide: UserService, useValue: { list$, isAdmin$: of(dialogData !== null), currentUser$: of(users[0]), leaveTransactionHistory: () => of([]) } },
      { provide: MatDialog, useValue: dialog },
      { provide: MatSnackBar, useValue: jasmine.createSpyObj('MatSnackBar', ['open']) },
      { provide: AnnualLeaveService, useValue: {} },
      { provide: TimezoneService, useValue: { convertDateByClientTimezone: (v: unknown) => v } },
      { provide: StorageService, useValue: {} },
      { provide: SubsidyLimitService, useValue: { getUserSubsidyLimitStatus: () => of(null) } },
      {
        provide: NotificationService,
        useValue: {
          isMessagingSupported: () => Promise.resolve(false),
          getPermissionState: () => 'unsupported',
          isOptedIn: () => false,
        },
      },
    ];
    if (dialogData !== null) {
      providers.push({ provide: MAT_DIALOG_DATA, useValue: dialogData });
      providers.push({ provide: MatDialogRef, useValue: { close: () => undefined } });
    }
    await TestBed.configureTestingModule({ imports: [UserProfileComponent], providers: providers as never[] })
      // MatDialogModule 在元件層級提供 MatDialog，需以 overrideProvider 取代
      .overrideProvider(MatDialog, { useValue: dialog })
      .overrideComponent(UserProfileComponent, {
        remove: { imports: [UserAttributeReportEmbedComponent] },
        add: { imports: [ReportEmbedStub] },
      })
      .compileComponents();
    const fixture = TestBed.createComponent(UserProfileComponent);
    render(fixture);
    return fixture;
  }

  // 個人資料頁沿用既有的「userList$ 訂閱時同步表單」設計，同一輪會改到頁首姓名；
  // 這裡關閉 checkNoChanges，只驗證最終畫面。
  function render(fixture: ComponentFixture<UserProfileComponent>) {
    fixture.detectChanges(false);
    fixture.detectChanges(false);
  }

  const q = (fixture: ComponentFixture<UserProfileComponent>, selector: string) =>
    (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>(selector);
  const names = (fixture: ComponentFixture<UserProfileComponent>) =>
    [...(fixture.nativeElement as HTMLElement).querySelectorAll('app-remote-endorsed-list .who strong')].map((n) =>
      n.textContent?.trim(),
    );
  const heading = (fixture: ComponentFixture<UserProfileComponent>) =>
    q(fixture, 'app-remote-endorsed-list h4')?.textContent?.replace(/\s+/g, ' ').trim();

  describe('個人資料（/MyProfile）', () => {
    it('列出把我選為推薦人的同仁：在職依姓名、已離職排最後並標示', async () => {
      const fixture = await setup(new BehaviorSubject(users));

      expect(heading(fixture)).toBe('我推薦的同仁 · 3 人');
      expect(names(fixture)).toEqual(['林志豪', '陳怡君', '張雅婷']);
      const rows = (fixture.nativeElement as HTMLElement).querySelectorAll('app-remote-endorsed-list button.endorsed-row');
      expect(rows.length).toBe(3);
      expect(rows[2].classList).toContain('resigned');
      expect(rows[2].textContent).toContain('已離職');
      expect(rows[1].querySelector('.eligibility-tag')?.textContent?.trim()).toBe('WFH4.5');
      expect(q(fixture, 'app-remote-endorsed-list .readonly')?.textContent).toContain('唯讀');
    });

    it('點擊列開啟該同仁詳情（與同仁清單同一入口）', async () => {
      const fixture = await setup(new BehaviorSubject(users));
      q(fixture, 'app-remote-endorsed-list button.endorsed-row')!.click();

      expect(dialog.open).toHaveBeenCalledTimes(1);
      expect(dialog.open.calls.mostRecent().args[0]).toBe(UserDetailComponent);
      expect(dialog.open.calls.mostRecent().args[1]?.data).toEqual(jasmine.objectContaining({ uid: 'target' }));
    });

    it('同仁頭像延後載入，且 loading 先於 src 設定', async () => {
      const photoUrl = 'data:image/gif;base64,R0lGODlhAQABAAAAACw=';
      const fixture = await setup(new BehaviorSubject(users.map((user) => ({ ...user, photoUrl }))));
      const avatars = [...(fixture.nativeElement as HTMLElement).querySelectorAll<HTMLImageElement>('app-remote-endorsed-list img.avatar')];

      expect(avatars.length).toBe(3);
      for (const avatar of avatars) {
        const attributes = avatar.getAttributeNames();
        expect(avatar.loading).toBe('lazy');
        expect(attributes.indexOf('loading')).toBeLessThan(attributes.indexOf('src'));
      }
    });

    it('唯讀清單不計入已修改欄位', async () => {
      const fixture = await setup(new BehaviorSubject(users));
      expect(fixture.componentInstance.changedProfileFields()).toEqual([]);
      expect(q(fixture, '.dirty-note')?.textContent?.trim()).toBe('尚未修改');
    });

    it('空狀態保留標題（不帶人數）並顯示說明', async () => {
      const lonely = users.map((user) => ({ ...user, remoteWorkRecommender: [] }));
      const fixture = await setup(new BehaviorSubject(lonely as User[]));

      expect(heading(fixture)).toBe('我推薦的同仁');
      expect(q(fixture, '.endorsed-empty')?.textContent).toContain('目前沒有同仁把你選為遠距工作推薦人');
      expect(q(fixture, '.endorsed-empty button')).toBeNull();
    });

    it('載入失敗顯示重新載入，重試成功後顯示名單', async () => {
      let fail = true;
      const fixture = await setup(defer(() => (fail ? throwError(() => new Error('offline')) : of(users))));

      expect(q(fixture, '.endorsed-error')?.textContent).toContain('暫時無法載入推薦名單');
      fail = false;
      q(fixture, '.endorsed-error button')!.click();
      render(fixture);

      expect(q(fixture, '.endorsed-error')).toBeNull();
      expect(names(fixture)).toEqual(['林志豪', '陳怡君', '張雅婷']);

      // 表單與推薦名單共用同一來源：重試後上方表單（UID、姓名、推薦人選項）也一併恢復，可儲存
      const component = fixture.componentInstance;
      expect(component.profileForm.get('uid')?.value).toBe('me');
      expect(component.profileForm.get('name')?.value).toBe('王小明');
      expect(component.profileForm.valid).toBeTrue();
      expect(q(fixture, '.identity-text strong')?.textContent?.trim()).toBe('王小明');
      const options = await firstValueFrom(component.recommenderOptions$);
      expect(options.map((option) => option.uid)).toEqual(['a', 'target', 'd']);
    });
    it('載入失敗 → 先修改姓名 → 重試：建立完整基準並保留草稿，可儲存', async () => {
      let fail = true;
      const fixture = await setup(defer(() => (fail ? throwError(() => new Error('offline')) : of(users))));
      const component = fixture.componentInstance;

      const name = component.profileForm.get('name')!;
      name.setValue('王小明（新）');
      name.markAsDirty();
      render(fixture);
      expect(component.profileForm.get('uid')?.value).withContext('失敗時尚無 UID').toBe('');

      fail = false;
      q(fixture, '.endorsed-error button')!.click();
      render(fixture);

      expect(component.profileForm.get('uid')?.value).toBe('me');
      expect(name.value).withContext('保留草稿').toBe('王小明（新）');
      expect(component.changedProfileFields()).toEqual(['name']);
      expect(q(fixture, '.dirty-note')?.textContent?.trim()).toBe('已修改 1 個欄位');
      expect(component.profileForm.valid).toBeTrue();
      const save = q(fixture, '.form-actions button[type="submit"]') as HTMLButtonElement;
      expect(save.disabled).withContext('儲存變更可用').toBeFalse();

      // 取消變更回到伺服器基準
      component.resetProfile();
      expect(name.value).toBe('王小明');
      expect(component.profileForm.get('uid')?.value).toBe('me');
    });
    it('載入失敗 → 填寫伺服器缺少的欄位 → 重試：基準取初始值，草稿仍計為已修改', async () => {
      // 舊資料沒有 telegramUsername 欄位
      let fail = true;
      const fixture = await setup(defer(() => (fail ? throwError(() => new Error('offline')) : of(users))));
      const component = fixture.componentInstance;
      expect('telegramUsername' in users[0]).toBeFalse();

      const telegram = component.profileForm.get('telegramUsername')!;
      telegram.setValue('wang_ming');
      telegram.markAsDirty();
      render(fixture);

      fail = false;
      q(fixture, '.endorsed-error button')!.click();
      render(fixture);

      expect(component.profileForm.get('uid')?.value).toBe('me');
      expect(telegram.value).withContext('保留草稿').toBe('wang_ming');
      expect(component.changedProfileFields()).toEqual(['telegramUsername']);
      expect(q(fixture, '.dirty-note')?.textContent?.trim()).toBe('已修改 1 個欄位');
      const save = q(fixture, '.form-actions button[type="submit"]') as HTMLButtonElement;
      expect(save.disabled).withContext('儲存變更可用').toBeFalse();

      component.resetProfile();
      expect(telegram.value).withContext('取消變更回到空白').toBe('');
      expect(component.changedProfileFields()).toEqual([]);
    });
  });

  describe('管理員編輯同仁資料', () => {
    it('以受編輯者為主體，第三人稱標題且列不可點擊', async () => {
      const fixture = await setup(new BehaviorSubject(users), { user: users[2] });

      expect(q(fixture, '[mat-dialog-title]')?.textContent?.trim()).toBe('編輯同仁資料');
      expect(heading(fixture)).toBe('林志豪推薦的同仁 · 1 人');
      expect(q(fixture, 'app-remote-endorsed-list .endorsed-desc')?.textContent).toContain('把林志豪選為遠距工作推薦人');
      expect(names(fixture)).toEqual(['張雅婷']);
      expect(q(fixture, 'app-remote-endorsed-list button.endorsed-row')).toBeNull();
      expect(q(fixture, 'app-remote-endorsed-list .endorsed-list')?.classList).toContain('static');
    });

    it('空狀態改用受編輯者姓名', async () => {
      const fixture = await setup(new BehaviorSubject(users), { user: users[4] });
      expect(heading(fixture)).toBe('李建宏推薦的同仁');
      expect(q(fixture, '.endorsed-empty')?.textContent).toContain('目前沒有同仁把李建宏選為遠距工作推薦人');
    });

    it('即時更新：他人新增推薦時名單與人數同步，保留管理員草稿與修改計數', async () => {
      const list$ = new BehaviorSubject(users);
      const fixture = await setup(list$, { user: users[2] });
      const component = fixture.componentInstance;

      // 管理員 A 修改受編輯者 B 的電話，尚未儲存
      const phone = component.profileForm.get('phone')!;
      phone.setValue('0912-000-000');
      phone.markAsDirty();
      render(fixture);
      expect(q(fixture, '.dirty-note')?.textContent?.trim()).toBe('已修改 1 個欄位');

      // 同仁 C（陳怡君）把 B 加為推薦人
      list$.next(users.map((user) => (user.uid === 'a' ? { ...user, remoteWorkRecommender: ['me', 'target'] } : user)));
      render(fixture);

      expect(heading(fixture)).toBe('林志豪推薦的同仁 · 2 人');
      expect(names(fixture)).toEqual(['陳怡君', '張雅婷']);
      expect(phone.value).toBe('0912-000-000');
      expect(component.changedProfileFields()).toEqual(['phone']);
      expect(q(fixture, '.dirty-note')?.textContent?.trim()).toBe('已修改 1 個欄位');
    });
  });
});

import { TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { Timestamp } from 'firebase/firestore';
import { BehaviorSubject, of } from 'rxjs';

import { User, UserService } from '../services/user.service';
import { AddUserDialogComponent } from './add-user-dialog.component';
import { NO_RECOMMENDER } from '../utils/remote-work-recommendation';
import { recommenderMenuGroups, UserListComponent, userSortValue } from './user-list.component';

describe('UserListComponent 遠距工作推薦關係（v14 整合）', () => {
  const exited = Timestamp.fromDate(new Date('2026-06-30'));
  const baseUsers = [
    { uid: 'me', name: '王小明', remoteWorkEligibility: 'WFH2', remoteWorkRecommender: ['b'] },
    { uid: 'a', name: '陳怡君', remoteWorkEligibility: 'WFH4.5', remoteWorkRecommender: ['me', 'c'] },
    { uid: 'b', name: '林志豪', remoteWorkEligibility: 'N/A', remoteWorkRecommender: [] },
    { uid: 'c', name: '張雅婷', remoteWorkEligibility: 'N/A', exitDate: exited, remoteWorkRecommender: ['me'] },
    { uid: 'legacy', name: '舊資料' },
  ] as unknown as User[];

  let list$: BehaviorSubject<User[]>;
  let dialog: jasmine.SpyObj<MatDialog>;

  async function setup(users = baseUsers, isAdmin = false) {
    list$ = new BehaviorSubject<User[]>(users);
    dialog = jasmine.createSpyObj<MatDialog>('MatDialog', ['open']);
    dialog.open.and.returnValue({ afterClosed: () => of(undefined) } as never);
    await TestBed.configureTestingModule({
      imports: [UserListComponent],
      providers: [
        provideNoopAnimations(),
        { provide: UserService, useValue: { list$, isAdmin$: of(isAdmin) } },
        { provide: MatDialog, useValue: dialog },
      ],
    })
      // MatDialogModule 在元件層級提供 MatDialog，需以 overrideProvider 取代
      .overrideProvider(MatDialog, { useValue: dialog })
      .compileComponents();
    const fixture = TestBed.createComponent(UserListComponent);
    fixture.detectChanges();
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const rowNames = () =>
      [...el.querySelectorAll('mat-row.user-row .name-block strong')].map((node) => node.textContent?.trim());
    const rowOf = (name: string) =>
      [...el.querySelectorAll<HTMLElement>('mat-row.user-row')].find(
        (row) => row.querySelector('.name-block strong')?.textContent?.trim() === name,
      )!;
    const count = () => el.querySelector('.result-count')?.textContent?.trim();
    return { fixture, component: fixture.componentInstance, el, rowNames, rowOf, count };
  }

  function openMenu(el: HTMLElement, fixture: { detectChanges(): void }) {
    el.querySelector<HTMLButtonElement>('.filter-trigger.desktop-only')!.click();
    fixture.detectChanges();
    return () => [...document.querySelectorAll<HTMLButtonElement>('.recommender-filter-menu [role="menuitemcheckbox"]')];
  }

  afterEach(() => document.querySelectorAll('.cdk-overlay-container').forEach((node) => (node.innerHTML = '')));

  it('遠距工作欄：資格標籤、完整推薦人並標示（我）（已離職）、未設定推薦人', async () => {
    const { rowOf } = await setup();
    const cell = (name: string) => rowOf(name).querySelector('.mat-column-remoteWork')!;

    expect(cell('陳怡君').querySelector('.eligibility-tag')?.textContent?.trim()).toBe('WFH4.5');
    expect(cell('陳怡君').textContent).toContain('王小明（我）');
    expect(cell('陳怡君').querySelector('.self')?.textContent?.trim()).toBe('王小明（我）');
    expect(cell('陳怡君').querySelector('.remote-recommenders .muted')?.textContent?.trim()).toBe('張雅婷（已離職）');
    expect(cell('陳怡君').textContent).toContain('、');
    expect(cell('林志豪').querySelector('.eligibility-tag')).toBeNull();
    expect(cell('林志豪').textContent).toContain('N/A');
    expect(cell('林志豪').textContent).toContain('未設定推薦人');
    expect(cell('舊資料').textContent).toContain('未設定推薦人');
  });

  it('列表頭像延後載入，且 loading 先於 src 設定', async () => {
    const photoUrl = 'data:image/gif;base64,R0lGODlhAQABAAAAACw=';
    const { rowOf } = await setup([{ ...baseUsers[0], photoUrl }]);
    const avatar = rowOf('王小明').querySelector<HTMLImageElement>('img.avatar')!;
    const attributes = avatar.getAttributeNames();

    expect(avatar.loading).toBe('lazy');
    expect(avatar.src).toBe(photoUrl);
    expect(attributes.indexOf('loading')).toBeLessThan(attributes.indexOf('src'));
  });

  it('手機摘要第三行重用同一份遠距資訊', async () => {
    const { rowOf } = await setup();
    expect(rowOf('陳怡君').querySelector('.mobile-remote')?.textContent).toContain('王小明（我）');
  });

  it('桌面選單：勾選「我」即更新清單且選單不關閉，觸發器顯示「我」與人數', async () => {
    const { fixture, el, rowNames, count, component } = await setup();
    const items = openMenu(el, fixture);
    expect(items().map((item) => item.textContent?.replace(/check|\s/g, ''))).toEqual([
      '所有推薦人',
      '我（王小明）',
      '林志豪',
      '張雅婷已離職',
      '未設定推薦人',
    ]);

    items()[1].click();
    fixture.detectChanges();

    expect(items().length).withContext('選單維持開啟').toBe(5);
    expect(items()[1].getAttribute('aria-checked')).toBe('true');
    expect(items()[0].getAttribute('aria-checked')).toBe('false');
    // 預設依姓名（字碼）升冪
    expect(rowNames()).toEqual(['張雅婷', '陳怡君']);
    expect(count()).toBe('2 人');
    expect(el.querySelector('.filter-trigger.desktop-only .filter-value')?.textContent?.trim()).toBe('我');
    expect(el.querySelector('.filter-trigger.desktop-only')?.classList).toContain('is-applied');
    expect(component.selectedRecommenders.has('me')).toBeTrue();
  });

  it('多選為 OR，可與「未設定推薦人」並選；「所有推薦人」清空', async () => {
    const { fixture, el, rowNames, count } = await setup();
    const items = openMenu(el, fixture);
    items()[2].click(); // 林志豪
    items()[4].click(); // 未設定推薦人
    fixture.detectChanges();

    expect(rowNames()).toEqual(['林志豪', '王小明', '舊資料']);
    // 「未設定推薦人」不計入人數：桌面按鈕與手機 chip 皆顯示「林志豪、未設定」
    expect(el.querySelector('.filter-trigger.desktop-only .filter-value')?.textContent?.trim()).toBe('林志豪、未設定');
    expect(el.querySelector('.filter-chip')?.textContent).toContain('推薦人：林志豪、未設定');

    items()[0].click();
    fixture.detectChanges();
    expect(rowNames().length).toBe(5);
    expect(count()).toBe('5 人');
  });

  it('清除推薦人篩選：恢復全部並把焦點還給觸發器', async () => {
    const { fixture, el, component, rowNames } = await setup();
    component.toggleRecommender('me');
    fixture.detectChanges();

    const clear = el.querySelector<HTMLButtonElement>('.clear-filter')!;
    expect(clear.textContent?.trim()).toBe('清除推薦人篩選');
    clear.click();
    fixture.detectChanges();

    expect(rowNames().length).toBe(5);
    expect(el.querySelector('.clear-filter')).toBeNull();
    // 焦點回到目前可見的觸發器（桌面或手機，依測試瀏覽器寬度）
    expect(document.activeElement?.classList).toContain('filter-trigger');
    expect((document.activeElement as HTMLElement).offsetParent).not.toBeNull();
  });

  it('無符合資料顯示空狀態與清除按鈕', async () => {
    const users = baseUsers.map((user) => ({ ...user, remoteWorkRecommender: user.uid === 'me' ? [] : ['b'] }));
    const { fixture, el, component } = await setup(users as User[]);
    component.toggleRecommender('me');
    fixture.detectChanges();

    const empty = el.querySelector('.filter-empty')!;
    expect(empty.textContent).toContain('沒有符合推薦人條件的同仁');
    empty.querySelector<HTMLButtonElement>('button')!.click();
    fixture.detectChanges();
    expect(el.querySelector('.filter-empty')).toBeNull();
  });

  it('手機 chip 顯示目前條件，點擊即清除', async () => {
    const { fixture, el, component } = await setup();
    expect(el.querySelector('.filter-chip')).toBeNull();
    component.toggleRecommender('b');
    fixture.detectChanges();

    const chip = el.querySelector<HTMLButtonElement>('.filter-chip')!;
    expect(chip.textContent).toContain('推薦人：林志豪');
    chip.click();
    fixture.detectChanges();
    expect(component.hasRecommenderFilter).toBeFalse();
  });

  it('手機觸發器以共用底部面板開啟', async () => {
    const { el } = await setup();
    el.querySelector<HTMLButtonElement>('.filter-trigger.mobile-only')!.click();
    expect(dialog.open).toHaveBeenCalledWith(
      jasmine.anything(),
      jasmine.objectContaining({ panelClass: 'app-bottom-sheet-panel' }),
    );
  });

  it('即時更新：推薦人從名單消失時移除該條件', async () => {
    const { fixture, component, rowNames } = await setup();
    component.toggleRecommender('c');
    fixture.detectChanges();
    expect(rowNames()).toEqual(['陳怡君']);

    list$.next(baseUsers.map((user) => (user.uid === 'a' ? { ...user, remoteWorkRecommender: ['me'] } : user)));
    fixture.detectChanges();

    expect(component.hasRecommenderFilter).toBeFalse();
    expect(rowNames().length).toBe(5);
  });

  describe('隱藏已離職', () => {
    const toggleOf = (el: HTMLElement) => el.querySelector<HTMLButtonElement>('.hide-resigned-toggle')!;
    const emptyOf = (el: HTMLElement) => el.querySelector<HTMLElement>('.filter-empty');
    const iconOf = (el: HTMLElement) => toggleOf(el).querySelector('mat-icon')!.textContent?.trim();

    it('預設關閉並顯示全部，桌機與手機共用同一顆按鈕', async () => {
      const { el, rowNames, count } = await setup();
      expect(el.querySelectorAll('.hide-resigned-toggle').length).toBe(1);
      expect(toggleOf(el).offsetParent).not.toBeNull();
      expect(toggleOf(el).textContent).toContain('隱藏已離職');
      expect(toggleOf(el).getAttribute('aria-pressed')).toBe('false');
      expect(toggleOf(el).classList).not.toContain('is-applied');
      expect(rowNames()).toContain('張雅婷');
      expect(count()).toBe('5 人');
    });

    it('單獨開啟即生效並更新人數與狀態，再按一次恢復且寬度不變', async () => {
      const { fixture, el, rowNames, count } = await setup();
      const width = toggleOf(el).offsetWidth;
      const idleIcon = iconOf(el);

      toggleOf(el).click();
      fixture.detectChanges();
      expect(rowNames()).toEqual(['林志豪', '王小明', '舊資料', '陳怡君']);
      expect(count()).toBe('4 人');
      expect(toggleOf(el).getAttribute('aria-pressed')).toBe('true');
      expect(toggleOf(el).classList).toContain('is-applied');
      expect(toggleOf(el).textContent).toContain('隱藏已離職');
      expect(iconOf(el)).toBe('check');
      expect(idleIcon).not.toBe('check');
      expect(toggleOf(el).offsetWidth).toBe(width);
      expect(el.querySelector('.filter-chip')).toBeNull();

      toggleOf(el).click();
      fixture.detectChanges();
      expect(rowNames().length).toBe(5);
      expect(count()).toBe('5 人');
      expect(toggleOf(el).getAttribute('aria-pressed')).toBe('false');
    });

    it('與推薦人篩選為 AND；清除推薦人篩選後仍隱藏已離職', async () => {
      const { fixture, el, component, rowNames, count } = await setup();
      component.toggleRecommender('me');
      toggleOf(el).click();
      fixture.detectChanges();
      expect(rowNames()).toEqual(['陳怡君']);
      expect(count()).toBe('1 人');

      el.querySelector<HTMLButtonElement>('.clear-filter')!.click();
      fixture.detectChanges();
      expect(component.hideResigned).toBeTrue();
      expect(rowNames()).toEqual(['林志豪', '王小明', '舊資料', '陳怡君']);
    });

    it('推薦人選單仍列出已離職推薦人，且可用來篩選在職同仁', async () => {
      const { fixture, el, rowNames } = await setup();
      toggleOf(el).click();
      fixture.detectChanges();
      const resigned = openMenu(el, fixture)().find((item) => item.textContent?.includes('張雅婷'))!;
      expect(resigned.textContent).toContain('已離職');

      resigned.click();
      fixture.detectChanges();
      expect(rowNames()).toEqual(['陳怡君']);
    });

    it('即時更新：同仁設定離職日後從清單移除', async () => {
      const { fixture, el, rowNames, count } = await setup();
      toggleOf(el).click();
      list$.next(baseUsers.map((user) => (user.uid === 'b' ? { ...user, exitDate: exited } : user)));
      fixture.detectChanges();
      expect(rowNames()).toEqual(['王小明', '舊資料', '陳怡君']);
      expect(count()).toBe('3 人');
    });

    it('全員離職時的空狀態可恢復顯示，焦點回到切換按鈕', async () => {
      const { fixture, el, rowNames, count } = await setup(baseUsers.map((user) => ({ ...user, exitDate: exited })));
      toggleOf(el).click();
      fixture.detectChanges();
      expect(count()).toBe('0 人');
      expect(emptyOf(el)?.textContent).toContain('沒有在職同仁');
      const action = emptyOf(el)!.querySelector('button')!;
      expect(action.textContent?.trim()).toBe('顯示已離職同仁');

      action.click();
      fixture.detectChanges();
      expect(rowNames().length).toBe(5);
      expect(emptyOf(el)).toBeNull();
      expect(document.activeElement).toBe(toggleOf(el));
    });

    it('兩個條件並用無結果時，一次清除所有篩選', async () => {
      const users = baseUsers.map((user) => ({ ...user, remoteWorkRecommender: user.uid === 'c' ? ['me'] : [] }));
      const { fixture, el, component, rowNames } = await setup(users);
      component.toggleRecommender('me');
      toggleOf(el).click();
      fixture.detectChanges();
      expect(emptyOf(el)?.textContent).toContain('沒有符合推薦人條件的在職同仁');
      const action = emptyOf(el)!.querySelector('button')!;
      expect(action.textContent?.trim()).toBe('清除所有篩選');

      action.click();
      fixture.detectChanges();
      expect(component.hideResigned).toBeFalse();
      expect(component.hasRecommenderFilter).toBeFalse();
      expect(rowNames().length).toBe(5);
    });

    it('沒有任何同仁資料時維持原空狀態', async () => {
      const { fixture, el } = await setup([]);
      toggleOf(el).click();
      fixture.detectChanges();
      expect(emptyOf(el)).toBeNull();
      expect(el.querySelector('.app-empty')?.textContent).toContain('目前沒有同仁資料');
    });
  });

  it('依遠距資格排序：WFH4.5 → WFH2 → N/A，同資格依姓名', async () => {
    const { fixture, component, rowNames } = await setup();
    component.changeSort('remoteWork', 'asc');
    fixture.detectChanges();
    // N/A 三人依姓名（字碼）：張、林、舊
    expect(rowNames()).toEqual(['陳怡君', '王小明', '張雅婷', '林志豪', '舊資料']);
    expect(component.sortLabel).toBe('遠距資格');
  });

  it('名單更新後沿用既有列並顯示新姓名', async () => {
    const { fixture, rowOf, rowNames } = await setup();
    const row = rowOf('陳怡君');
    list$.next(baseUsers.map((user) => ({ ...user, name: user.uid === 'a' ? '陳怡安' : user.name })));
    fixture.detectChanges();

    expect(rowOf('陳怡安')).toBe(row);
    expect(rowNames().length).toBe(baseUsers.length);
  });

  it('只有管理員看得到「新增同仁」，點擊後開啟對話框', async () => {
    const { el } = await setup();
    expect(el.querySelector('.add-user')).toBeNull();
    TestBed.resetTestingModule();

    const admin = await setup(baseUsers, true);
    admin.el.querySelector<HTMLButtonElement>('.add-user')!.click();
    expect(dialog.open).toHaveBeenCalledOnceWith(AddUserDialogComponent, jasmine.anything());
  });

  it('整列點擊仍開啟詳情', async () => {
    const { rowOf } = await setup();
    rowOf('林志豪').click();
    expect(dialog.open).toHaveBeenCalled();
    expect(dialog.open.calls.mostRecent().args[1]?.data).toEqual(jasmine.objectContaining({ uid: 'b' }));
  });
});

describe('recommenderMenuGroups', () => {
  it('依序為我、在職、已離職、未設定推薦人', () => {
    const groups = recommenderMenuGroups({
      self: { uid: 'me', name: '王小明', resigned: false },
      active: [{ uid: 'b', name: '林志豪', resigned: false }],
      resigned: [{ uid: 'c', name: '張雅婷', resigned: true }],
    });
    expect(groups.map((group) => group.map((item) => item.label))).toEqual([
      ['我（王小明）'],
      ['林志豪'],
      ['張雅婷'],
      ['未設定推薦人'],
    ]);
    expect(groups[3][0].uid).toBe(NO_RECOMMENDER);
  });
});

describe('userSortValue 遠距資格', () => {
  it('回傳資格序號＋姓名的組合鍵', () => {
    expect(userSortValue({ name: '甲', remoteWorkEligibility: 'WFH4.5' } as User, 'remoteWork')).toBe('0|甲');
    expect(userSortValue({ name: '乙' } as User, 'remoteWork')).toBe('2|乙');
  });
});

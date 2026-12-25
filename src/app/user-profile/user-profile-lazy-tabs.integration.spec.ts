import { Component, input } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialog, MatDialogRef } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { BehaviorSubject, NEVER, Observable, of, throwError } from 'rxjs';

import { UserAttributeReportEmbedComponent } from '../evaluation/components/user-attribute-report-embed/user-attribute-report-embed.component';
import { AnnualLeaveService } from '../services/annual-leave.service';
import { NotificationService } from '../services/notification.service';
import { StorageService } from '../services/storage.service';
import { SubsidyLimitService, UserSubsidyLimitStatus } from '../services/subsidy-limit.service';
import { TimezoneService } from '../services/timezone.service';
import { User, UserService } from '../services/user.service';
import { UserProfileComponent } from './user-profile.component';

let reportCreations = 0;

@Component({ selector: 'app-user-attribute-report-embed', standalone: true, template: '職場屬性報告內容' })
class ReportEmbedStub {
  readonly userId = input<string>();

  constructor() {
    reportCreations++;
  }
}

describe('UserProfileComponent 唯讀分頁延後載入', () => {
  const startDate = { seconds: 1, nanoseconds: 0 };
  const users = [
    { uid: 'me', name: '王小明', phone: '0911', startDate, remainingLeaveHours: 8, remoteWorkRecommender: [] },
    { uid: 'target', name: '林志豪', phone: '0922', startDate, remainingLeaveHours: 16, remoteWorkRecommender: [] },
    { uid: 'other', name: '陳怡君', phone: '0933', remoteWorkRecommender: [] },
  ] as unknown as User[];
  const subsidyStatus = {
    period: { periodStart: new Date(2026, 0, 1), periodEnd: new Date(2027, 0, 1) },
    probationPassed: true,
    oneYearCompleted: true,
    yearsOfService: 2,
    subsidies: [],
  } as unknown as UserSubsidyLimitStatus;

  let list$: BehaviorSubject<User[]>;
  let userService: { leaveTransactionHistory: jasmine.Spy; updateUser: jasmine.Spy };
  let subsidyLimitService: { getUserSubsidyLimitStatus: jasmine.Spy };

  beforeEach(() => {
    reportCreations = 0;
    list$ = new BehaviorSubject(users);
    userService = {
      leaveTransactionHistory: jasmine.createSpy('leaveTransactionHistory').and.returnValue(of([])),
      updateUser: jasmine.createSpy('updateUser').and.returnValue(of(undefined)),
    };
    subsidyLimitService = {
      getUserSubsidyLimitStatus: jasmine.createSpy('getUserSubsidyLimitStatus').and.returnValue(of(subsidyStatus)),
    };
  });

  async function setup(editedUser?: User, usersSource$: Observable<User[]> = list$) {
    const dialogProviders = editedUser
      ? [
          { provide: MAT_DIALOG_DATA, useValue: { user: editedUser } },
          { provide: MatDialogRef, useValue: { close: () => undefined } },
        ]
      : [];
    await TestBed.configureTestingModule({
      imports: [UserProfileComponent],
      providers: [
        provideNoopAnimations(),
        { provide: UserService, useValue: { ...userService, list$: usersSource$, isAdmin$: of(!!editedUser) } },
        { provide: AnnualLeaveService, useValue: {} },
        {
          provide: TimezoneService,
          useValue: { convertDateByClientTimezone: () => new Date(2024, 0, 1), convertTimestampByClientTimezone: (v: unknown) => v },
        },
        { provide: StorageService, useValue: {} },
        { provide: SubsidyLimitService, useValue: subsidyLimitService },
        {
          provide: NotificationService,
          useValue: {
            isMessagingSupported: () => Promise.resolve(false),
            getPermissionState: () => 'unsupported',
            isOptedIn: () => false,
          },
        },
        ...dialogProviders,
      ],
    })
      .overrideProvider(MatDialog, { useValue: jasmine.createSpyObj('MatDialog', ['open']) })
      .overrideProvider(MatSnackBar, { useValue: jasmine.createSpyObj('MatSnackBar', ['open']) })
      .overrideComponent(UserProfileComponent, {
        remove: { imports: [UserAttributeReportEmbedComponent] },
        add: { imports: [ReportEmbedStub] },
      })
      .compileComponents();
    const fixture = TestBed.createComponent(UserProfileComponent);
    await render(fixture);
    return fixture;
  }

  async function render(fixture: ComponentFixture<UserProfileComponent>) {
    fixture.detectChanges(false);
    await fixture.whenStable();
    fixture.detectChanges(false);
  }

  async function openTab(fixture: ComponentFixture<UserProfileComponent>, label: string) {
    const tabs = [...(fixture.nativeElement as HTMLElement).querySelectorAll<HTMLElement>('[role="tab"]')];
    tabs.find((tab) => tab.textContent?.includes(label))!.click();
    await render(fixture);
  }

  const activeTabText = (fixture: ComponentFixture<UserProfileComponent>) =>
    (fixture.nativeElement as HTMLElement).querySelector('.mat-mdc-tab-body-active')?.textContent ?? '';

  const queryCounts = () => ({
    leave: userService.leaveTransactionHistory.calls.count(),
    subsidy: subsidyLimitService.getUserSubsidyLimitStatus.calls.count(),
    report: reportCreations,
  });

  function editPhone(fixture: ComponentFixture<UserProfileComponent>, value: string) {
    const phone = fixture.componentInstance.profileForm.get('phone')!;
    phone.setValue(value);
    phone.markAsDirty();
    return phone;
  }

  it('未點開唯讀分頁時不查詢，表單仍完成同步', async () => {
    const fixture = await setup(users[1]);

    expect(queryCounts()).toEqual({ leave: 0, subsidy: 0, report: 0 });
    expect(fixture.componentInstance.profileForm.get('uid')?.value).toBe('target');
    expect(fixture.componentInstance.advancedForm.get('uid')?.value).toBe('target');
    expect(fixture.componentInstance.remainingLeaveHours()).toBe(16);
  });

  it('點開分頁才各自查詢，切回不重查', async () => {
    const fixture = await setup(users[1]);

    await openTab(fixture, '特休');
    expect(activeTabText(fixture)).toContain('尚無特休異動紀錄');
    expect(activeTabText(fixture)).withContext('特休分頁的週年期間取自補助額度').toContain('2026/01/01');
    expect(queryCounts()).toEqual({ leave: 1, subsidy: 1, report: 0 });

    await openTab(fixture, '補助額度');
    expect(activeTabText(fixture)).toContain('試用期已通過');
    expect(queryCounts()).toEqual({ leave: 1, subsidy: 2, report: 0 });

    await openTab(fixture, '職場屬性報告');
    expect(activeTabText(fixture)).toContain('職場屬性報告內容');
    expect(queryCounts()).toEqual({ leave: 1, subsidy: 2, report: 1 });

    for (const label of ['基本資料', '特休', '補助額度', '職場屬性報告']) {
      await openTab(fixture, label);
    }
    expect(queryCounts()).toEqual({ leave: 1, subsidy: 2, report: 1 });
    expect(userService.leaveTransactionHistory).toHaveBeenCalledOnceWith('target');
  });

  it('直接點開補助額度只查一次補助，不查特休歷程', async () => {
    const fixture = await setup();

    await openTab(fixture, '補助額度');
    expect(queryCounts()).toEqual({ leave: 0, subsidy: 1, report: 0 });
  });

  it('切換分頁保留表單草稿與未存變更', async () => {
    const fixture = await setup(users[1]);
    const phone = editPhone(fixture, '0999');

    for (const label of ['特休', '補助額度', '職場屬性報告', '進階資料', '基本資料']) {
      await openTab(fixture, label);
    }

    expect(phone.value).toBe('0999');
    expect(fixture.componentInstance.changedProfileFields()).toEqual(['phone']);
    expect(activeTabText(fixture)).toContain('已修改 1 個欄位');
    const birthday = (fixture.nativeElement as HTMLElement).querySelector<HTMLInputElement>('[formControlName="birthday"]');
    expect(birthday?.isConnected).toBeTrue();
  });

  it('剛存檔而同仁清單尚未更新時，點開分頁不以舊資料覆蓋表單', async () => {
    const fixture = await setup();
    const phone = editPhone(fixture, '0999');
    fixture.componentInstance.normalFieldsUpdate();
    await render(fixture);
    expect(fixture.componentInstance.profileForm.dirty).toBeFalse();

    await openTab(fixture, '特休');
    await openTab(fixture, '補助額度');

    expect(phone.value).toBe('0999');
    expect(fixture.componentInstance.changedProfileFields()).toEqual([]);
  });

  it('其他同仁資料變動不重建特休歷程查詢', async () => {
    const fixture = await setup();
    await openTab(fixture, '特休');

    list$.next(users.map((user) => (user.uid === 'other' ? { ...user, phone: '0900' } : user)));
    await render(fixture);

    expect(queryCounts().leave).toBe(1);
  });

  it('補助額度查詢中顯示載入中，不誤報未設定到職日期', async () => {
    subsidyLimitService.getUserSubsidyLimitStatus.and.returnValue(NEVER);
    const fixture = await setup();

    await openTab(fixture, '補助額度');
    expect(activeTabText(fixture)).toContain('補助額度載入中');
    expect(activeTabText(fixture)).not.toContain('尚未設定到職日期');
  });

  it('未設定到職日期時顯示提示且不查詢補助', async () => {
    const fixture = await setup(users[2]);

    await openTab(fixture, '補助額度');
    expect(activeTabText(fixture)).toContain('尚未設定到職日期');
    expect(queryCounts().subsidy).toBe(0);
  });

  it('同仁清單載入失敗後重新載入，已點開的特休分頁會恢復', async () => {
    let offline = true;
    const recoverable$ = new Observable<User[]>((subscriber) =>
      (offline ? throwError(() => new Error('offline')) : of(users)).subscribe(subscriber),
    );
    const fixture = await setup(undefined, recoverable$);
    await openTab(fixture, '特休');
    expect(queryCounts().leave).toBe(0);

    offline = false;
    fixture.componentInstance.reloadUsers();
    await render(fixture);

    expect(queryCounts().leave).toBe(1);
    expect(activeTabText(fixture)).toContain('尚無特休異動紀錄');
  });
});

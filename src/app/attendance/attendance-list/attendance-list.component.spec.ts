import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { of } from 'rxjs';

import { AttendanceListComponent } from './attendance-list.component';
import { AttendanceService } from '../../services/attendance.service';
import { ClientPreferencesService } from '../../services/client-preferences.service';
import { SystemConfigService } from '../../services/system-config.service';
import { TimezoneService } from '../../services/timezone.service';
import { UserService } from '../../services/user.service';

const ts = (date: Date) => ({ toDate: () => date, toMillis: () => date.getTime() });

function log(overrides: Record<string, unknown>) {
  return {
    id: 'a1',
    userId: 'u1',
    type: 4,
    status: 'pending',
    hours: 8,
    reason: '家庭事務',
    startDateTime: ts(new Date(2026, 10, 15, 9)),
    endDateTime: ts(new Date(2026, 10, 15, 18)),
    ...overrides,
  };
}

describe('AttendanceListComponent v11 列操作', () => {
  let fixture: ComponentFixture<AttendanceListComponent>;

  async function render(rows: any[], role = 'admin') {
    await TestBed.configureTestingModule({
      imports: [AttendanceListComponent],
      providers: [
        provideNoopAnimations(),
        {
          provide: AttendanceService,
          useValue: {
            getCurrentDay: of(rows),
            getCurrentWeek: of(rows),
            typeList: [
              { value: 3, text: '加班' },
              { value: 4, text: '特休' },
            ],
          },
        },
        {
          provide: ClientPreferencesService,
          useValue: { getPreference: () => null, setPreference: () => {} },
        },
        {
          provide: SystemConfigService,
          useValue: { license$: of({ timeFilterRange: false }) },
        },
        {
          provide: TimezoneService,
          useValue: { convertDateByClientTimezone: (t: any) => t.toDate() },
        },
        {
          provide: UserService,
          useValue: {
            list$: of([{ uid: 'u1', name: '陳怡君', role: 'user' }]),
            getUsersWithinExitWindow: () =>
              of([
                { uid: 'u1', name: '陳怡君' },
                { uid: 'u2', name: '林子安' },
              ]),
            currentUser$: of({ uid: 'u1', name: '陳怡君', role }),
          },
        },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(AttendanceListComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  function openMenu(): HTMLElement {
    const trigger = fixture.nativeElement.querySelector(
      '.row-menu',
    ) as HTMLButtonElement;
    trigger.click();
    fixture.detectChanges();
    return document.querySelector('.app-row-menu') as HTMLElement;
  }

  function itemLabels(menu: HTMLElement): string[] {
    return Array.from(menu.querySelectorAll('[mat-menu-item]')).map((el) =>
      (el.textContent ?? '').replace(/\s+/g, '').replace(/^[a-z_]+/, ''),
    );
  }

  afterEach(() => {
    document.querySelectorAll('.cdk-overlay-container').forEach((el) => {
      el.innerHTML = '';
    });
  });

  it('狀態 chip 同時呈現圖示與文字', async () => {
    await render([log({})]);
    const chip = fixture.nativeElement.querySelector('.app-status');
    expect(chip.querySelector('mat-icon').textContent.trim()).toBe('schedule');
    expect(chip.textContent).toContain('待審核');
  });

  it('表頭與資料列同樣左右內縮 16px，欄位對齊（v10 home 稿）', async () => {
    await render([log({})]);
    const host = fixture.nativeElement as HTMLElement;
    const header = getComputedStyle(host.querySelector('.request-header')!);
    const row = getComputedStyle(host.querySelector('.request-row')!);
    expect(header.paddingLeft).toBe('16px');
    expect(header.paddingRight).toBe('16px');
    expect(row.paddingLeft).toBe(header.paddingLeft);
    expect(row.paddingRight).toBe(header.paddingRight);
  });

  it('觸發鈕以對象命名「更多操作」', async () => {
    await render([log({})]);
    const trigger = fixture.nativeElement.querySelector('.row-menu');
    expect(trigger.getAttribute('aria-label')).toBe('陳怡君 特休申請的更多操作');
  });

  it('待審申請依「檢視 → 修改 → 分隔線 → 決策」排列，確認項加「…」', async () => {
    await render([log({})]);
    const menu = openMenu();
    expect(menu.querySelector('.menu-context')?.textContent).toContain(
      '陳怡君 · 特休',
    );
    expect(menu.querySelector('.menu-context')?.textContent).toContain('8 小時');
    expect(itemLabels(menu)).toEqual([
      '查看詳情',
      '查看歷史',
      '編輯',
      '核准…',
      '拒絕…',
    ]);
    const children = Array.from(
      menu.querySelectorAll('[mat-menu-item], mat-divider'),
    );
    const dividerIndex = children.findIndex(
      (el) => el.tagName.toLowerCase() === 'mat-divider',
    );
    const editIndex = children.findIndex((el) =>
      el.textContent?.includes('編輯'),
    );
    const approveIndex = children.findIndex((el) =>
      el.textContent?.includes('核准…'),
    );
    expect(dividerIndex).toBeGreaterThan(editIndex);
    expect(dividerIndex).toBeLessThan(approveIndex);
    const reject = Array.from(menu.querySelectorAll('[mat-menu-item]')).find(
      (el) => el.textContent?.includes('拒絕…'),
    );
    expect(reject?.classList).toContain('danger-item');
  });

  it('已結案申請只提供檢視與「轉回待審核…」', async () => {
    await render([log({ status: 'approved' })]);
    expect(itemLabels(openMenu())).toEqual([
      '查看詳情',
      '查看歷史',
      '轉回待審核…',
    ]);
  });
});

describe('AttendanceListComponent v10 篩選列與回饋', () => {
  let fixture: ComponentFixture<AttendanceListComponent>;
  let component: AttendanceListComponent;
  let setPreference: jasmine.Spy;

  beforeEach(async () => {
    setPreference = jasmine.createSpy('setPreference');
    await TestBed.configureTestingModule({
      imports: [AttendanceListComponent],
      providers: [
        provideNoopAnimations(),
        {
          provide: AttendanceService,
          useValue: {
            getCurrentDay: of([log({})]),
            getCurrentWeek: of([log({})]),
            typeList: [{ value: 4, text: '特休' }],
          },
        },
        {
          provide: ClientPreferencesService,
          useValue: { getPreference: () => null, setPreference },
        },
        { provide: SystemConfigService, useValue: { license$: of({ timeFilterRange: true }) } },
        { provide: TimezoneService, useValue: { convertDateByClientTimezone: (t: any) => t.toDate() } },
        {
          provide: UserService,
          useValue: {
            list$: of([{ uid: 'u1', name: '陳怡君' }]),
            currentUser$: of({ uid: 'u1', role: 'admin' }),
            getUsersWithinExitWindow: () => of([{ uid: 'u1', name: '陳怡君' }]),
          },
        },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(AttendanceListComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  });

  it('申請人選單以草稿運作，關閉時才套用並記住條件', () => {
    component.startRequesterDraft();
    component.toggleRequesterDraft('陳怡君');
    expect(component.filterRequesterSet.size).toBe(0);
    component.applyRequesterDraft();
    expect([...component.filterRequesterSet]).toEqual(['陳怡君']);
    expect(component.requesterButtonLabel).toBe('陳怡君');
    expect(setPreference).toHaveBeenCalledWith('filterRequesters', JSON.stringify(['陳怡君']));
    setPreference.calls.reset();
    component.startRequesterDraft();
    component.applyRequesterDraft();
    expect(setPreference).not.toHaveBeenCalled();
    component.startRequesterDraft();
    component.clearRequesterDraft();
    component.applyRequesterDraft();
    expect(component.requesterButtonLabel).toBe('全部');
  });

  it('摘要列顯示期間名稱；自訂範圍顯示實際起訖', () => {
    component.logsSearchOption = '2';
    expect(component.summaryPeriod).toBe('本月');
    component.logsSearchOption = '4';
    component.dateRangeForm.setValue({ start: new Date(2026, 9, 3), end: new Date(2026, 9, 5) });
    expect(component.summaryPeriod).toBe('10/03–10/05');
    expect(component.periodLabel).toBe('自訂日期範圍');
    expect(component.periodHint).toBe('');
  });

  it('同日申請以「日期＋時段」呈現', () => {
    const row = fixture.nativeElement.querySelector('.request-row');
    expect(row.querySelector('.request-day').textContent.trim()).toBe('11/15');
    expect(row.querySelector('.request-time').textContent.trim()).toBe('09:00–18:00');
  });

  it('成功回饋顯示在清單上方並可關閉', () => {
    component.showNotice('申請已改為已核准', component.describe(log({}) as any));
    fixture.detectChanges();
    const notice = fixture.nativeElement.querySelector('.list-notice');
    expect(notice.getAttribute('role')).toBe('status');
    expect(notice.textContent).toContain('陳怡君 · 11/15 · 特休 8 小時');
    (notice.querySelector('button') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.list-notice')).toBeNull();
  });
});

describe('AttendanceListComponent v13 加班通報篩選', () => {
  let fixture: ComponentFixture<AttendanceListComponent>;
  let component: AttendanceListComponent;
  let prefs: Record<string, string>;

  const rows = [
    log({ id: 'leave', userId: 'u1', type: 4 }),
    log({ id: 'ot-lin', userId: 'u3', type: 3, callout: 'u2', reason: '專案功能調整' }),
    log({ id: 'ot-me', userId: 'u2', type: 3, callout: 'u1', reason: '上線支援' }),
    log({ id: 'ot-none', userId: 'u3', type: 3, reason: '系統維護' }),
  ];
  const users = [
    { uid: 'u1', name: '陳怡君', role: 'admin' },
    { uid: 'u2', name: '林子安', role: 'user' },
    { uid: 'u3', name: '王柏宇', role: 'user' },
  ];

  async function render(saved: Record<string, string> = {}, data = rows) {
    prefs = { ...saved };
    await TestBed.configureTestingModule({
      imports: [AttendanceListComponent],
      providers: [
        provideNoopAnimations(),
        {
          provide: AttendanceService,
          useValue: {
            getCurrentDay: of(data),
            getCurrentWeek: of(data),
            getCurrentMonth: of(data),
            typeList: [
              { value: 3, text: '加班' },
              { value: 4, text: '特休' },
            ],
          },
        },
        {
          provide: ClientPreferencesService,
          useValue: {
            getPreference: (key: string) => prefs[key] ?? null,
            setPreference: (key: string, value: string) => (prefs[key] = value),
          },
        },
        { provide: SystemConfigService, useValue: { license$: of({ timeFilterRange: false }) } },
        { provide: TimezoneService, useValue: { convertDateByClientTimezone: (t: any) => t.toDate() } },
        {
          provide: UserService,
          useValue: {
            list$: of(users),
            currentUser$: of(users[0]),
            getUsersWithinExitWindow: () => of(users),
          },
        },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(AttendanceListComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  const host = () => fixture.nativeElement as HTMLElement;
  const rowIds = () =>
    Array.from(host().querySelectorAll('.row-menu')).map((el) => el.getAttribute('data-row-id'));
  const text = (selector: string) =>
    (host().querySelector(selector)?.textContent ?? '').replace(/\s+/g, ' ').trim();
  const refresh = async () => {
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  };

  afterEach(() => {
    document.querySelectorAll('.cdk-overlay-container').forEach((el) => (el.innerHTML = ''));
  });

  it('選單依序為所有通報人、我、同仁、未填通報人', async () => {
    await render();
    (host().querySelector('.callout-trigger') as HTMLButtonElement).click();
    fixture.detectChanges();
    const menu = document.querySelector('.app-callout-menu') as HTMLElement;
    expect(menu.querySelector('.menu-context')?.textContent).toContain('只列出由勾選者通報的加班申請');
    const labels = Array.from(menu.querySelectorAll('[mat-menu-item]')).map((el) =>
      (el.textContent ?? '').replace(/\s+/g, '').replace(/^[a-z_]+/, ''),
    );
    expect(labels).toEqual(['所有通報人', '我（陳怡君）', '林子安', '王柏宇', '未填通報人舊資料']);
  });

  it('勾選只改草稿，選單關閉時才套用並記住條件', async () => {
    await render();
    expect(rowIds().length).toBe(4);
    component.startCalloutDraft();
    component.toggleCalloutDraft('u2');
    await refresh();
    expect(rowIds().length).toBe(4);
    component.applyCalloutDraft();
    await refresh();
    expect(rowIds()).toEqual(['ot-lin']);
    expect(prefs['filterCallouts']).toBe(JSON.stringify(['u2']));
    expect(component.calloutButtonLabel).toBe('林子安');
    expect(text('.filter-summary')).toContain('加班通報：林子安');
    expect(text('.filter-summary')).toContain('共 1 筆');
  });

  it('篩選中加班列顯示「通報 姓名」，未篩選時不顯示', async () => {
    await render();
    expect(host().querySelector('.request-callout')).toBeNull();
    component.applyCalloutFilter(['u1', 'u2', component.calloutUnset]);
    await refresh();
    const lines = Array.from(host().querySelectorAll('.request-callout')).map((el) => el.textContent?.trim());
    expect(lines).toEqual(['通報 林子安', '通報 陳怡君', '通報 未填']);
    expect(component.calloutButtonLabel).toBe('3 人');
    expect(component.calloutSummary).toBe('我、林子安、未填通報人');
  });

  it('與申請人條件為 AND；清除加班通報保留申請人', async () => {
    await render();
    component.applyFilter(['王柏宇']);
    component.applyCalloutFilter(['u2', component.calloutUnset]);
    await refresh();
    expect(rowIds()).toEqual(['ot-lin', 'ot-none']);
    component.applyFilter(['林子安']);
    await refresh();
    expect(rowIds()).toEqual([]);
    component.clearCalloutFilter();
    await refresh();
    expect([...component.filterRequesterSet]).toEqual(['林子安']);
    expect(rowIds()).toEqual(['ot-me']);
    expect(prefs['filterCallouts']).toBe('[]');
  });

  it('從偏好還原條件，手機篩選徽章與條件 chip 反映啟用數', async () => {
    await render({ filterCallouts: JSON.stringify(['u1']) });
    expect(rowIds()).toEqual(['ot-me']);
    expect(component.activeFilterCount).toBe(1);
    expect(text('.filter-badge')).toBe('1');
    expect(host().querySelector('.filter-trigger')?.getAttribute('aria-label')).toBe('篩選，已套用 1 個條件');
    expect(text('.filter-chip')).toContain('加班通報：我');
    (host().querySelector('.filter-chip') as HTMLButtonElement).click();
    await refresh();
    expect(rowIds().length).toBe(4);
    expect(host().querySelector('.filter-chip')).toBeNull();
    expect(host().querySelector('.filter-badge')).toBeNull();
  });

  it('無符合資料時隱藏表頭，說明期間與通報人並提供復原動作', async () => {
    await render({ logsSearchOption: '0', filterCallouts: JSON.stringify(['u3']) });
    expect(rowIds()).toEqual([]);
    expect((host().querySelector('.request-header') as HTMLElement).hidden).toBeTrue();
    expect(text('.list-state h3')).toBe('今天沒有王柏宇通報的加班申請');
    const actions = Array.from(host().querySelectorAll('.state-actions button')).map((el) => el.textContent?.trim());
    expect(actions).toEqual(['改看本月', '清除加班通報']);
    component.applyFilter(['王柏宇']);
    await refresh();
    expect(text('.list-state h3')).toBe('沒有符合條件的加班申請');
    (Array.from(host().querySelectorAll('.state-actions button')).find((el) =>
      el.textContent?.includes('清除所有條件'),
    ) as HTMLButtonElement).click();
    await refresh();
    expect(component.filterRequesterSet.size).toBe(0);
    expect(component.filterCalloutSet.size).toBe(0);
    expect(rowIds().length).toBe(4);
  });
});

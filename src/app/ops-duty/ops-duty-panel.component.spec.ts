import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';

import { DutyMonthlyService } from '../duty/duty-monthly.service';
import { dutyDay, syncedState } from '../duty/testing/duty-fixtures';
import { DutyDay, DutySyncState } from '../duty/duty.models';
import { User, UserService } from '../services/user.service';
import { OpsDutyPanelComponent } from './ops-duty-panel.component';
import { ManualClock, provideManualClock } from '../services/testing/manual-clock';

interface Setup {
  day?: DutyDay | null;
  state?: DutySyncState | null;
  admin?: boolean;
  users?: Partial<User>[];
  getDay?: jasmine.Spy;
  sync?: jasmine.Spy;
  now?: Date;
}

function create(setup: Setup = {}) {
  const getDay = setup.getDay ?? jasmine.createSpy('getDay').and.resolveTo({ day: setup.day ?? null, state: setup.state ?? null });
  const sync = setup.sync ?? jasmine.createSpy('sync').and.resolveTo({ added: 31, updated: 0, unmappedNicknames: [], warnings: [] });
  TestBed.configureTestingModule({
    providers: [
      setup.now ? provideManualClock(setup.now) : [],
      provideRouter([]),
      { provide: DutyMonthlyService, useValue: { getDay, sync } },
      { provide: UserService, useValue: { list$: of(setup.users ?? []), isAdmin$: of(!!setup.admin) } },
    ],
  });
  const fixture = TestBed.createComponent(OpsDutyPanelComponent);
  return { fixture, component: fixture.componentInstance, getDay, sync };
}

async function render(setup: Setup = {}) {
  const ctx = create(setup);
  ctx.component.expanded.set(true);
  ctx.fixture.detectChanges();
  await ctx.fixture.whenStable();
  ctx.fixture.detectChanges();
  return { ...ctx, el: ctx.fixture.nativeElement as HTMLElement };
}

describe('OpsDutyPanelComponent 改讀同步資料', () => {
  it('以台北今天讀取日文件與月狀態（一次性），不再抓試算表', async () => {
    const { getDay, component } = await render({ day: dutyDay(), state: syncedState() });
    expect(getDay).toHaveBeenCalledOnceWith(component.todayId());
    expect(component.todayId()).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it('有資料：早／中／On-call 依序渲染，chip 顯示暱稱＋姓名 badge，讀屏念「暱稱（姓名）」', async () => {
    const { el } = await render({ day: dutyDay(), state: syncedState() });
    const shifts = el.querySelectorAll('.shift');
    expect(shifts.length).toBe(3);
    expect(shifts[2].classList).toContain('shift-oncall');
    const onCall = Array.from(shifts[2].querySelectorAll('.person'));
    expect(onCall.map((p) => p.textContent!.replace(/\s+/g, ''))).toEqual(['MMing王小明', '陳陳建宏']);
    expect(onCall[0].getAttribute('aria-label')).toBe('Ming（王小明）');
    expect(onCall[1].querySelector('.name-badge')).toBeNull();
  });

  it('Telegram 以快照 UID 對現行帳號；無 UID（同名或對不到）時為純文字 chip', async () => {
    const day = dutyDay({ infraOnCall: ['王小明', '同名'], infraPeople: [...dutyDay().infraPeople, { name: '同名' }] });
    const { el } = await render({
      day,
      state: syncedState(),
      users: [
        { uid: 'u-ming', name: '王小明', telegramUsername: 'ops_ming' },
        { uid: 'x1', name: '同名', telegramUsername: 'twin_one' },
        { uid: 'x2', name: '同名', telegramUsername: 'twin_two' },
      ],
    });
    const links = el.querySelectorAll<HTMLAnchorElement>('.shift-oncall a.person-link');
    expect(links.length).toBe(1);
    expect(links[0].href).toBe('https://t.me/ops_ming');
    expect(links[0].getAttribute('aria-label')).toBe('以 Telegram 聯繫 Ming（王小明）');
  });

  it('本月從未成功、最近未失敗：管理員看到「同步本月」，非管理員只有提示', async () => {
    const admin = await render({ admin: true });
    expect(admin.el.querySelector('.panel-message')!.textContent).toContain('尚未同步');
    expect(admin.el.querySelector('.panel-message .retry-button')!.textContent).toContain('同步本月');
    TestBed.resetTestingModule();
    const user = await render({ admin: false });
    expect(user.el.querySelector('.panel-message')!.textContent).toContain('請聯繫管理員同步');
    expect(user.el.querySelector('.retry-button')).toBeNull();
  });

  it('首次嘗試失敗直接顯示「同步失敗」', async () => {
    const { el } = await render({ state: { lastAttempt: { ok: false, errorCode: 'CALENDAR_NOT_SHARED' } } });
    expect(el.querySelector('.panel-error')!.textContent).toContain('同步失敗：無法讀取 on-call 日曆（日曆未授權）');
  });

  it('同步成功但當天無早／中／On-call（僅 DM）：今日無班表資料；重試失敗另加提示', async () => {
    const dmOnly = dutyDay({ infraEarly: [], infraMiddle: [], infraOnCall: [] });
    const { el } = await render({ day: dmOnly, state: syncedState({ lastAttempt: { ok: false, errorCode: 'SHEET_UNAVAILABLE' } }) });
    expect(el.querySelector('.panel-message')!.textContent).toContain('今日無班表資料');
    expect(el.querySelector('.panel-notice')!.textContent).toContain('無法讀取班表試算表');
  });

  it('管理員按同步：同步當月，成功後重讀', async () => {
    const { component, sync, getDay } = await render({ admin: true });
    await component.syncMonth();
    expect(sync).toHaveBeenCalledOnceWith(component.todayId().slice(0, 7));
    expect(getDay).toHaveBeenCalledTimes(2);
  });

  it('同步失敗顯示錯誤訊息', async () => {
    const sync = jasmine.createSpy('sync').and.rejectWith({ code: 'functions/failed-precondition', details: { reason: 'SYNC_IN_PROGRESS' } });
    const { component, fixture, el } = await render({ admin: true, sync });
    await component.syncMonth();
    fixture.detectChanges();
    expect(el.textContent).toContain('同步進行中，請稍後再試');
  });

  it('讀取錯誤與「尚未同步」分開呈現，可重新載入', async () => {
    const getDay = jasmine.createSpy('getDay').and.rejectWith(new Error('offline'));
    const { el, component } = await render({ getDay });
    expect(el.querySelector('.panel-error')!.textContent).toContain('無法讀取班表資料');
    expect(component.summaryStatus()).toBe('載入失敗，展開重試');
  });

  it('頁尾顯示上次同步時間，並以「查看月班表」連到 /Duty', async () => {
    const { el } = await render({ day: dutyDay(), state: syncedState() });
    expect(el.querySelector('.panel-footer .sheet-name')!.textContent).toContain('上次同步 12/11 00:05');
    const link = el.querySelector<HTMLAnchorElement>('.panel-footer a.source-link')!;
    expect(link.getAttribute('href')).toBe('/Duty');
    expect(link.textContent).toContain('查看月班表');
  });
});

describe('OpsDutyPanelComponent 收合行為與摘要', () => {
  it('關閉只收合為摘要列並在渲染後把焦點還給摘要列，可再展開', () => {
    const { fixture, component } = create({ getDay: jasmine.createSpy('getDay').and.returnValue(new Promise(() => {})) });
    component.expanded.set(true);
    fixture.detectChanges();
    const summary: HTMLButtonElement = fixture.nativeElement.querySelector('.duty-summary');
    spyOn(summary, 'focus');
    component.close();
    expect(component.expanded()).toBeFalse();
    fixture.detectChanges();
    TestBed.tick();
    expect(summary.focus).toHaveBeenCalled();
    expect(fixture.nativeElement.querySelector('.ops-duty-panel').classList).toContain('collapsed');
    summary.click();
    expect(component.expanded()).toBeTrue();
  });

  it('收合時完整列出三個班別的所有姓名（暱稱＋姓名），不以「等 N 人」截斷', async () => {
    const day = dutyDay({ infraEarly: ['甲', '乙', '丙', '丁', '戊'] });
    const ctx = create({ day, state: syncedState() });
    ctx.fixture.detectChanges();
    await ctx.fixture.whenStable();
    ctx.fixture.detectChanges();
    const el: HTMLElement = ctx.fixture.nativeElement;
    const rows = Array.from(el.querySelectorAll('.summary-row')).map((r) => r.textContent!.replace(/\s+/g, ''));
    expect(rows).toEqual(['wb_sunny早班5人甲、乙、丙、丁、戊', 'wb_twilight中班1人Ming王小明', 'phone_in_talkOn-call2人Ming王小明、陳建宏']);
    expect(el.querySelector('.duty-summary')!.textContent).not.toContain('等');
    expect(getComputedStyle(el.querySelector('.summary-names')!).flexWrap).toBe('wrap');
    expect(getComputedStyle(el.querySelector('.summary-name')!).whiteSpace).toBe('nowrap');
  });

  it('讀屏標籤朗讀完整班表，空班別讀作「無」', async () => {
    const ctx = create({ day: dutyDay({ infraMiddle: [] }), state: syncedState() });
    ctx.fixture.detectChanges();
    await ctx.fixture.whenStable();
    expect(ctx.component.summaryAriaLabel()).toBe('今日值班，早班 Tina（林雅婷）；中班 無；On-call Ming（王小明）、陳建宏');
  });

  it('頁首日期以台北時區精簡顯示', () => {
    const { component } = create({ getDay: jasmine.createSpy('getDay').and.returnValue(new Promise(() => {})) });
    expect(component.shortDate()).toMatch(/^\d{1,2}\/\d{1,2}（週[一二三四五六日]）$/);
  });

  it('非管理員未同步時摘要提示聯繫管理員', async () => {
    const ctx = create({});
    ctx.fixture.detectChanges();
    await ctx.fixture.whenStable();
    expect(ctx.component.summaryStatus()).toBe('尚未同步，請聯繫管理員同步');
    expect(ctx.component.loading()).toBeFalse();
  });
});

describe('OpsDutyPanelComponent 跨過台北午夜', () => {
  const taipei = (iso: string) => new Date(`${iso}+08:00`);

  it('同一天內不重讀；跨過台北午夜改讀新的一天，頁首日期一起更新', async () => {
    const { getDay, component } = await render({ now: taipei('2026-11-30T23:50:00') });
    const clock = TestBed.inject(ManualClock);

    clock.set(taipei('2026-11-30T23:59:00'));
    clock.set(taipei('2026-12-01T00:01:00'));
    await Promise.resolve();

    expect(getDay.calls.allArgs()).toEqual([['2026-11-30'], ['2026-12-01']]);
    expect(component.dateLabel()).toContain('12月1日');
    expect(component.shortDate()).toMatch(/^12\/1（/);
  });

  it('跨月後「同步本月」同步新的月份', async () => {
    const { sync, component } = await render({ admin: true, now: taipei('2026-11-30T23:50:00') });
    TestBed.inject(ManualClock).set(taipei('2026-12-01T00:01:00'));

    await component.syncMonth();

    expect(sync).toHaveBeenCalledOnceWith('2026-12');
  });

  it('前一天的讀取較晚回來時丟棄結果，不覆寫新一天的班表', async () => {
    let resolveLateDay!: (value: { day: DutyDay | null; state: DutySyncState | null }) => void;
    const newDay = dutyDay({ id: '2026-12-01' });
    const getDay = jasmine.createSpy('getDay').and.callFake((dayId: string) =>
      dayId === '2026-11-30'
        ? new Promise((resolve) => (resolveLateDay = resolve))
        : Promise.resolve({ day: newDay, state: syncedState() }),
    );
    const { component, fixture } = create({ getDay, now: taipei('2026-11-30T23:59:50') });
    fixture.detectChanges();

    TestBed.inject(ManualClock).set(taipei('2026-12-01T00:00:10'));
    await fixture.whenStable();
    resolveLateDay({ day: dutyDay({ id: '2026-11-30' }), state: syncedState() });
    await new Promise((settled) => setTimeout(settled));

    expect(component.day()).toBe(newDay);
    expect(component.loading()).toBeFalse();
    expect(component.readError()).toBeFalse();
  });
});

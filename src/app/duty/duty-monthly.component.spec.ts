import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';

import { User, UserService } from '../services/user.service';
import { DutyMonthlyComponent } from './duty-monthly.component';
import { DutyMonthlyService } from './duty-monthly.service';
import { DutyMonth } from './duty.models';
import { dutyDay, syncedState } from './testing/duty-fixtures';

function decemberMonth(overrides: Partial<DutyMonth> = {}): DutyMonth {
  const days = Array.from({ length: 31 }, (_, i) => {
    const id = `2026-12-${String(i + 1).padStart(2, '0')}`;
    return id === '2026-12-11'
      ? dutyDay()
      : dutyDay({ id, isDayOff: id === '2026-12-25' ? true : id === '2026-12-24' ? null : false, other: [], infraOnCall: ['陳建宏'] });
  });
  return { month: '2026-12', days, state: syncedState(), ...overrides };
}

interface Setup {
  months?: Record<string, DutyMonth | Error>;
  admin?: boolean;
  users?: Partial<User>[];
  sync?: jasmine.Spy;
}

async function render(setup: Setup = {}) {
  const months = setup.months ?? { '2026-12': decemberMonth() };
  const getMonth = jasmine.createSpy('getMonth').and.callFake(async (month: string) => {
    const value = months[month];
    if (value instanceof Error) throw value;
    return value ?? { month, days: [], state: null };
  });
  const sync = setup.sync ?? jasmine.createSpy('sync').and.resolveTo({ added: 0, updated: 2, unmappedNicknames: ['33'], warnings: [] });
  const invalidate = jasmine.createSpy('invalidate');
  TestBed.configureTestingModule({
    providers: [
      { provide: DutyMonthlyService, useValue: { getMonth, sync, invalidate } },
      { provide: UserService, useValue: { isAdmin$: of(!!setup.admin), list$: of(setup.users ?? []) } },
    ],
  });
  const fixture = TestBed.createComponent(DutyMonthlyComponent);
  fixture.detectChanges();
  await fixture.whenStable();
  fixture.detectChanges();
  const el = fixture.nativeElement as HTMLElement;
  return { fixture, component: fixture.componentInstance, el, getMonth, sync, invalidate };
}

describe('DutyMonthlyComponent /Duty', () => {
  beforeEach(() => {
    jasmine.clock().install();
    jasmine.clock().mockDate(new Date('2026-12-11T04:00:00Z')); // 台北 12/11 12:00
  });
  afterEach(() => jasmine.clock().uninstall());

  it('預設顯示台北當月，月曆格只放 on-call 並高亮今天（AC-01）', async () => {
    const { el, getMonth } = await render();
    expect(getMonth).toHaveBeenCalledOnceWith('2026-12');
    expect(el.querySelector('.month-label')!.textContent).toContain('2026 年 12 月');
    const cells = el.querySelectorAll('.grid button.cell');
    expect(cells.length).toBe(31);
    const today = el.querySelector('.grid .cell.today')!;
    expect(today.getAttribute('aria-current')).toBe('date');
    expect(today.textContent).toContain('今天');
    const groups = Array.from(today.querySelectorAll('.grp .gl')).map((g) => g.textContent);
    expect(groups).toEqual(['Infrastructure', 'Backend Developer', 'Database Administrator', '未設定職能', '未對應']);
    expect(today.textContent).not.toContain('DM');
    expect(today.textContent).not.toContain('休');
  });

  it('放假日紅字＋淡紅底並寫進讀屏標籤；false／null 照一般日子（AC-07～09）', async () => {
    const { el } = await render();
    const cells = Array.from(el.querySelectorAll<HTMLElement>('.grid button.cell'));
    const dec25 = cells[24];
    expect(dec25.classList).toContain('dayoff');
    expect(dec25.querySelector('.d')!.classList).toContain('off');
    expect(dec25.getAttribute('aria-label')).toContain('放假日');
    for (const cell of [cells[23], cells[25]]) {
      expect(cell.classList).not.toContain('dayoff');
      expect(cell.querySelector('.d')!.classList).not.toContain('off');
    }
  });

  it('點一天展開當日詳情：完整名單含休／假／例會，Kevin/33 原標題可開啟', async () => {
    const { el, fixture } = await render();
    const detail = el.querySelector('.detail')!;
    expect(detail.textContent).toContain('12/11（週五）');
    expect(Array.from(detail.querySelectorAll('.shift-heading h3')).map((h) => h.textContent)).toEqual([
      '早班', '中班', 'On-call', '休／假／例會', 'Backend Developer', 'Database Administrator', '未設定職能', '未對應',
    ]);
    const link = detail.querySelector<HTMLAnchorElement>('a.event-link')!;
    expect(link.textContent).toBe('Kevin/33');
    expect(link.href).toContain('calendar.google.com');
    expect(detail.textContent).toContain('nova/星星');
    expect(Array.from(detail.querySelectorAll('.person.nick')).map((p) => p.getAttribute('aria-label'))).toContain('33');

    const cells = el.querySelectorAll<HTMLButtonElement>('.grid button.cell');
    cells[24].click();
    fixture.detectChanges();
    expect(cells[24].getAttribute('aria-pressed')).toBe('true');
    expect(el.querySelector('.detail')!.textContent).toContain('12/25（週五）');
    expect(el.querySelector('.detail .dayoff-chip')!.textContent).toContain('放假日');
  });

  it('職能複選：觸發器文字、聯集、所選職能本月沒人時提示（AC-22～27）', async () => {
    const { el, fixture, component } = await render();
    component.toggle('Backend Developer');
    fixture.detectChanges();
    expect(el.querySelector('.role-trigger')!.textContent).toContain('Backend Developer');
    expect(el.querySelector('.role-trigger')!.classList).toContain('applied');
    const today = el.querySelector('.grid .cell.today')!;
    expect(Array.from(today.querySelectorAll('.grp .gl')).map((g) => g.textContent)).toEqual(['Backend Developer']);

    component.toggle('未對應');
    fixture.detectChanges();
    expect(el.querySelector('.role-trigger')!.textContent).toContain('職能 · 2 項');
    expect(el.querySelector('.filter-summary')!.textContent).toContain('Backend Developer、未對應');

    component.toggle('all');
    fixture.detectChanges();
    expect(el.querySelector('.role-trigger')!.textContent).toContain('職能 · 全部');

    component.toggle('Quality Assurance');
    fixture.detectChanges();
    expect(el.querySelector('.no-filter-results')!.textContent).toContain('所選職能本月沒有 on-call 人員');
  });

  it('非管理員看不到「同步本月」；管理員看得到（AC-47）', async () => {
    const user = await render({ admin: false });
    expect(user.el.querySelector('.sync-button')).toBeNull();
    TestBed.resetTestingModule();
    const admin = await render({ admin: true });
    expect(admin.el.querySelector('.sync-button')!.textContent).toContain('同步本月');
  });

  it('尚未同步的月份顯示空狀態，不畫空白月曆（AC-02）', async () => {
    const { el, component, fixture, getMonth } = await render();
    component.shiftMonth(1);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(getMonth).toHaveBeenCalledWith('2027-01');
    expect(el.querySelector('.app-empty')!.textContent).toContain('2027 年 1 月尚未同步');
    expect(el.querySelector('.app-empty')!.textContent).toContain('每月最後一天會自動同步下個月');
    expect(el.querySelector('.grid')).toBeNull();

    component.goToday();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(el.querySelector('.month-label')!.textContent).toContain('2026 年 12 月');
  });

  it('切上月（AC-21）', async () => {
    const { component, fixture, getMonth } = await render();
    component.shiftMonth(-1);
    await fixture.whenStable();
    expect(getMonth).toHaveBeenCalledWith('2026-11');
  });

  it('手動同步成功：按鈕停用等待完成，結果 aria-live 讀出並重讀該月（AC-11）', async () => {
    let resolve!: (v: unknown) => void;
    const sync = jasmine.createSpy('sync').and.returnValue(new Promise((r) => (resolve = r)));
    const { el, component, fixture, getMonth } = await render({ admin: true, sync });
    const pending = component.sync();
    fixture.detectChanges();
    expect(el.querySelector<HTMLButtonElement>('.sync-button')!.disabled).toBeTrue();
    expect(el.querySelector('.sync-button')!.textContent).toContain('同步中…');
    expect(el.querySelector('.sync-live')!.textContent).toContain('正在同步 2026 年 12 月');
    resolve({ added: 0, updated: 2, unmappedNicknames: ['33'], warnings: [] });
    await pending;
    fixture.detectChanges();
    expect(sync).toHaveBeenCalledOnceWith('2026-12');
    expect(getMonth).toHaveBeenCalledTimes(2);
    expect(el.querySelector('.sync-live')!.textContent).toContain('同步完成：新增 0 筆、更新 2 筆。未對應暱稱：33');
  });

  it('同步失敗：保留舊資料、role=alert 顯示錯誤與重試（AC-19）', async () => {
    const sync = jasmine.createSpy('sync').and.rejectWith({ code: 'functions/failed-precondition', details: { reason: 'CALENDAR_NOT_SHARED' } });
    const failedState = syncedState({ lastAttempt: { ok: false, errorCode: 'CALENDAR_NOT_SHARED' } });
    const months = { '2026-12': decemberMonth() };
    const { el, component, fixture, invalidate } = await render({ admin: true, sync, months });
    months['2026-12'] = decemberMonth({ state: failedState });
    await component.sync();
    fixture.detectChanges();
    expect(invalidate).toHaveBeenCalledWith('2026-12');
    const alert = el.querySelector('.banner.err[role="alert"]')!;
    expect(alert.textContent).toContain('無法讀取 on-call 日曆（日曆未授權）');
    expect(alert.textContent).toContain('重試');
    expect(el.querySelectorAll('.grid button.cell').length).toBe(31);
  });

  it('同步中切月：成功結果只顯示在原月份，不重讀新月份', async () => {
    let resolve!: (v: unknown) => void;
    const sync = jasmine.createSpy('sync').and.returnValue(new Promise((r) => (resolve = r)));
    const { el, component, fixture, getMonth } = await render({ admin: true, sync });
    const pending = component.sync();
    component.shiftMonth(-1);
    await fixture.whenStable();
    fixture.detectChanges();
    expect(el.querySelector('.sync-live')!.textContent).toContain('正在同步 2026 年 12 月');
    resolve({ added: 31, updated: 0, unmappedNicknames: [], warnings: [] });
    await pending;
    fixture.detectChanges();
    expect(el.querySelector('.sync-live')!.textContent).not.toContain('同步完成');
    expect(getMonth.calls.allArgs().filter(([m]) => m === '2026-11').length).toBe(1);
    component.shiftMonth(1);
    await fixture.whenStable();
    fixture.detectChanges();
    expect(el.querySelector('.sync-live')!.textContent).toContain('同步完成：新增 31 筆');
  });

  it('同步中切月：原月份同步完成不會讓目前月份已關閉的警告重新出現', async () => {
    let resolve!: (v: unknown) => void;
    const sync = jasmine.createSpy('sync').and.returnValue(new Promise((r) => (resolve = r)));
    const { component, fixture } = await render({ admin: true, sync });
    const pending = component.sync();
    component.shiftMonth(-1);
    await fixture.whenStable();
    component.partialDismissed.set(true);
    resolve({ added: 31, updated: 0, unmappedNicknames: [], warnings: [] });
    await pending;
    expect(component.partialDismissed()).toBeTrue();
  });

  it('同步中切月：失敗與重試不出現在其他月份，重試只同步原月份', async () => {
    let reject!: (e: unknown) => void;
    const sync = jasmine.createSpy('sync').and.returnValues(
      new Promise((_, r) => (reject = r)),
      Promise.resolve({ added: 0, updated: 0, unmappedNicknames: [], warnings: [] }),
    );
    const { el, component, fixture } = await render({ admin: true, sync });
    const pending = component.sync();
    component.shiftMonth(-1);
    await fixture.whenStable();
    reject({ code: 'functions/unavailable', details: { reason: 'SHEET_TIMEOUT' } });
    await pending;
    fixture.detectChanges();
    expect(el.querySelector('.banner.err')).toBeNull();
    component.shiftMonth(1);
    await fixture.whenStable();
    fixture.detectChanges();
    const retry = Array.from(el.querySelectorAll<HTMLButtonElement>('.banner.err button')).find((b) => b.textContent!.includes('重試'))!;
    retry.click();
    await fixture.whenStable();
    expect(sync.calls.allArgs()).toEqual([['2026-12'], ['2026-12']]);
  });

  it('上次失敗（伺服器紀錄）：顯示上次成功資料的時間＋失敗訊息', async () => {
    const months = { '2026-12': decemberMonth({ state: syncedState({ lastAttempt: { ok: false, errorCode: 'SHEET_UNAVAILABLE' } }) }) };
    const { el } = await render({ months });
    expect(el.querySelector('.banner.err')!.textContent).toContain('同步失敗：無法讀取班表試算表，請稍後再試。目前顯示 12/11 00:05 的資料。');
    expect(el.querySelectorAll('.grid button.cell').length).toBe(31);
  });

  it('部分成功：列出略過的事件與放假日資料缺失', async () => {
    const months = { '2026-12': decemberMonth({ state: syncedState({ warnings: ['略過 2026-12-03 的事件「Kevin」：標題不是兩人一組'], holidayCalendarAvailable: false }) }) };
    const { el, fixture } = await render({ months });
    const warn = el.querySelector('.banner.warn')!;
    expect(warn.textContent).toContain('略過 2026-12-03 的事件「Kevin」');
    expect(warn.textContent).toContain('2026 年行事曆尚未匯入');
    warn.querySelector<HTMLButtonElement>('.text-btn')!.click();
    fixture.detectChanges();
    expect(el.querySelector('.banner.warn')).toBeNull();
  });

  it('讀取錯誤不與尚未同步混用，可重新載入', async () => {
    const { el } = await render({ months: { '2026-12': new Error('offline') } });
    expect(el.querySelector('.banner.err')!.textContent).toContain('無法讀取班表資料，請稍後再試。');
    expect(el.querySelector('.app-empty')).toBeNull();
  });

  it('同步資訊：上次同步時間、同步者（排程／管理員姓名）、未對應數與試算表連結', async () => {
    const months = { '2026-12': decemberMonth({ state: syncedState({ syncedBy: 'u-admin' }) }) };
    const { el } = await render({ months, users: [{ uid: 'u-admin', name: '周美玲' }] });
    const summary = el.querySelector('.filter-summary')!;
    expect(summary.textContent).toContain('上次同步 12/11 00:05 · 周美玲');
    expect(summary.textContent).toContain('未對應 1 個');
    expect(summary.querySelector<HTMLAnchorElement>('a.text-link')!.href).toContain('docs.google.com/spreadsheets');
  });

  it('詳情 chip 依快照 UID 連 Telegram，aria-label 念「暱稱（姓名）」', async () => {
    const { el } = await render({ users: [{ uid: 'u-kevin', name: '郭凱文', telegramUsername: 'kevin_dev' }] });
    const link = el.querySelector<HTMLAnchorElement>('.detail a.person-link')!;
    expect(link.href).toBe('https://t.me/kevin_dev');
    expect(link.getAttribute('aria-label')).toBe('以 Telegram 聯繫 Kevin（郭凱文）');
  });

  it('手機逐日清單與桌機共用分組與詳情', async () => {
    const { el } = await render();
    const rows = el.querySelectorAll('.m-list .m-row');
    expect(rows.length).toBe(31);
    expect(rows[10].getAttribute('aria-current')).toBe('date');
    expect(rows[24].classList).toContain('dayoff');
  });

  it('手機點選日期：捲到當日詳情並移動焦點；「回到日期清單」回到該列', async () => {
    const { el, fixture } = await render();
    const scrolled: Element[] = [];
    spyOn(Element.prototype, 'scrollIntoView').and.callFake(function (this: Element) {
      scrolled.push(this);
    });
    const row = el.querySelectorAll<HTMLButtonElement>('.m-list .m-row')[0];
    row.click();
    fixture.detectChanges();
    await fixture.whenStable();
    const detail = el.querySelector<HTMLElement>('section.detail')!;
    expect(detail.getAttribute('aria-label')).toContain('12/1');
    expect(scrolled).toEqual([detail]);
    expect(document.activeElement).toBe(detail);

    el.querySelector<HTMLButtonElement>('.detail .back-to-list')!.click();
    expect(scrolled[1]).toBe(row);
    expect(document.activeElement).toBe(row);
  });
});

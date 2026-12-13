import {
  addMonths,
  ariaName,
  attemptErrorMessage,
  avatarChar,
  dayDetail,
  filterGroups,
  filterOptions,
  filterSummary,
  filterTriggerLabel,
  groupByJobTitle,
  monthGrid,
  monthLabel,
  panelStatus,
  partialWarnings,
  personLabel,
  shortDateLabel,
  syncErrorMessage,
  taipeiDate,
  toggleFilter,
  UNMAPPED_GROUP,
  UNSET_JOB_TITLE,
} from './duty-view';
import { dutyDay, syncedState } from './testing/duty-fixtures';

describe('duty-view 人員顯示 personLabel', () => {
  it('試算表已對應且有暱稱：暱稱為主、姓名 badge', () => {
    expect(personLabel({ name: '王小明', uid: 'u', nickname: 'Ming' }, 'infra')).toEqual({ primary: 'Ming', badge: '王小明' });
  });

  it('已對應沒暱稱只顯示姓名；試算表對不到顯示試算表姓名', () => {
    expect(personLabel({ name: '陳建宏', uid: 'u' }, 'infra')).toEqual({ primary: '陳建宏' });
    expect(personLabel({ name: '路人', nickname: 'X' }, 'infra')).toEqual({ primary: '路人' });
  });

  it('日曆已對應以 userNickname 為準（nova／Nova 顯示一致）；未對應顯示原暱稱無 badge', () => {
    expect(personLabel({ nickname: 'nova', uid: 'u', name: '徐思婷', userNickname: 'Nova' }, 'calendar')).toEqual({ primary: 'Nova', badge: '徐思婷' });
    expect(personLabel({ nickname: 'NOVA', uid: 'u', name: '徐思婷', userNickname: 'Nova' }, 'calendar')).toEqual({ primary: 'Nova', badge: '徐思婷' });
    expect(personLabel({ nickname: '33' }, 'calendar')).toEqual({ primary: '33' });
  });

  it('讀屏標籤與頭像字', () => {
    expect(ariaName({ primary: 'Nova', badge: '徐思婷' })).toBe('Nova（徐思婷）');
    expect(ariaName({ primary: '陳建宏' })).toBe('陳建宏');
    expect(avatarChar({ primary: '𠀋字' })).toBe('𠀋');
    expect(avatarChar({ primary: 'Nova', badge: 'x' })).toBe('N');
  });
});

describe('duty-view 分組與篩選', () => {
  it('groupByJobTitle：Infrastructure On-call＋日曆成員依職稱分組，未設定職能與未對應排最後', () => {
    const groups = groupByJobTitle(dutyDay());
    expect(groups.map((g) => g.key)).toEqual(['Infrastructure', 'Backend Developer', 'Database Administrator', UNSET_JOB_TITLE, UNMAPPED_GROUP]);
    expect(groups[0].people.map((p) => p.label.primary)).toEqual(['Ming', '陳建宏']);
    expect(groups.find((g) => g.key === UNSET_JOB_TITLE)!.people[0].uid).toBe('u-nova');
    expect(groups.find((g) => g.key === UNMAPPED_GROUP)!.people[0].label).toEqual({ primary: '33' });
  });

  it('試算表 On-call 對不到同仁也歸入「未對應」並保留試算表姓名', () => {
    const groups = groupByJobTitle(dutyDay({ infraOnCall: ['路人甲'], other: [] }));
    expect(groups).toEqual([jasmine.objectContaining({ key: UNMAPPED_GROUP })]);
    expect(groups[0].people[0].label.primary).toBe('路人甲');
  });

  it('filterGroups：空集合為全部；多選取聯集', () => {
    const groups = groupByJobTitle(dutyDay());
    expect(filterGroups(groups, new Set()).length).toBe(5);
    expect(filterGroups(groups, new Set(['Infrastructure', UNMAPPED_GROUP])).map((g) => g.key)).toEqual(['Infrastructure', UNMAPPED_GROUP]);
  });

  it('filterOptions：來自當月 on-call 職能，DM 不是選項', () => {
    const options = filterOptions([dutyDay(), dutyDay({ id: '2026-12-12', infraOnCall: [], other: [] })]);
    expect(options).toEqual(['Infrastructure', 'Backend Developer', 'Database Administrator', UNSET_JOB_TITLE, UNMAPPED_GROUP]);
    expect(options).not.toContain('DM');
    expect(filterOptions([dutyDay({ other: [] })])).toEqual(['Infrastructure']);
  });

  it('toggleFilter：勾全部清除其他、勾職能取消全部、取消最後一項回到全部', () => {
    let selected = toggleFilter(new Set(), 'Backend Developer');
    expect([...selected]).toEqual(['Backend Developer']);
    selected = toggleFilter(selected, UNMAPPED_GROUP);
    expect(selected.size).toBe(2);
    expect(toggleFilter(selected, 'all').size).toBe(0);
    selected = toggleFilter(toggleFilter(new Set(), 'Infrastructure'), 'Infrastructure');
    expect(selected.size).toBe(0);
  });

  it('觸發器文字與摘要', () => {
    expect(filterTriggerLabel(new Set())).toBe('職能 · 全部');
    expect(filterTriggerLabel(new Set(['Backend Developer']))).toBe('Backend Developer');
    expect(filterTriggerLabel(new Set(['Infrastructure', UNMAPPED_GROUP]))).toBe('職能 · 2 項');
    expect(filterSummary(new Set())).toBe('所有職能');
    expect(filterSummary(new Set(['Infrastructure', UNMAPPED_GROUP]))).toBe('Infrastructure、未對應');
  });
});

describe('duty-view 當日詳情 Kevin/33', () => {
  const kevinOnly = () => dutyDay({ other: [dutyDay().other[0]] });

  it('全部：Infrastructure 完整名單（含休／假／例會），Kevin/33 各組 1 人，原標題一次', () => {
    const detail = dayDetail(kevinOnly(), new Set());
    expect(detail.infraRows.map((r) => r.key)).toEqual(['early', 'middle', 'onCall', 'off']);
    expect(detail.infraRows[3].people.map((p) => [p.person.label.primary, p.code])).toEqual([['吳家豪', '休']]);
    expect(detail.groups.map((g) => [g.key, g.people.length])).toEqual([['Backend Developer', 1], [UNMAPPED_GROUP, 1]]);
    expect(detail.events).toEqual([{ id: 'e1', title: 'Kevin/33', htmlLink: 'https://calendar.google.com/event?eid=1' }]);
  });

  it('只選 Backend Developer：只列 Kevin、計 1 人、保留原標題，不列 Infrastructure', () => {
    const detail = dayDetail(kevinOnly(), new Set(['Backend Developer']));
    expect(detail.infraRows).toEqual([]);
    expect(detail.groups.map((g) => [g.key, g.people.map((p) => p.label.primary)])).toEqual([['Backend Developer', ['Kevin']]]);
    expect(detail.events.map((e) => e.title)).toEqual(['Kevin/33']);
  });

  it('只選未對應：只列 33、計 1 人、保留原標題（無連結也可閱讀）', () => {
    const day = kevinOnly();
    delete day.other[0].htmlLink;
    const detail = dayDetail(day, new Set([UNMAPPED_GROUP]));
    expect(detail.groups.map((g) => [g.key, g.people.length])).toEqual([[UNMAPPED_GROUP, 1]]);
    expect(detail.events).toEqual([{ id: 'e1', title: 'Kevin/33' }]);
  });

  it('所選職能這天沒人時為空', () => {
    expect(dayDetail(kevinOnly(), new Set(['Quality Assurance'])).empty).toBeTrue();
  });
});

describe('duty-view 月份與日期', () => {
  it('台北日期、月份加減與跨年', () => {
    expect(taipeiDate(new Date('2026-12-10T16:30:00Z'))).toBe('2026-12-11');
    expect(addMonths('2026-12', 1)).toBe('2027-01');
    expect(addMonths('2027-01', -1)).toBe('2026-12');
    expect(monthLabel('2027-01')).toBe('2027 年 1 月');
    expect(shortDateLabel('2026-12-11')).toBe('12/11（週五）');
  });

  it('月曆週一開頭並補滿整週', () => {
    const grid = monthGrid('2026-12');
    expect(grid.length % 7).toBe(0);
    expect(grid[0]).toEqual({ date: '2026-11-30', day: 30, inMonth: false });
    expect(grid[1].date).toBe('2026-12-01');
    expect(grid.filter((c) => c.inMonth).length).toBe(31);
  });
});

describe('duty-view 同步狀態', () => {
  it('callable 錯誤碼中文映射：去掉 functions/ 前綴、reason 優先、未知碼帶錯誤碼', () => {
    const err = (code: string, reason?: string) => ({ code: `functions/${code}`, details: reason ? { reason } : undefined });
    expect(syncErrorMessage(err('failed-precondition', 'SYNC_IN_PROGRESS'))).toBe('同步進行中，請稍後再試');
    expect(syncErrorMessage(err('failed-precondition', 'CALENDAR_NOT_SHARED'))).toBe('無法讀取 on-call 日曆（日曆未授權）');
    expect(syncErrorMessage(err('failed-precondition', 'SOURCE_EMPTY'))).toBe('來源沒有該月資料，未更新既有資料');
    expect(syncErrorMessage(err('unavailable', 'SHEET_UNAVAILABLE'))).toBe('無法讀取班表試算表，請稍後再試');
    expect(syncErrorMessage(err('unavailable', 'CALENDAR_UNAVAILABLE'))).toBe('無法讀取 on-call 日曆，請稍後再試');
    expect(syncErrorMessage(err('aborted', 'SYNC_SUPERSEDED'))).toBe('另一個同步程序已接手，請稍後重新整理查看結果。');
    expect(syncErrorMessage(err('invalid-argument', 'INVALID_MONTH'))).toBe('只能同步 2020 年 1 月至下個月');
    expect(syncErrorMessage(err('permission-denied'))).toBe('只有管理員可以同步');
    expect(syncErrorMessage(err('unauthenticated'))).toBe('登入已過期，請重新登入');
    expect(syncErrorMessage(err('deadline-exceeded'))).toBe('等待同步結果逾時，請稍後重新整理確認結果');
    expect(syncErrorMessage(err('internal'))).toBe('同步失敗（錯誤碼：internal）');
    expect(syncErrorMessage(err('internal', 'toString'))).toBe('同步失敗（錯誤碼：toString）');
    expect(attemptErrorMessage('CALENDAR_NOT_SHARED')).toBe('無法讀取 on-call 日曆（日曆未授權）');
    expect(attemptErrorMessage(undefined)).toBe('同步失敗（錯誤碼：未知）');
  });

  it('panelStatus：從未成功 → notSynced／syncFailed；曾成功 → roster／empty，失敗加提示', () => {
    expect(panelStatus(null, null)).toEqual({ status: 'notSynced', failureNotice: false });
    expect(panelStatus(null, { lastAttempt: { ok: true, skipped: 'SOURCE_NOT_READY' } })).toEqual({ status: 'notSynced', failureNotice: false });
    expect(panelStatus(null, { lastAttempt: { ok: false, errorCode: 'X' } })).toEqual({ status: 'syncFailed', failureNotice: false });
    expect(panelStatus(dutyDay(), syncedState())).toEqual({ status: 'roster', failureNotice: false });
    expect(panelStatus(null, syncedState())).toEqual({ status: 'empty', failureNotice: false });
    // 只有 DM 事件也是「今日無班表資料」，上次成功後重試失敗加提示（AC-13）。
    const dmOnly = dutyDay({ infraEarly: [], infraMiddle: [], infraOnCall: [] });
    expect(panelStatus(dmOnly, syncedState({ lastAttempt: { ok: false, errorCode: 'X' } }))).toEqual({ status: 'empty', failureNotice: true });
  });

  it('部分成功：warnings＋放假日資料缺失', () => {
    expect(partialWarnings(syncedState({ warnings: ['略過「Kevin」'], holidayCalendarAvailable: false }), '2027-01'))
      .toEqual(['略過「Kevin」', '2027 年行事曆尚未匯入，該年日期不標放假日']);
    expect(partialWarnings(null, '2026-12')).toEqual([]);
  });
});

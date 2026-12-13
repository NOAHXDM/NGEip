import {
  DutyDay,
  DutySyncState,
  InfraPerson,
  OtherOnCall,
  ResolvedMember,
} from './duty.models';

export const UNSET_JOB_TITLE = '未設定職能';
export const UNMAPPED_GROUP = '未對應';
const TAIPEI_OFFSET_MS = 8 * 3_600_000;
const WEEKDAYS = ['週日', '週一', '週二', '週三', '週四', '週五', '週六'];

/* ── 人員顯示 ── */

export interface PersonLabel {
  primary: string;
  badge?: string;
}

/**
 * 人員顯示（/Duty 與首頁今日值班面板共用）：
 * - 已對應且有暱稱：暱稱為主、姓名 badge。DM 已對應者以 userNickname 為準（避免日曆大小寫不一）。
 * - 已對應沒暱稱：只顯示姓名。
 * - 試算表對不到：試算表姓名；日曆未對應：原暱稱。
 */
export function personLabel(person: InfraPerson, source: 'infra'): PersonLabel;
export function personLabel(person: ResolvedMember, source: 'calendar'): PersonLabel;
export function personLabel(person: InfraPerson | ResolvedMember, source: 'infra' | 'calendar'): PersonLabel {
  if (source === 'infra') {
    const p = person as InfraPerson;
    return p.uid && p.nickname ? { primary: p.nickname, badge: p.name } : { primary: p.name };
  }
  const m = person as ResolvedMember;
  if (!m.uid) return { primary: m.nickname };
  const primary = m.userNickname || m.nickname;
  return m.name && m.name !== primary ? { primary, badge: m.name } : { primary };
}

/** 讀屏念出暱稱與姓名，例如「Nova（範例同仁）」。 */
export function ariaName(label: PersonLabel): string {
  return label.badge ? `${label.primary}（${label.badge}）` : label.primary;
}

/** 頭像字：主要文字（暱稱或姓名）的第一個字（以 code point 計）。 */
export function avatarChar(label: PersonLabel): string {
  return [...label.primary][0] ?? '';
}

/* ── 分組與篩選 ── */

export interface DutyPerson {
  label: PersonLabel;
  uid?: string;
  /** 職能群組：jobTitle、「未設定職能」或「未對應」。 */
  group: string;
  unmapped: boolean;
  source: 'infra' | 'calendar';
  /** 日曆事件來源（DM 成員才有）。 */
  eventId?: string;
}

export interface DutyGroup {
  key: string;
  people: DutyPerson[];
}

function groupOf(uid: string | undefined, jobTitle: string | undefined): string {
  if (!uid) return UNMAPPED_GROUP;
  return jobTitle?.trim() || UNSET_JOB_TITLE;
}

export function infraPerson(day: DutyDay, name: string): DutyPerson {
  const snapshot = day.infraPeople.find((p) => p.name === name) ?? { name };
  return {
    label: personLabel(snapshot, 'infra'),
    uid: snapshot.uid,
    group: groupOf(snapshot.uid, snapshot.jobTitle),
    unmapped: !snapshot.uid,
    source: 'infra',
  };
}

export function calendarPerson(member: ResolvedMember, event: OtherOnCall): DutyPerson {
  return {
    label: personLabel(member, 'calendar'),
    uid: member.uid,
    group: groupOf(member.uid, member.jobTitle),
    unmapped: !member.uid,
    source: 'calendar',
    eventId: event.sourceEventId,
  };
}

/** 群組排序：一般職能依出現順序，「未設定職能」與「未對應」固定排最後。 */
function sortGroupKeys(keys: string[]): string[] {
  const tail = [UNSET_JOB_TITLE, UNMAPPED_GROUP];
  return [...keys.filter((k) => !tail.includes(k)), ...tail.filter((k) => keys.includes(k))];
}

function toGroups(people: DutyPerson[]): DutyGroup[] {
  const map = new Map<string, DutyPerson[]>();
  for (const person of people) {
    const list = map.get(person.group) ?? [];
    list.push(person);
    map.set(person.group, list);
  }
  return sortGroupKeys([...map.keys()]).map((key) => ({ key, people: map.get(key)! }));
}

/** 當天各職能的 on-call 人員（Infrastructure On-call＋其他職能日曆成員），依職稱分組。 */
export function groupByJobTitle(day: DutyDay): DutyGroup[] {
  const infra = day.infraOnCall.map((name) => infraPerson(day, name));
  const calendar = day.other.flatMap((event) => event.resolved.map((m) => calendarPerson(m, event)));
  return toGroups([...infra, ...calendar]);
}

/** 多選取聯集；空集合＝全部職能。 */
export function filterGroups(groups: DutyGroup[], selected: ReadonlySet<string>): DutyGroup[] {
  return selected.size ? groups.filter((g) => selected.has(g.key)) : groups;
}

/** 篩選選項：當月有 on-call 的職能，「未設定職能」與「未對應」當月有才出現且排最後。 */
export function filterOptions(days: DutyDay[]): string[] {
  const keys: string[] = [];
  for (const day of days) {
    for (const group of groupByJobTitle(day)) if (!keys.includes(group.key)) keys.push(group.key);
  }
  return sortGroupKeys(keys);
}

/** 「全部職能」與其他選項互斥；取消到一個都不剩時回到全部。 */
export function toggleFilter(current: ReadonlySet<string>, key: string): ReadonlySet<string> {
  if (key === 'all') return new Set();
  const next = new Set(current);
  if (next.has(key)) next.delete(key);
  else next.add(key);
  return next;
}

export function filterTriggerLabel(selected: ReadonlySet<string>): string {
  if (selected.size === 0) return '職能 · 全部';
  if (selected.size === 1) return [...selected][0];
  return `職能 · ${selected.size} 項`;
}

export function filterSummary(selected: ReadonlySet<string>): string {
  return selected.size ? [...selected].join('、') : '所有職能';
}

/* ── 當日詳情 ── */

export interface ShiftRow {
  key: 'early' | 'middle' | 'onCall' | 'off';
  label: string;
  icon: string;
  people: { person: DutyPerson; code?: string }[];
}

export interface DayDetail {
  infraRows: ShiftRow[];
  groups: DutyGroup[];
  /** 有成員命中的原標題，每個事件列一次。 */
  events: { id: string; title: string; htmlLink?: string }[];
  empty: boolean;
}

const MAIN_SHIFT_CODES = ['早', '中'];

export function dayDetail(day: DutyDay, selected: ReadonlySet<string>): DayDetail {
  const match = (p: DutyPerson) => !selected.size || selected.has(p.group);
  const row = (key: ShiftRow['key'], label: string, icon: string, entries: { name: string; code?: string }[]): ShiftRow => ({
    key, label, icon,
    people: entries.map((e) => ({ person: infraPerson(day, e.name), code: e.code })).filter((e) => match(e.person)),
  });
  const off = (day.infraDayDetail ?? []).filter((d) => !MAIN_SHIFT_CODES.includes(d.code));
  let infraRows: ShiftRow[] = [
    row('early', '早班', 'wb_sunny', day.infraEarly.map((name) => ({ name }))),
    row('middle', '中班', 'wb_twilight', day.infraMiddle.map((name) => ({ name }))),
    row('onCall', 'On-call', 'phone_in_talk', day.infraOnCall.map((name) => ({ name }))),
    row('off', '休／假／例會', 'event_busy', off),
  ];
  // 休／假／例會沒有人時不列；有篩選時只留有命中的班別。
  infraRows = infraRows.filter((r) => (r.key === 'off' || selected.size ? r.people.length > 0 : true));

  const members = day.other.flatMap((event) => event.resolved.map((m) => calendarPerson(m, event))).filter(match);
  const hitEvents = new Set(members.map((m) => m.eventId));
  const events = day.other
    .filter((e) => hitEvents.has(e.sourceEventId))
    .map((e) => ({ id: e.sourceEventId, title: e.title, ...(e.htmlLink ? { htmlLink: e.htmlLink } : {}) }));
  const groups = toGroups(members);
  return {
    infraRows,
    groups,
    events,
    empty: infraRows.every((r) => r.people.length === 0) && groups.length === 0,
  };
}

/* ── 月份與日期（Asia/Taipei） ── */

export function taipeiDate(now: Date = new Date()): string {
  return new Date(now.getTime() + TAIPEI_OFFSET_MS).toISOString().slice(0, 10);
}

export function addMonths(month: string, delta: number): string {
  const year = Number(month.slice(0, 4));
  const index = Number(month.slice(5, 7)) - 1 + delta;
  const y = year + Math.floor(index / 12);
  const m = (((index % 12) + 12) % 12) + 1;
  return `${y}-${String(m).padStart(2, '0')}`;
}

export function monthLabel(month: string): string {
  return `${Number(month.slice(0, 4))} 年 ${Number(month.slice(5, 7))} 月`;
}

export function weekdayLabel(date: string): string {
  return WEEKDAYS[new Date(`${date}T00:00:00Z`).getUTCDay()];
}

/** 例如「12/11（週五）」。 */
export function shortDateLabel(date: string): string {
  return `${Number(date.slice(5, 7))}/${Number(date.slice(8, 10))}（${weekdayLabel(date)}）`;
}

export interface CalendarCell {
  date: string;
  day: number;
  inMonth: boolean;
}

/** 7 欄月曆（週一開頭），前後月以填充格補滿整週。 */
export function monthGrid(month: string): CalendarCell[] {
  const first = new Date(`${month}-01T00:00:00Z`);
  const lead = (first.getUTCDay() + 6) % 7;
  const next = new Date(`${addMonths(month, 1)}-01T00:00:00Z`);
  const total = Math.round((next.getTime() - first.getTime()) / 86_400_000);
  const cells: CalendarCell[] = [];
  const count = Math.ceil((lead + total) / 7) * 7;
  for (let i = 0; i < count; i++) {
    const d = new Date(first.getTime() + (i - lead) * 86_400_000);
    const date = d.toISOString().slice(0, 10);
    cells.push({ date, day: d.getUTCDate(), inMonth: date.startsWith(month) });
  }
  return cells;
}

/* ── 同步狀態 ── */

const SYNC_REASON_MESSAGES: Record<string, string> = {
  UNAUTHENTICATED: '登入已過期，請重新登入',
  PERMISSION_DENIED: '只有管理員可以同步',
  INVALID_MONTH: '只能同步 2020 年 1 月至下個月',
  SYNC_SUPERSEDED: '另一個同步程序已接手，請稍後重新整理查看結果。',
  SYNC_IN_PROGRESS: '同步進行中，請稍後再試',
  CALENDAR_NOT_SHARED: '無法讀取 on-call 日曆（日曆未授權）',
  SHEET_NOT_SHARED: '無法讀取班表試算表（試算表未授權）',
  SHEET_UNAVAILABLE: '無法讀取班表試算表，請稍後再試',
  SHEET_TIMEOUT: '讀取班表試算表逾時，請稍後再試',
  SHEET_FORMAT_INVALID: '班表試算表格式無法辨識（找不到 oncall 標頭）',
  CALENDAR_UNAVAILABLE: '無法讀取 on-call 日曆，請稍後再試',
  CALENDAR_TIMEOUT: '讀取 on-call 日曆逾時，請稍後再試',
  CALENDAR_TOO_MANY_PAGES: 'on-call 日曆事件過多，無法在時限內讀完',
  SOURCE_EMPTY: '來源沒有該月資料，未更新既有資料',
};

const SYNC_CODE_MESSAGES: Record<string, string> = {
  unauthenticated: '登入已過期，請重新登入',
  'permission-denied': '只有管理員可以同步',
  'invalid-argument': '只能同步 2020 年 1 月至下個月',
  aborted: '另一個同步程序已接手，請稍後重新整理查看結果。',
  'deadline-exceeded': '等待同步結果逾時，請稍後重新整理確認結果',
};

const hasOwn = (table: Record<string, string>, key: string | undefined): key is string =>
  !!key && Object.prototype.hasOwnProperty.call(table, key);

/** callable 錯誤轉中文：先去掉 `functions/` 前綴，`details.reason` 優先、code 其次。 */
export function syncErrorMessage(error: unknown): string {
  const shape = (error && typeof error === 'object' ? error : {}) as { code?: unknown; details?: { reason?: unknown } };
  const code = typeof shape.code === 'string' ? shape.code.replace(/^functions\//, '') : 'internal';
  const reason = typeof shape.details?.reason === 'string' ? shape.details.reason : undefined;
  if (hasOwn(SYNC_REASON_MESSAGES, reason)) return SYNC_REASON_MESSAGES[reason];
  if (hasOwn(SYNC_CODE_MESSAGES, code)) return SYNC_CODE_MESSAGES[code];
  return `同步失敗（錯誤碼：${reason ?? code}）`;
}

/** `lastAttempt.errorCode` 的說明。 */
export function attemptErrorMessage(errorCode: string | undefined): string {
  if (hasOwn(SYNC_REASON_MESSAGES, errorCode)) return SYNC_REASON_MESSAGES[errorCode];
  return `同步失敗（錯誤碼：${errorCode ?? '未知'}）`;
}

export type PanelStatus = 'notSynced' | 'syncFailed' | 'empty' | 'roster';

/**
 * 今日值班面板：以本月是否曾成功同步判定。
 * - 從未成功：最近嘗試失敗為 syncFailed，否則 notSynced。
 * - 曾成功：早／中／On-call 至少一列有人顯示班表，否則「今日無班表資料」（即使 other 有人）；
 *   最近嘗試失敗另加失敗提示。
 */
export function panelStatus(day: DutyDay | null, state: DutySyncState | null): { status: PanelStatus; failureNotice: boolean } {
  const failed = state?.lastAttempt?.ok === false;
  if (!state?.lastSyncedAt) return { status: failed ? 'syncFailed' : 'notSynced', failureNotice: false };
  const hasPeople = !!day && [day.infraEarly, day.infraMiddle, day.infraOnCall].some((list) => list.length > 0);
  return { status: hasPeople ? 'roster' : 'empty', failureNotice: failed };
}

/** /Duty 同步狀態列的部分成功提示（略過的事件、暱稱衝突、放假日資料缺失）。 */
export function partialWarnings(state: DutySyncState | null, month: string): string[] {
  if (!state?.lastSyncedAt) return [];
  const warnings = [...(state.warnings ?? [])];
  if (state.holidayCalendarAvailable === false) {
    warnings.push(`${month.slice(0, 4)} 年行事曆尚未匯入，該年日期不標放假日`);
  }
  return warnings;
}

import { DutyError } from "./model";

const TAIPEI_OFFSET_MS = 8 * 3_600_000;
const DAY_MS = 86_400_000;
export const MIN_MONTH = "2020-01";

/** Asia/Taipei 沒有日光節約，固定 +08:00。 */
export function taipeiDate(time: number): string {
  return new Date(time + TAIPEI_OFFSET_MS).toISOString().slice(0, 10);
}

export function taipeiMonth(time: number): string {
  return taipeiDate(time).slice(0, 7);
}

export function isValidMonth(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}$/.test(value)) return false;
  const month = Number(value.slice(5, 7));
  return month >= 1 && month <= 12;
}

export function addMonths(month: string, delta: number): string {
  const year = Number(month.slice(0, 4));
  const index = Number(month.slice(5, 7)) - 1 + delta;
  const nextYear = year + Math.floor(index / 12);
  const nextMonth = ((index % 12) + 12) % 12 + 1;
  return `${nextYear}-${String(nextMonth).padStart(2, "0")}`;
}

/** 該月台北 1 日 00:00 的 UTC 毫秒。 */
export function monthStartMillis(month: string): number {
  return Date.parse(`${month}-01T00:00:00+08:00`);
}

/** Calendar `timeMin`／`timeMax`：台北該月 1 日 00:00 至次月 1 日 00:00（RFC3339 UTC）。 */
export function monthRange(month: string): { timeMin: string; timeMax: string } {
  return {
    timeMin: new Date(monthStartMillis(month)).toISOString(),
    timeMax: new Date(monthStartMillis(addMonths(month, 1))).toISOString(),
  };
}

export function daysOfMonth(month: string): string[] {
  const start = Date.parse(`${month}-01T00:00:00Z`);
  const end = Date.parse(`${addMonths(month, 1)}-01T00:00:00Z`);
  const days: string[] = [];
  for (let time = start; time < end; time += DAY_MS) days.push(new Date(time).toISOString().slice(0, 10));
  return days;
}

/** 當天台北 00:00 的 UTC 毫秒。 */
export function dayStartMillis(date: string): number {
  return Date.parse(`${date}T00:00:00+08:00`);
}

/** 試算表名稱，例如 2026-07 → `2026/7_班表`（月份不補零，與既有班表一致）。 */
export function sheetTitle(month: string): string {
  return `${Number(month.slice(0, 4))}/${Number(month.slice(5, 7))}_班表`;
}

/** Sheets 序號日期（1899-12-30 為 0）換算 `YYYY-MM-DD`；非整數日序號回傳 null。 */
export function serialToDate(serial: unknown): string | null {
  if (typeof serial !== "number" || !Number.isFinite(serial)) return null;
  const whole = Math.floor(serial);
  if (whole <= 0) return null;
  return new Date(Date.UTC(1899, 11, 30) + whole * DAY_MS).toISOString().slice(0, 10);
}

/**
 * 手動同步可接受的月份：2020-01 至台北「下個月」。
 */
export function assertSyncableMonth(month: unknown, now: number): asserts month is string {
  const latest = addMonths(taipeiMonth(now), 1);
  if (!isValidMonth(month) || month < MIN_MONTH || month > latest) {
    throw new DutyError("invalid-argument", "INVALID_MONTH", "只能同步 2020 年 1 月至下個月");
  }
}

/** 每月最後 7 天（含最後一天）預同步下個月。 */
export const NEXT_MONTH_PRESYNC_DAYS = 7;

/** 台北日期是否落在該月最後 `NEXT_MONTH_PRESYNC_DAYS` 天。 */
export function isInMonthEndWindow(date: string): boolean {
  const days = daysOfMonth(date.slice(0, 7));
  return days.indexOf(date) >= days.length - NEXT_MONTH_PRESYNC_DAYS;
}

/** 台北日期是否為該月最後一天。 */
export function isLastDayOfMonth(date: string): boolean {
  const days = daysOfMonth(date.slice(0, 7));
  return days[days.length - 1] === date;
}

/** 排程要同步的月份：當月；台北當月最後 7 天另加下個月（016）。 */
export function scheduledMonths(now: number): { current: string; next: string | null } {
  const today = taipeiDate(now);
  const current = today.slice(0, 7);
  return { current, next: isInMonthEndWindow(today) ? addMonths(current, 1) : null };
}

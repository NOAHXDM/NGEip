import { CalendarEvent, parseCalendarEvents } from "./calendar";
import { DutyDayContent, DutyError, SCHEDULE_ACTOR, SyncSummary } from "./model";
import { dayStartMillis, daysOfMonth, scheduledMonths } from "./month";
import { ambiguousNameWarnings, buildDirectory, resolveDay, unmappedNicknames } from "./resolve";
import { parseRosterValues } from "./sheet";
import { Deadline, SheetReadResult } from "./sources";
import { DutyStore, LockHandle } from "./store";

/** 每月從進入流程起（含取鎖、users 與假日讀取）共用的外呼預算。 */
export const MONTH_SOURCE_BUDGET_MS = 90_000;
export const CALENDAR_SOURCE_NAME = "DM";

export interface SyncLogger {
  info(message: string, data?: object): void;
  warn(message: string, data?: object): void;
  error(message: string, data?: object): void;
}

export interface SyncDependencies {
  store: DutyStore;
  sheet: { read(month: string, deadline: Deadline): Promise<SheetReadResult>; sourceUrl(): string };
  calendar: { list(month: string, deadline: Deadline): Promise<CalendarEvent[]> };
  calendarId: string;
  now(): number;
  log: SyncLogger;
}

/**
 * manual：管理員手動同步；current：排程同步當月；next：月底前 7 日排程預同步下個月。
 * 只有 next 遇到「來源尚未建立」時略過，其餘皆依空結果保護視為失敗。
 */
export type SyncMode = "manual" | "current" | "next";
export type SyncResult = ({ result: "synced" } & SyncSummary) | { result: "skipped" };

class SourceNotReady extends Error {}

export function isDayOff(workdays: Record<string, unknown> | null, date: string): boolean | null {
  const value = workdays?.[date];
  // jsmWeeklyReportCalendars.days 的 true 代表「上班日」，與 isDayOff 語意相反。
  return value === false ? true : value === true ? false : null;
}

export function buildMonth(input: {
  month: string;
  sheetValues: unknown;
  events: CalendarEvent[];
  users: Parameters<typeof buildDirectory>[0];
  workdays: Record<string, unknown> | null;
}) {
  const sheet = parseRosterValues(input.sheetValues, input.month);
  if (sheet.days.size === 0) throw new DutyError("failed-precondition", "SOURCE_EMPTY");
  const calendar = parseCalendarEvents(input.events, input.month);
  if (calendar.eventCount === 0) throw new DutyError("failed-precondition", "SOURCE_EMPTY");

  const directory = buildDirectory(input.users);
  const dates = daysOfMonth(input.month);
  const days: DutyDayContent[] = dates.map(date => {
    const sheetDay = sheet.days.get(date);
    const resolved = resolveDay(directory, sheetDay, calendar.entries.filter(e => e.date === date), CALENDAR_SOURCE_NAME);
    return {
      dateMillis: dayStartMillis(date),
      month: input.month,
      isDayOff: isDayOff(input.workdays, date),
      infraEarly: sheetDay?.early ?? [],
      infraMiddle: sheetDay?.middle ?? [],
      infraOnCall: sheetDay?.onCall ?? [],
      infraPeople: resolved.infraPeople,
      infraDayDetail: sheetDay?.detail ?? [],
      other: resolved.other,
    };
  });
  const sheetNames = [...sheet.days.values()].flatMap(d => [...d.onCall, ...d.detail.map(x => x.name)]);
  return {
    days,
    holidayCalendarAvailable: dates.every(date => typeof input.workdays?.[date] === "boolean"),
    unmappedNicknames: unmappedNicknames(days.map(d => d.other)),
    warnings: [
      ...sheet.warnings,
      ...calendar.warnings,
      ...directory.warnings,
      ...ambiguousNameWarnings(directory, sheetNames),
    ],
  };
}

function superseded(): DutyError {
  return new DutyError("aborted", "SYNC_SUPERSEDED", "另一個同步程序已接手，請稍後重新整理查看結果。");
}

/** 兩個 trigger 共用的單月同步流程。 */
export async function runMonthlySync(deps: SyncDependencies, month: string, actor: string, mode: SyncMode): Promise<SyncResult> {
  const startedAt = deps.now();
  const deadline = new Deadline(startedAt + MONTH_SOURCE_BUDGET_MS, deps.now);
  const lock: LockHandle = await deps.store.acquire(month, actor, startedAt);

  let built: ReturnType<typeof buildMonth>;
  try {
    const [users, workdays] = await Promise.all([
      deps.store.loadUsers(),
      deps.store.loadWorkdays(month.slice(0, 4)),
    ]);
    const sheet = await deps.sheet.read(month, deadline);
    if (!sheet.ready) {
      if (mode === "next") throw new SourceNotReady();
      throw new DutyError("failed-precondition", "SOURCE_EMPTY");
    }
    const events = await deps.calendar.list(month, deadline);
    if (mode === "next" && parseCalendarEvents(events, month).eventCount === 0) throw new SourceNotReady();
    built = buildMonth({ month, sheetValues: sheet.values, events, users, workdays });
  } catch (error) {
    const notReady = error instanceof SourceNotReady;
    const errorCode = error instanceof DutyError ? error.reason : "SYNC_FAILED";
    const outcome = await deps.store.finish(lock, notReady
      ? { ok: true, skipped: "SOURCE_NOT_READY" }
      : { ok: false, errorCode });
    if (outcome === "superseded") {
      deps.log.warn("值班同步收尾時鎖已換手，未寫入結果", { component: "duty-roster", month, errorCode });
      throw superseded();
    }
    if (notReady) {
      deps.log.info("下月來源尚未建立，略過預同步", { component: "duty-roster", month });
      return { result: "skipped" };
    }
    deps.log.error("值班同步失敗", { component: "duty-roster", month, actor: actor === SCHEDULE_ACTOR ? actor : "admin", errorCode });
    if (error instanceof DutyError) throw error;
    throw new DutyError("internal", "SYNC_FAILED", "同步失敗");
  }

  const committed = await deps.store.commit(lock, built.days, {
    syncedBy: actor,
    unmappedNicknames: built.unmappedNicknames,
    warnings: built.warnings,
    holidayCalendarAvailable: built.holidayCalendarAvailable,
    sourceSheet: deps.sheet.sourceUrl(),
    sourceCalendarId: deps.calendarId,
  });
  if (committed === "superseded") {
    deps.log.warn("值班同步提交時鎖已換手，放棄寫入", { component: "duty-roster", month });
    throw superseded();
  }
  deps.log.info("值班同步完成", {
    component: "duty-roster", month, added: committed.added, updated: committed.updated,
    unmapped: built.unmappedNicknames.length, warnings: built.warnings.length,
    elapsedMs: deps.now() - startedAt,
  });
  return { result: "synced", ...committed, unmappedNicknames: built.unmappedNicknames, warnings: built.warnings };
}

export interface ScheduledOutcome {
  current: string;
  next: string | null;
  results: Record<string, string>;
}

/**
 * 每日排程：同步當月；台北當月最後 7 天另同步下個月（016）。
 * 只有當月失敗才丟錯觸發重試；撞鎖視為由正在跑的同步負責，不丟錯。
 */
export async function runScheduledSync(deps: SyncDependencies): Promise<ScheduledOutcome> {
  const { current, next } = scheduledMonths(deps.now());
  const results: Record<string, string> = {};
  let currentError: unknown;

  try {
    results[current] = (await runMonthlySync(deps, current, SCHEDULE_ACTOR, "current")).result;
  } catch (error) {
    if (error instanceof DutyError && error.reason === "SYNC_IN_PROGRESS") {
      deps.log.info("當月同步進行中，排程略過", { component: "duty-roster", month: current });
      results[current] = "inProgress";
    } else {
      results[current] = "failed";
      currentError = error;
    }
  }

  if (next) {
    try {
      results[next] = (await runMonthlySync(deps, next, SCHEDULE_ACTOR, "next")).result;
    } catch (error) {
      results[next] = error instanceof DutyError && error.reason === "SYNC_IN_PROGRESS" ? "inProgress" : "failed";
      deps.log.warn("下月預同步未完成", {
        component: "duty-roster", month: next, errorCode: error instanceof DutyError ? error.reason : "SYNC_FAILED",
      });
    }
  }

  if (currentError) throw currentError;
  return { current, next, results };
}

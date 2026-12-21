import { taipeiDate } from "./month";
import { CalendarEntry } from "./model";

/** Calendar API `events.list` 事件中本功能用到的欄位。 */
export interface CalendarEvent {
  id?: unknown;
  status?: unknown;
  summary?: unknown;
  htmlLink?: unknown;
  start?: { dateTime?: unknown; date?: unknown } | null;
}

/** 事件歸屬日：`start.dateTime` 換算台北日期；只有 `start.date`（全天）時直接採用。 */
export function eventDate(event: CalendarEvent): string | null {
  const dateTime = event.start?.dateTime;
  if (typeof dateTime === "string") {
    const time = Date.parse(dateTime);
    return Number.isFinite(time) ? taipeiDate(time) : null;
  }
  const date = event.start?.date;
  return typeof date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : null;
}

/**
 * 標題以半形 `/` 切成一至兩位成員（`Kevin`、`33/Kevin`）；
 * 超過兩人或有空白成員（含空標題、`Kevin/`）時回傳 null。全形 `／` 不視為分隔符。
 */
export function splitTitle(title: string): string[] | null {
  const members = title.split("/").map(part => part.trim());
  return members.length <= 2 && members.every(Boolean) ? members : null;
}

function safeLink(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  try {
    return new URL(value).protocol === "https:" ? value : undefined;
  } catch {
    return undefined;
  }
}

export interface ParsedCalendar {
  entries: CalendarEntry[];
  /** 月內（未取消）事件數，供空結果保護判定。 */
  eventCount: number;
  warnings: string[];
}

/**
 * 只收開始日落在該月、未取消的事件；跨午夜事件只歸屬開始日。
 * 標題不是一至兩人的事件略過並寫入 warnings，不擋整月。
 */
export function parseCalendarEvents(events: readonly CalendarEvent[], month: string): ParsedCalendar {
  const entries: CalendarEntry[] = [];
  const warnings: string[] = [];
  let eventCount = 0;
  for (const event of events) {
    if (event.status === "cancelled") continue;
    const date = eventDate(event);
    if (!date) {
      warnings.push("略過 1 個缺少開始時間的事件");
      continue;
    }
    if (!date.startsWith(`${month}-`)) continue;
    eventCount++;
    const title = typeof event.summary === "string" ? event.summary.trim() : "";
    const members = splitTitle(title);
    if (!members) {
      warnings.push(`略過 ${date} 的事件「${title || "（無標題）"}」：標題不是一至兩人`);
      continue;
    }
    entries.push({
      date,
      title,
      members,
      ...(safeLink(event.htmlLink) ? { htmlLink: safeLink(event.htmlLink) } : {}),
      sourceEventId: typeof event.id === "string" ? event.id : `${date}:${title}`,
    });
  }
  return { entries, eventCount, warnings };
}

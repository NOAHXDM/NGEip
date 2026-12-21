import { GoogleAuth } from "google-auth-library";

import { CalendarEvent } from "./calendar";
import { DutyError } from "./model";
import { monthRange, sheetTitle } from "./month";

export const SHEETS_READONLY_SCOPE = "https://www.googleapis.com/auth/spreadsheets.readonly";
export const CALENDAR_READONLY_SCOPE = "https://www.googleapis.com/auth/calendar.readonly";
export const SOURCE_CALL_LIMIT_MS = 15_000;
export const CALENDAR_MAX_PAGES = 10;

/** 外呼失敗：`status` 為 HTTP 狀態；逾時為 `timeout: true`。 */
export class SourceHttpError extends Error {
  constructor(public readonly status?: number, public readonly timeout = false) {
    super(timeout ? "timeout" : `http ${status ?? "?"}`);
  }
}

/** 可替換的 GET 介面；正式環境以 ADC 取 token，測試以假實作驗證翻頁、逾時與錯誤。 */
export interface GoogleGet {
  get<T>(url: string, params: Record<string, string>, timeoutMs: number): Promise<T>;
}

interface HttpErrorShape {
  name?: unknown;
  code?: unknown;
  status?: unknown;
  response?: { status?: unknown };
}

function toSourceError(error: unknown): SourceHttpError {
  if (error instanceof SourceHttpError) return error;
  const shape = (error && typeof error === "object" ? error : {}) as HttpErrorShape;
  if (shape.name === "AbortError" || shape.name === "TimeoutError" ||
    shape.code === "ETIMEDOUT" || shape.code === "ECONNABORTED") {
    return new SourceHttpError(undefined, true);
  }
  const status = typeof shape.response?.status === "number" ? shape.response.status
    : typeof shape.status === "number" ? shape.status : undefined;
  return new SourceHttpError(status);
}

export class AdcGoogleGet implements GoogleGet {
  private readonly auth = new GoogleAuth({ scopes: [SHEETS_READONLY_SCOPE, CALENDAR_READONLY_SCOPE] });

  async get<T>(url: string, params: Record<string, string>, timeoutMs: number): Promise<T> {
    try {
      const client = await this.auth.getClient();
      const response = await client.request<T>({
        method: "GET",
        url,
        params,
        timeout: timeoutMs,
        signal: AbortSignal.timeout(timeoutMs),
        retryConfig: { retry: 0 },
      });
      return response.data;
    } catch (error) {
      throw toSourceError(error);
    }
  }
}

/** 每月共用截止時間；每次外呼取單次上限與剩餘時間的較小值。 */
export class Deadline {
  constructor(private readonly at: number, private readonly now: () => number) {}
  callTimeout(reason: string): number {
    const remaining = this.at - this.now();
    if (remaining <= 0) throw new DutyError("unavailable", reason, "同步超過時間預算");
    return Math.min(SOURCE_CALL_LIMIT_MS, remaining);
  }
}

function sheetError(error: unknown): DutyError {
  const source = toSourceError(error);
  if (source.status === 403) return new DutyError("failed-precondition", "SHEET_NOT_SHARED");
  if (source.timeout) return new DutyError("unavailable", "SHEET_TIMEOUT");
  return new DutyError("unavailable", "SHEET_UNAVAILABLE");
}

function calendarError(error: unknown): DutyError {
  const source = toSourceError(error);
  if (source.status === 403 || source.status === 404) {
    return new DutyError("failed-precondition", "CALENDAR_NOT_SHARED");
  }
  if (source.timeout) return new DutyError("unavailable", "CALENDAR_TIMEOUT");
  return new DutyError("unavailable", "CALENDAR_UNAVAILABLE");
}

export type SheetReadResult = { ready: false } | { ready: true; values: unknown };

export class SheetSource {
  constructor(private readonly http: GoogleGet, private readonly spreadsheetId: string) {}

  /**
   * 先以 `spreadsheets.get` 確認工作表存在：不存在才算「來源未就緒」；
   * 存在後 `values.get` 的任何錯誤（含 400）一律視為來源錯誤。
   */
  async read(month: string, deadline: Deadline): Promise<SheetReadResult> {
    const base = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(this.spreadsheetId)}`;
    const title = sheetTitle(month);
    let meta: { sheets?: { properties?: { title?: unknown } }[] };
    try {
      meta = await this.http.get(base, { fields: "sheets.properties.title" },
        deadline.callTimeout("SHEET_TIMEOUT"));
    } catch (error) {
      if (error instanceof DutyError) throw error;
      throw sheetError(error);
    }
    const titles = (meta.sheets ?? []).map(sheet => sheet.properties?.title);
    if (!titles.includes(title)) return { ready: false };

    const range = `'${title.replace(/'/g, "''")}'`;
    try {
      const response = await this.http.get<{ values?: unknown }>(
        `${base}/values/${encodeURIComponent(range)}`,
        { valueRenderOption: "UNFORMATTED_VALUE", dateTimeRenderOption: "SERIAL_NUMBER" },
        deadline.callTimeout("SHEET_TIMEOUT"),
      );
      return { ready: true, values: response.values ?? [] };
    } catch (error) {
      if (error instanceof DutyError) throw error;
      throw sheetError(error);
    }
  }

  sourceUrl(): string {
    return `https://docs.google.com/spreadsheets/d/${encodeURIComponent(this.spreadsheetId)}/edit`;
  }
}

export class CalendarSource {
  constructor(private readonly http: GoogleGet, private readonly calendarId: string) {}

  /** 依 nextPageToken 讀完整月；第 10 頁仍有下一頁時放棄整月。 */
  async list(month: string, deadline: Deadline): Promise<CalendarEvent[]> {
    const url = `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(this.calendarId)}/events`;
    const { timeMin, timeMax } = monthRange(month);
    const events: CalendarEvent[] = [];
    let pageToken: string | undefined;
    for (let page = 1; ; page++) {
      let body: { items?: unknown; nextPageToken?: unknown };
      try {
        body = await this.http.get(url, {
          timeMin, timeMax, singleEvents: "true", orderBy: "startTime", maxResults: "250",
          ...(pageToken ? { pageToken } : {}),
        }, deadline.callTimeout("CALENDAR_TIMEOUT"));
      } catch (error) {
        if (error instanceof DutyError) throw error;
        throw calendarError(error);
      }
      if (!Array.isArray(body.items)) throw new DutyError("unavailable", "CALENDAR_UNAVAILABLE");
      events.push(...(body.items as CalendarEvent[]));
      pageToken = typeof body.nextPageToken === "string" && body.nextPageToken ? body.nextPageToken : undefined;
      if (!pageToken) return events;
      if (page >= CALENDAR_MAX_PAGES) throw new DutyError("unavailable", "CALENDAR_TOO_MANY_PAGES");
    }
  }
}

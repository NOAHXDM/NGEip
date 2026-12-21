import type { InfraPerson, ResolvedMember } from "../duty-roster/model";

/** 通知只需要的日文件欄位（`dutyRosterDays/{date}` 讀回後的形狀）。 */
export interface RosterDay {
  date: string;
  isDayOff: boolean | null;
  infraOnCall: string[];
  infraPeople: InfraPerson[];
  other: { resolved: ResolvedMember[] }[];
}

/** 通知名單中的一人：只有顯示文字，不保留 uid 與職能，避免繪圖或說明文字帶出職能。 */
export interface NoticePerson {
  main: string;
  sub?: string;
}

export interface NoticeDay {
  date: string;
  isDayOff: boolean;
  people: NoticePerson[];
}

/** 未送成的原因代碼；只存代碼，不存訊息原文、token 或回應內容。 */
export type NoticeErrorCode =
  | "RENDER_FAILED"
  | "LAYOUT_LIMIT"
  | "NOTICE_FAILED"
  | "TELEGRAM_CONFIG"
  | "TELEGRAM_REJECTED"
  | "TELEGRAM_TIMEOUT"
  | "TELEGRAM_SERVER";

export class NoticeError extends Error {
  constructor(public readonly code: NoticeErrorCode) {
    super(code);
  }
}

/** 通知標題，例如 2027-01 → 「2027 年 1 月 On-call 班表」。 */
export function noticeTitle(month: string): string {
  return `${Number(month.slice(0, 4))} 年 ${Number(month.slice(5, 7))} 月 On-call 班表`;
}

/** 2027-01-05 → 1/5 */
export function shortDate(date: string): string {
  return `${Number(date.slice(5, 7))}/${Number(date.slice(8, 10))}`;
}

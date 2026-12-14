import { addMonths, isLastDayOfMonth } from "../duty-roster/month";
import { changedDates } from "./fingerprint";

/**
 * 對帳，不用狀態機：只依「今天＋有沒有送達紀錄＋指紋差異」推導動作。
 * - 當月：每天都檢查，到月底為止。
 * - 下月：只在本月最後一天檢查（首次通知日）；沒送成時隔天已成為當月，自然以首次格式補送。
 */
export function isNoticeWindow(today: string, month: string): boolean {
  const current = today.slice(0, 7);
  if (month === current) return true;
  return month === addMonths(current, 1) && isLastDayOfMonth(today);
}

export interface SentState {
  sentAt?: unknown;
  sentDays?: Record<string, string>;
}

export type Readiness = { ready: true; fingerprints: Record<string, string> } | { ready: false; errorCode: string };

export type Decision =
  | { action: "skip" }
  | { action: "notReady"; errorCode: string }
  | { action: "initial" }
  | { action: "update"; changed: string[] }
  | { action: "noChange" };

export function decide(today: string, month: string, sent: SentState | null, readiness: Readiness): Decision {
  if (!isNoticeWindow(today, month)) return { action: "skip" };
  if (!readiness.ready) return { action: "notReady", errorCode: readiness.errorCode };
  if (!sent?.sentAt) return { action: "initial" };
  const changed = changedDates(readiness.fingerprints, sent.sentDays, today);
  return changed.length ? { action: "update", changed } : { action: "noChange" };
}

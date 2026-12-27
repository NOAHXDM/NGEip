import { Timestamp } from "firebase-admin/firestore";
import type { FunctionsErrorCode } from "firebase-functions/v2/https";

/**
 * 同步與暱稱流程共用的錯誤：`code` 為 callable 的 HttpsError code，
 * `reason` 為前端查表與 `lastAttempt.errorCode` 使用的穩定代碼。
 * 只保存代碼，不保存例外原文或來源回應，避免洩漏人名、憑證或 URL。
 */
export class DutyError extends Error {
  constructor(
    public readonly code: FunctionsErrorCode,
    public readonly reason: string,
    message = reason,
  ) {
    super(message);
  }
}

interface UserSnapshot {
  exists: boolean;
  get(field: string): unknown;
}

export function isActiveMember(user: UserSnapshot, now = Date.now()): boolean {
  if (!user.exists) return false;
  const exitDate = user.get("exitDate");
  if (exitDate === undefined || exitDate === null || exitDate === "") return true;
  return exitDate instanceof Timestamp && exitDate.toMillis() > now;
}

/**
 * 呼叫者是否為在職管理員：與前端 isAdmin$ 及 Rules isAdmin() 同一授權來源（users/{uid}）。
 * 各 callable 共用，調整角色判斷時只改這裡。
 */
export function isAdminRecord(user: UserSnapshot): boolean {
  return isActiveMember(user) && user.get("role") === "admin";
}

export function requireDuty(
  condition: unknown,
  code: FunctionsErrorCode,
  reason: string,
  message?: string,
): asserts condition {
  if (!condition) throw new DutyError(code, reason, message);
}

export type SyncActor = string; // uid 或 "schedule"
export const SCHEDULE_ACTOR = "schedule";

/** 試算表姓名對 users 的快照；白名單欄位見 plan.md「Firestore 資料模型」。 */
export interface InfraPerson {
  name: string;
  uid?: string;
  jobTitle?: string;
  nickname?: string;
}

export interface ResolvedMember {
  nickname: string;
  uid?: string;
  name?: string;
  jobTitle?: string;
  userNickname?: string;
}

export interface OtherOnCall {
  source: string;
  title: string;
  members: string[];
  resolved: ResolvedMember[];
  htmlLink?: string;
  sourceEventId: string;
}

/** 試算表一天的解析結果（姓名皆為試算表原文）。 */
export interface SheetDay {
  early: string[];
  middle: string[];
  onCall: string[];
  detail: { name: string; code: string }[];
}

/** 日曆一個事件的解析結果（尚未對應人員）。 */
export interface CalendarEntry {
  date: string;
  title: string;
  members: string[];
  htmlLink?: string;
  sourceEventId: string;
}

/** 寫入 `dutyRosterDays/{date}` 的內容（`date` 欄位以毫秒表示，寫入時轉 Timestamp）。 */
export interface DutyDayContent {
  dateMillis: number;
  month: string;
  isDayOff: boolean | null;
  infraEarly: string[];
  infraMiddle: string[];
  infraOnCall: string[];
  infraPeople: InfraPerson[];
  infraDayDetail: { name: string; code: string }[];
  other: OtherOnCall[];
}

export interface SyncSummary {
  added: number;
  updated: number;
  unmappedNicknames: string[];
  warnings: string[];
}

export interface UserRecord {
  uid: string;
  name?: unknown;
  nickname?: unknown;
  jobTitle?: unknown;
  exitDate?: unknown;
  role?: unknown;
}

import { randomUUID } from "node:crypto";
import { FieldValue, Firestore, Timestamp } from "firebase-admin/firestore";

import { DutyDayContent, DutyError, UserRecord } from "./model";

/** 租約大於兩個 trigger 的最長逾時（300 秒）。 */
export const LOCK_LEASE_MS = 6 * 60_000;

export interface LockHandle {
  month: string;
  runId: string;
  actor: string;
}

export interface SuccessState {
  syncedBy: string;
  unmappedNicknames: string[];
  warnings: string[];
  holidayCalendarAvailable: boolean;
  sourceSheet: string;
  sourceCalendarId: string;
}

export type AttemptResult = { ok: false; errorCode: string } | { ok: true; skipped: string };

export interface DutyStore {
  acquire(month: string, actor: string, now: number): Promise<LockHandle>;
  loadUsers(): Promise<UserRecord[]>;
  /** `jsmWeeklyReportCalendars/{year}.days`（true＝上班日）；文件缺失回傳 null。 */
  loadWorkdays(year: string): Promise<Record<string, unknown> | null>;
  commit(lock: LockHandle, days: DutyDayContent[], state: SuccessState): Promise<{ added: number; updated: number } | "superseded">;
  finish(lock: LockHandle, result: AttemptResult): Promise<"ok" | "superseded">;
}

/** 正規化 JSON：物件鍵排序，供日文件內容比對。 */
export function stableStringify(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(",")}]`;
  if (value && typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${stableStringify(v)}`).join(",")}}`;
  }
  return JSON.stringify(value ?? null);
}

/** 寫入 Firestore 的日文件；`date` 為當天台北 00:00。 */
export function dayDocument(content: DutyDayContent): Record<string, unknown> {
  return {
    date: Timestamp.fromMillis(content.dateMillis),
    month: content.month,
    isDayOff: content.isDayOff,
    infraEarly: content.infraEarly,
    infraMiddle: content.infraMiddle,
    infraOnCall: content.infraOnCall,
    infraPeople: content.infraPeople,
    infraDayDetail: content.infraDayDetail,
    other: content.other,
  };
}

/** 既有文件轉回可比對的形式（Timestamp → 毫秒）。 */
export function comparableDay(data: Record<string, unknown>): string {
  const date = data.date instanceof Timestamp ? data.date.toMillis() : data.date;
  return stableStringify({ ...data, date });
}

export function sameDay(existing: Record<string, unknown> | undefined, content: DutyDayContent): boolean {
  if (!existing) return false;
  return comparableDay(existing) === comparableDay(dayDocument(content));
}

export class FirestoreDutyStore implements DutyStore {
  constructor(private readonly db: Firestore) {}

  private lockRef(month: string) { return this.db.doc(`dutySyncLocks/${month}`); }
  private stateRef(month: string) { return this.db.doc(`dutySyncState/${month}`); }
  private dayRef(date: string) { return this.db.doc(`dutyRosterDays/${date}`); }

  async acquire(month: string, actor: string, now: number): Promise<LockHandle> {
    const runId = randomUUID();
    await this.db.runTransaction(async tx => {
      const lock = await tx.get(this.lockRef(month));
      const expiresAt = lock.get("expiresAt");
      if (lock.exists && expiresAt instanceof Timestamp && expiresAt.toMillis() > now) {
        throw new DutyError("failed-precondition", "SYNC_IN_PROGRESS", "同步進行中，請稍後再試");
      }
      tx.set(this.lockRef(month), { runId, actor, expiresAt: Timestamp.fromMillis(now + LOCK_LEASE_MS) });
    });
    return { month, runId, actor };
  }

  async loadUsers(): Promise<UserRecord[]> {
    const snapshot = await this.db.collection("users").select("name", "nickname", "jobTitle", "exitDate").get();
    return snapshot.docs.map(doc => ({ uid: doc.id, ...doc.data() }));
  }

  async loadWorkdays(year: string): Promise<Record<string, unknown> | null> {
    const snapshot = await this.db.doc(`jsmWeeklyReportCalendars/${year}`).get();
    const days = snapshot.get("days");
    return snapshot.exists && days && typeof days === "object" ? days as Record<string, unknown> : null;
  }

  async commit(lock: LockHandle, days: DutyDayContent[], state: SuccessState) {
    return this.db.runTransaction(async tx => {
      const lockDoc = await tx.get(this.lockRef(lock.month));
      if (lockDoc.get("runId") !== lock.runId) return "superseded" as const;
      const existing = days.length ? await tx.getAll(...days.map(day => this.dayRef(dateOf(day)))) : [];
      let added = 0;
      let updated = 0;
      days.forEach((day, index) => {
        const current = existing[index];
        if (!current.exists) added++;
        else if (sameDay(current.data(), day)) return;
        else updated++;
        // set（不 merge）整筆覆寫，來源刪掉的事件自然消失。
        tx.set(this.dayRef(dateOf(day)), dayDocument(day));
      });
      tx.set(this.stateRef(lock.month), {
        lastSyncedAt: FieldValue.serverTimestamp(),
        syncedBy: state.syncedBy,
        added,
        updated,
        unmappedNicknames: state.unmappedNicknames,
        warnings: state.warnings,
        holidayCalendarAvailable: state.holidayCalendarAvailable,
        sourceSheet: state.sourceSheet,
        sourceCalendarId: state.sourceCalendarId,
        lastAttempt: { at: FieldValue.serverTimestamp(), actor: lock.actor, ok: true },
      });
      tx.delete(this.lockRef(lock.month));
      return { added, updated };
    });
  }

  async finish(lock: LockHandle, result: AttemptResult): Promise<"ok" | "superseded"> {
    return this.db.runTransaction(async tx => {
      const lockDoc = await tx.get(this.lockRef(lock.month));
      // 鎖缺失或已換手：不覆寫 lastAttempt、不刪別人的鎖。
      if (lockDoc.get("runId") !== lock.runId) return "superseded" as const;
      tx.set(this.stateRef(lock.month), {
        lastAttempt: { at: FieldValue.serverTimestamp(), actor: lock.actor, ...result },
      }, { mergeFields: ["lastAttempt"] }); // 整個 lastAttempt 取代，不殘留上次的 errorCode
      tx.delete(this.lockRef(lock.month));
      return "ok" as const;
    });
  }
}

function dateOf(day: DutyDayContent): string {
  return new Date(day.dateMillis + 8 * 3_600_000).toISOString().slice(0, 10);
}

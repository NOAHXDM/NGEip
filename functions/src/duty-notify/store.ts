import { FieldValue, Firestore, Timestamp } from "firebase-admin/firestore";
import type { InfraPerson, ResolvedMember } from "../duty-roster/model";
import { SentState } from "./decide";
import { RosterDay } from "./model";

export type AttemptResult = "sent" | "noChange" | "notReady" | "failed";
export interface Attempt {
  result: AttemptResult;
  errorCode?: string;
  unlistedCount?: number;
}

export interface NotifyStore {
  loadDays(month: string): Promise<RosterDay[]>;
  loadSent(month: string): Promise<SentState | null>;
  /** 送達成功：一次寫入送達紀錄與 lastAttempt。 */
  recordSent(month: string, sent: { sentDays: Record<string, string>; messageId: number; attempt: Attempt }): Promise<void>;
  /** 其他結果：只更新 lastAttempt，保留既有 sentDays。 */
  recordAttempt(month: string, attempt: Attempt): Promise<void>;
}

const array = <T>(value: unknown): T[] => (Array.isArray(value) ? value as T[] : []);

/** 只取通知需要的欄位；格式不符的欄位當作空值，不讓單筆髒資料中斷整月。 */
export function rosterDayFromDoc(id: string, data: Record<string, unknown>): RosterDay {
  return {
    date: id,
    isDayOff: typeof data.isDayOff === "boolean" ? data.isDayOff : null,
    infraOnCall: array<unknown>(data.infraOnCall).filter((n): n is string => typeof n === "string"),
    infraPeople: array<InfraPerson>(data.infraPeople).filter(p => p && typeof p.name === "string"),
    other: array<{ resolved?: unknown }>(data.other).map(event => ({
      resolved: array<ResolvedMember>(event?.resolved).filter(m => m && typeof m.nickname === "string"),
    })),
  };
}

function attemptDoc(attempt: Attempt) {
  return {
    at: FieldValue.serverTimestamp(),
    result: attempt.result,
    ...(attempt.errorCode ? { errorCode: attempt.errorCode } : {}),
    ...(attempt.unlistedCount !== undefined ? { unlistedCount: attempt.unlistedCount } : {}),
  };
}

export class FirestoreNotifyStore implements NotifyStore {
  constructor(private readonly db: Firestore) {}

  private stateRef(month: string) { return this.db.doc(`dutyNotifyState/${month}`); }

  async loadDays(month: string): Promise<RosterDay[]> {
    const snapshot = await this.db.collection("dutyRosterDays").where("month", "==", month).get();
    return snapshot.docs.map(doc => rosterDayFromDoc(doc.id, doc.data()));
  }

  async loadSent(month: string): Promise<SentState | null> {
    const snapshot = await this.stateRef(month).get();
    if (!snapshot.exists) return null;
    const sentAt = snapshot.get("sentAt");
    const sentDays = snapshot.get("sentDays");
    return {
      sentAt: sentAt instanceof Timestamp ? sentAt : undefined,
      sentDays: sentDays && typeof sentDays === "object" ? sentDays as Record<string, string> : undefined,
    };
  }

  async recordSent(month: string, sent: { sentDays: Record<string, string>; messageId: number; attempt: Attempt }) {
    // mergeFields：sentDays 與 lastAttempt 整個取代，不殘留上次的日期或 errorCode。
    await this.stateRef(month).set({
      month,
      sentAt: FieldValue.serverTimestamp(),
      sentDays: sent.sentDays,
      sentMessageId: sent.messageId,
      sendCount: FieldValue.increment(1),
      lastAttempt: attemptDoc(sent.attempt),
    }, { mergeFields: ["month", "sentAt", "sentDays", "sentMessageId", "sendCount", "lastAttempt"] });
  }

  async recordAttempt(month: string, attempt: Attempt) {
    await this.stateRef(month).set({ month, lastAttempt: attemptDoc(attempt) }, { mergeFields: ["month", "lastAttempt"] });
  }
}

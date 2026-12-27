import { DocumentReference, FieldValue, Firestore, Timestamp, Transaction } from "firebase-admin/firestore";

import { DutyError, isActiveMember, isAdminRecord, requireDuty } from "./model";
import { checkNicknameInput, isActiveUser, nicknameKey, storedNickname } from "./nickname";

const TELEGRAM_PATTERN = /^[A-Za-z0-9_]{5,32}$/;
const ELIGIBILITY = ["N/A", "WFH2", "WFH4.5"];
const ROLES = ["admin", "user"];

export interface ProfileInput {
  uid: string;
  name: string;
  phone: string;
  birthday: number | null;
  telegramUsername: string;
  remoteWorkEligibility: string;
  remoteWorkRecommender: string[];
  nickname: string;
}

export interface AdvancedInput {
  uid: string;
  jobRank: string;
  jobTitle: string;
  role: "admin" | "user";
  startDate: number | null;
  exitDate: number | null;
}

function invalid(field: string): never {
  throw new DutyError("invalid-argument", "INVALID_INPUT", `欄位格式不正確：${field}`);
}

export function plainObject(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) invalid("request");
  return value as Record<string, unknown>;
}

export function onlyKeys(input: Record<string, unknown>, keys: readonly string[]) {
  for (const key of Object.keys(input)) if (!keys.includes(key)) invalid(key);
}

function uidField(value: unknown, field = "uid"): string {
  if (typeof value !== "string" || !/^[A-Za-z0-9_-]{1,128}$/.test(value)) invalid(field);
  return value;
}

export function text(value: unknown, field: string, max: number, required = false): string {
  if (value === undefined || value === null) {
    if (required) invalid(field);
    return "";
  }
  if (typeof value !== "string") invalid(field);
  const trimmed = value.trim();
  if ((required && !trimmed) || [...trimmed].length > max) invalid(field);
  return trimmed;
}

function millis(value: unknown, field: string): number | null {
  if (value === undefined || value === null || value === "") return null;
  if (typeof value !== "number" || !Number.isFinite(value) || Math.abs(value) > 8.64e15) invalid(field);
  return value;
}

const PROFILE_KEYS = ["uid", "name", "phone", "birthday", "telegramUsername", "remoteWorkEligibility", "remoteWorkRecommender", "nickname"] as const;
const ADVANCED_KEYS = ["uid", "jobRank", "jobTitle", "role", "startDate", "exitDate"] as const;

/** 基本資料欄位白名單與格式（與 users Rules、前端表單一致）。 */
export function parseProfileInput(data: unknown): ProfileInput {
  const input = plainObject(data);
  onlyKeys(input, PROFILE_KEYS);
  const telegram = text(input.telegramUsername, "telegramUsername", 33).replace(/^@/, "");
  if (telegram && !TELEGRAM_PATTERN.test(telegram)) invalid("telegramUsername");
  const eligibility = input.remoteWorkEligibility ?? "N/A";
  if (typeof eligibility !== "string" || !ELIGIBILITY.includes(eligibility)) invalid("remoteWorkEligibility");
  const recommenders = input.remoteWorkRecommender ?? [];
  if (!Array.isArray(recommenders) || recommenders.length > 100) invalid("remoteWorkRecommender");
  const nickname = checkNicknameInput(input.nickname);
  if (!nickname.ok) throw new DutyError("invalid-argument", "INVALID_NICKNAME", "暱稱只能使用文字與數字，1–20 個字");
  return {
    uid: uidField(input.uid),
    name: text(input.name, "name", 50, true),
    phone: text(input.phone, "phone", 50),
    birthday: millis(input.birthday, "birthday"),
    telegramUsername: telegram,
    remoteWorkEligibility: eligibility,
    remoteWorkRecommender: recommenders.map(uid => uidField(uid, "remoteWorkRecommender")),
    nickname: nickname.display,
  };
}

export function parseAdvancedInput(data: unknown): AdvancedInput {
  const input = plainObject(data);
  onlyKeys(input, ADVANCED_KEYS);
  if (typeof input.role !== "string" || !ROLES.includes(input.role)) invalid("role");
  return {
    uid: uidField(input.uid),
    jobRank: text(input.jobRank, "jobRank", 50),
    jobTitle: text(input.jobTitle, "jobTitle", 100),
    role: input.role as "admin" | "user",
    startDate: millis(input.startDate, "startDate"),
    exitDate: millis(input.exitDate, "exitDate"),
  };
}

function timestampOrNull(value: number | null): Timestamp | null {
  return value === null ? null : Timestamp.fromMillis(value);
}

export class NicknameStore {
  constructor(private readonly db: Firestore) {}

  private user(uid: string) { return this.db.doc(`users/${uid}`); }
  private claim(key: string) { return this.db.doc(`dutyNicknameClaims/${key}`); }

  private async requireCaller(tx: Transaction, callerUid: string | undefined, targetUid: string, adminOnly: boolean) {
    requireDuty(callerUid, "unauthenticated", "UNAUTHENTICATED", "登入已過期，請重新登入");
    const caller = await tx.get(this.user(callerUid));
    const allowed = isAdminRecord(caller) || (!adminOnly && callerUid === targetUid && isActiveMember(caller));
    requireDuty(allowed, "permission-denied", "PERMISSION_DENIED", "沒有權限修改此同仁資料");
  }

  /**
   * 取得暱稱鍵：已被其他在職同仁持有時拒絕。保留文件指向的人已離職或已改暱稱時視為過期，可接手。
   * 回傳要寫入的保留內容（同一持有人沿用原 claimedAt）。
   */
  private async claimFor(tx: Transaction, key: string, uid: string, reason: string) {
    const ref = this.claim(key);
    const claim = await tx.get(ref);
    const holder = claim.get("uid");
    if (claim.exists && holder === uid) return { ref, data: null };
    if (claim.exists && typeof holder === "string") {
      const holderDoc = await tx.get(this.user(holder));
      const holderKey = storedNickname(holderDoc.get("nickname"));
      if (holderDoc.exists && isActiveUser(holderDoc.get("exitDate")) && holderKey && nicknameKey(holderKey) === key) {
        throw new DutyError("already-exists", reason, `暱稱已由 ${holderDoc.get("name") ?? "其他同仁"} 使用`);
      }
    }
    return { ref, data: { uid, claimedAt: FieldValue.serverTimestamp() } };
  }

  private async releaseIfOwned(tx: Transaction, key: string, uid: string): Promise<DocumentReference | null> {
    const ref = this.claim(key);
    const claim = await tx.get(ref);
    return claim.exists && claim.get("uid") === uid ? ref : null;
  }

  /** 本人或管理員儲存基本資料；暱稱與基本資料同一交易提交。 */
  async updateProfile(callerUid: string | undefined, input: ProfileInput): Promise<{ nickname: string }> {
    return this.db.runTransaction(async tx => {
      await this.requireCaller(tx, callerUid, input.uid, false);
      const target = await tx.get(this.user(input.uid));
      requireDuty(target.exists, "not-found", "USER_NOT_FOUND", "找不到此同仁");
      const active = isActiveUser(target.get("exitDate"));
      const oldNickname = storedNickname(target.get("nickname"));
      const oldKey = oldNickname ? nicknameKey(oldNickname) : null;
      const newKey = input.nickname ? nicknameKey(input.nickname) : null;

      // 讀取全部完成後才寫入（交易限制）。
      const claim = newKey && active ? await this.claimFor(tx, newKey, input.uid, "NICKNAME_TAKEN") : null;
      const release = oldKey && oldKey !== newKey ? await this.releaseIfOwned(tx, oldKey, input.uid) : null;

      tx.update(this.user(input.uid), {
        name: input.name,
        phone: input.phone,
        birthday: timestampOrNull(input.birthday),
        telegramUsername: input.telegramUsername,
        remoteWorkEligibility: input.remoteWorkEligibility,
        remoteWorkRecommender: input.remoteWorkRecommender,
        nickname: input.nickname ? input.nickname : FieldValue.delete(),
      });
      if (release) tx.delete(release);
      if (claim?.data) tx.set(claim.ref, claim.data);
      return { nickname: input.nickname };
    });
  }

  /** 管理員儲存進階資料；離職釋放暱稱、復職重新取得，衝突時整筆拒絕。 */
  async updateAdvanced(callerUid: string | undefined, input: AdvancedInput): Promise<{ avatarCleared: boolean }> {
    return this.db.runTransaction(async tx => {
      await this.requireCaller(tx, callerUid, input.uid, true);
      const target = await tx.get(this.user(input.uid));
      requireDuty(target.exists, "not-found", "USER_NOT_FOUND", "找不到此同仁");
      const wasActive = isActiveUser(target.get("exitDate"));
      const willBeActive = input.exitDate === null;
      const nickname = storedNickname(target.get("nickname"));
      const key = nickname ? nicknameKey(nickname) : null;

      let claim: Awaited<ReturnType<NicknameStore["claimFor"]>> | null = null;
      let release: DocumentReference | null = null;
      if (key && wasActive && !willBeActive) release = await this.releaseIfOwned(tx, key, input.uid);
      if (key && willBeActive) claim = await this.claimFor(tx, key, input.uid, "REHIRE_NICKNAME_TAKEN");

      const update: Record<string, string | Timestamp | null> = {
        jobRank: input.jobRank,
        jobTitle: input.jobTitle,
        role: input.role,
        startDate: timestampOrNull(input.startDate),
        exitDate: timestampOrNull(input.exitDate),
      };
      // 沿用既有離職流程：清除頭像參照，前端於成功後刪除 Storage 頭像檔。
      if (!willBeActive) update.photoUrl = "";
      tx.update(this.user(input.uid), update);
      if (release) tx.delete(release);
      if (claim?.data) tx.set(claim.ref, claim.data);
      return { avatarCleared: !willBeActive };
    });
  }

  /** 管理員刪除同仁文件，並在同一交易釋放其暱稱。 */
  async deleteUser(callerUid: string | undefined, uid: string): Promise<void> {
    await this.db.runTransaction(async tx => {
      await this.requireCaller(tx, callerUid, uid, true);
      const target = await tx.get(this.user(uid));
      requireDuty(target.exists, "not-found", "USER_NOT_FOUND", "找不到此同仁");
      const nickname = storedNickname(target.get("nickname"));
      const key = nickname ? nicknameKey(nickname) : null;
      const release = key ? await this.releaseIfOwned(tx, key, uid) : null;
      tx.delete(this.user(uid));
      if (release) tx.delete(release);
    });
  }
}

export interface ClaimReport {
  created: string[];
  removed: string[];
  conflicts: { key: string; uids: string[] }[];
  invalid: string[];
}

/**
 * 開放暱稱寫入前的盤點：依在職同仁暱稱建立保留文件、移除過期保留；衝突只回報不處理。
 * `apply` 為 false 時只回報不寫入。
 */
export async function reconcileNicknameClaims(db: Firestore, apply: boolean): Promise<ClaimReport> {
  const [users, claims] = await Promise.all([
    db.collection("users").select("nickname", "exitDate").get(),
    db.collection("dutyNicknameClaims").get(),
  ]);
  const owners = new Map<string, string[]>();
  const invalidUids: string[] = [];
  for (const doc of users.docs) {
    if (!isActiveUser(doc.get("exitDate"))) continue;
    const nickname = storedNickname(doc.get("nickname"));
    if (!nickname) continue;
    const key = nicknameKey(nickname);
    if (!key) { invalidUids.push(doc.id); continue; }
    owners.set(key, [...(owners.get(key) ?? []), doc.id]);
  }
  const report: ClaimReport = { created: [], removed: [], conflicts: [], invalid: invalidUids };
  const existing = new Map(claims.docs.map(doc => [doc.id, doc.get("uid") as unknown]));
  const batch = db.batch();
  for (const [key, uids] of owners) {
    if (uids.length > 1) { report.conflicts.push({ key, uids }); continue; }
    if (existing.get(key) !== uids[0]) {
      report.created.push(key);
      batch.set(db.doc(`dutyNicknameClaims/${key}`), { uid: uids[0], claimedAt: FieldValue.serverTimestamp() });
    }
  }
  for (const key of existing.keys()) {
    if (!owners.has(key)) {
      report.removed.push(key);
      batch.delete(db.doc(`dutyNicknameClaims/${key}`));
    }
  }
  if (apply && (report.created.length || report.removed.length)) await batch.commit();
  return report;
}

import type { Auth } from "firebase-admin/auth";
import { FieldValue, Firestore, Transaction } from "firebase-admin/firestore";

import { DutyError, isAdminRecord, requireDuty } from "../duty-roster/model";
import { isActiveUser } from "../duty-roster/nickname";
import { onlyKeys, plainObject, text } from "../duty-roster/profile";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export interface NewAccount {
  name: string;
  email: string;
}

export function parseNewAccount(data: unknown): NewAccount {
  const input = plainObject(data);
  onlyKeys(input, ["name", "email"]);
  const email = text(input.email, "email", 254, true).toLowerCase();
  requireDuty(EMAIL_PATTERN.test(email), "invalid-argument", "INVALID_INPUT", "欄位格式不正確：email");
  return { name: text(input.name, "name", 50, true), email };
}

function normalizedEmail(value: unknown): string {
  return typeof value === "string" ? value.trim().toLowerCase() : "";
}

function asAccountError(error: unknown): unknown {
  const code = (error as { code?: unknown } | null)?.code;
  if (code === "auth/email-already-exists") {
    return new DutyError("already-exists", "AUTH_EMAIL_EXISTS", "此電子郵件已有登入帳號");
  }
  if (code === "auth/invalid-email") {
    return new DutyError("invalid-argument", "INVALID_INPUT", "欄位格式不正確：email");
  }
  return error;
}

export class AccountCreator {
  constructor(
    private readonly db: Firestore,
    private readonly auth: Pick<Auth, "createUser" | "deleteUser">,
    private readonly log: { error(message: string, data: object): void },
  ) {}

  async create(callerUid: string | undefined, account: NewAccount): Promise<{ uid: string }> {
    await this.db.runTransaction(tx => this.requireCreatable(tx, callerUid, account.email), { readOnly: true });
    const userRef = this.db.collection("users").doc();
    try {
      await this.auth.createUser({ uid: userRef.id, email: account.email });
      await this.db.runTransaction(async tx => {
        await this.requireCreatable(tx, callerUid, account.email);
        tx.create(userRef, {
          email: account.email,
          name: account.name,
          remainingLeaveHours: 0,
          remoteWorkEligibility: "N/A",
          remoteWorkRecommender: [],
          role: "user",
          startDate: FieldValue.serverTimestamp(),
        });
      });
    } catch (error) {
      await this.discard(userRef.id);
      throw asAccountError(error);
    }
    return { uid: userRef.id };
  }

  private async requireCreatable(tx: Transaction, callerUid: string | undefined, email: string): Promise<void> {
    requireDuty(callerUid, "unauthenticated", "UNAUTHENTICATED", "登入已過期，請重新登入");
    const caller = await tx.get(this.db.doc(`users/${callerUid}`));
    requireDuty(isAdminRecord(caller), "permission-denied", "PERMISSION_DENIED", "只有管理員可以新增同仁");
    const maxUsers = (await tx.get(this.db.doc("systemConfig/license"))).get("maxUsers");
    requireDuty(typeof maxUsers === "number", "failed-precondition", "LICENSE_MISSING", "尚未設定使用者人數上限");
    const { docs } = await tx.get(this.db.collection("users").select("email", "exitDate"));
    requireDuty(!docs.some(user => normalizedEmail(user.get("email")) === email),
      "already-exists", "EMAIL_TAKEN", "此電子郵件已有同仁資料");
    requireDuty(docs.filter(user => isActiveUser(user.get("exitDate"))).length < maxUsers,
      "resource-exhausted", "USER_LIMIT_REACHED", "已達使用者人數上限");
  }

  private async discard(uid: string): Promise<void> {
    const results = await Promise.allSettled([this.auth.deleteUser(uid), this.db.doc(`users/${uid}`).delete()]);
    for (const result of results) {
      if (result.status === "fulfilled" || result.reason?.code === "auth/user-not-found") continue;
      this.log.error("新增同仁失敗後的清除未完成", {
        component: "user-account", uid, errorCode: result.reason?.code ?? "UNKNOWN",
      });
    }
  }
}

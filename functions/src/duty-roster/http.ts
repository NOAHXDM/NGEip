import { getApps, initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { logger } from "firebase-functions";
import { defineString } from "firebase-functions/params";
import { CallableRequest, HttpsError, onCall } from "firebase-functions/v2/https";
import { onSchedule } from "firebase-functions/v2/scheduler";

import { DutyError, isAdminRecord, requireDuty } from "./model";
import { assertSyncableMonth } from "./month";
import { NicknameStore, parseAdvancedInput, parseProfileInput } from "./profile";
import { runMonthlySync, runScheduledSync, SyncDependencies } from "./service";
import { AdcGoogleGet, CalendarSource, SheetSource } from "./sources";
import { FirestoreDutyStore } from "./store";

const sheetId = defineString("SHEET_ID", { description: "值班試算表 ID（與首頁今日值班同一本）" });
const calendarId = defineString("DM_CALENDAR_ID", { description: "DM on-call 日曆 ID（需分享給 duty-roster-sync 執行帳號）" });

/** 由 Firebase CLI（部署分析）與執行環境提供的專案 ID；兩者都沒有時回傳 undefined。 */
export function deploymentProjectId(env: NodeJS.ProcessEnv = process.env): string | undefined {
  if (env.GCLOUD_PROJECT) return env.GCLOUD_PROJECT;
  try {
    const config = env.FIREBASE_CONFIG ? JSON.parse(env.FIREBASE_CONFIG) as { projectId?: unknown } : undefined;
    return typeof config?.projectId === "string" && config.projectId ? config.projectId : undefined;
  } catch {
    return undefined;
  }
}

/**
 * 專用 runtime service account 的完整 email。
 * 不可用 `duty-roster-sync@` 簡寫：Firebase CLI 會把 serviceAccount 原樣放進 Cloud Scheduler job 的
 * OIDC 設定，簡寫會讓建立排程失敗（HTTP 400 invalid argument）。取不到專案 ID 時直接拋錯，
 * 讓部署在分析原始碼階段就停下，而不是帶著無效帳號部署到一半才失敗。
 */
export function dutyRuntimeServiceAccount(projectId = deploymentProjectId()): string {
  if (!projectId || !/^[a-z][a-z0-9-]{4,28}[a-z0-9]$/.test(projectId)) {
    throw new Error("duty-roster: 無法取得有效的專案 ID（GCLOUD_PROJECT／FIREBASE_CONFIG），無法組出執行帳號 email");
  }
  return `duty-roster-sync@${projectId}.iam.gserviceaccount.com`;
}
export const DUTY_RUNTIME_SERVICE_ACCOUNT = dutyRuntimeServiceAccount();

function db() {
  if (!getApps().length) initializeApp();
  return getFirestore();
}

function syncDependencies(): SyncDependencies {
  const http = new AdcGoogleGet();
  return {
    store: new FirestoreDutyStore(db()),
    sheet: new SheetSource(http, sheetId.value()),
    calendar: new CalendarSource(http, calendarId.value()),
    calendarId: calendarId.value(),
    now: Date.now,
    log: logger,
  };
}

/** 只回傳錯誤代碼與固定訊息，不外洩例外原文；非預期例外只記錄在伺服器端 log。 */
export function toHttpsError(error: unknown, log: Pick<typeof logger, "error"> = logger): HttpsError {
  if (error instanceof HttpsError) return error;
  if (error instanceof DutyError) return new HttpsError(error.code, error.message, { reason: error.reason });
  log.error("值班 callable 非預期錯誤", {
    component: "duty-roster",
    error: error instanceof Error ? { name: error.name, message: error.message, stack: error.stack } : String(error),
  });
  return new HttpsError("internal", "處理失敗", { reason: "INTERNAL" });
}

async function requireAdmin(uid: string | undefined) {
  requireDuty(uid, "unauthenticated", "UNAUTHENTICATED", "登入已過期，請重新登入");
  // 本人不可改自己的 role（Rules 保證）。
  const user = await db().doc(`users/${uid}`).get();
  requireDuty(isAdminRecord(user), "permission-denied", "PERMISSION_DENIED", "只有管理員可以同步");
}

type Request = Pick<CallableRequest<unknown>, "auth" | "data">;

export function createSyncHandler(getDeps = syncDependencies, authorize = requireAdmin) {
  return async (request: Request) => {
    try {
      await authorize(request.auth?.uid);
      const data = request.data as { month?: unknown } | null;
      requireDuty(data && typeof data === "object" && Object.keys(data).every(k => k === "month"),
        "invalid-argument", "INVALID_MONTH", "只能同步 2020 年 1 月至下個月");
      const deps = getDeps();
      assertSyncableMonth(data.month, deps.now());
      const result = await runMonthlySync(deps, data.month, request.auth!.uid, "manual");
      if (result.result !== "synced") throw new DutyError("internal", "SYNC_FAILED", "同步失敗");
      // 只回傳四個鍵，不含 users 任何欄位。
      return {
        added: result.added,
        updated: result.updated,
        unmappedNicknames: result.unmappedNicknames,
        warnings: result.warnings,
      };
    } catch (error) {
      throw toHttpsError(error);
    }
  };
}

export function createScheduleHandler(getDeps = syncDependencies) {
  return async () => {
    const outcome = await runScheduledSync(getDeps());
    logger.info("值班排程同步結果", { component: "duty-roster", ...outcome });
  };
}

export function createProfileHandler(getStore = () => new NicknameStore(db())) {
  return async (request: Request) => {
    try {
      return await getStore().updateProfile(request.auth?.uid, parseProfileInput(request.data));
    } catch (error) {
      throw toHttpsError(error);
    }
  };
}

export function createAdvancedHandler(getStore = () => new NicknameStore(db())) {
  return async (request: Request) => {
    try {
      return await getStore().updateAdvanced(request.auth?.uid, parseAdvancedInput(request.data));
    } catch (error) {
      throw toHttpsError(error);
    }
  };
}

export function createDeleteUserHandler(getStore = () => new NicknameStore(db())) {
  return async (request: Request) => {
    try {
      const data = request.data as { uid?: unknown } | null;
      requireDuty(data && typeof data.uid === "string" && /^[A-Za-z0-9_-]{1,128}$/.test(data.uid) && Object.keys(data).length === 1,
        "invalid-argument", "INVALID_INPUT", "欄位格式不正確：uid");
      await getStore().deleteUser(request.auth?.uid, data.uid as string);
      return { deleted: true };
    } catch (error) {
      throw toHttpsError(error);
    }
  };
}

/**
 * 只允許本專案 Firebase Hosting 預設網域呼叫（專案目前沒有自訂網域）；Emulator 另允許本機開發來源。
 * 新增自訂網域時須一併加入此清單。
 */
export function dutyCallableOrigins(projectId: string, emulator = process.env.FUNCTIONS_EMULATOR === "true"): Array<string | RegExp> {
  const origins: Array<string | RegExp> = [`https://${projectId}.web.app`, `https://${projectId}.firebaseapp.com`];
  if (emulator) origins.push(/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/);
  return origins;
}

const callableOptions = {
  region: "asia-east1",
  serviceAccount: DUTY_RUNTIME_SERVICE_ACCOUNT,
  cors: dutyCallableOrigins(deploymentProjectId()!),
  maxInstances: 5,
};

export const syncMonthlyDuty = onCall(
  { ...callableOptions, timeoutSeconds: 150, memory: "512MiB" as const },
  createSyncHandler(),
);

export const syncMonthlyDutyDaily = onSchedule({
  schedule: "5 0 * * *",
  timeZone: "Asia/Taipei",
  region: "asia-east1",
  serviceAccount: DUTY_RUNTIME_SERVICE_ACCOUNT,
  timeoutSeconds: 300,
  memory: "512MiB",
  retryCount: 2,
  // 大於 6 分鐘鎖租約，被中斷留下的鎖在重試前一定已過期。
  minBackoffSeconds: 420,
}, createScheduleHandler());

export const updateUserProfile = onCall({ ...callableOptions, timeoutSeconds: 30 }, createProfileHandler());
export const updateUserAdvancedProfile = onCall({ ...callableOptions, timeoutSeconds: 30 }, createAdvancedHandler());
export const deleteUserProfile = onCall({ ...callableOptions, timeoutSeconds: 30 }, createDeleteUserHandler());

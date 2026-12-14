import { DutyError } from "../duty-roster/model";
import { addMonths, daysOfMonth, isLastDayOfMonth, taipeiDate } from "../duty-roster/month";
import { SyncLogger, SyncResult } from "../duty-roster/service";
import { TelegramError } from "../shared/telegram";
import { composeNotice } from "./caption";
import { decide, isNoticeWindow, Readiness } from "./decide";
import { monthFingerprints } from "./fingerprint";
import { renderSvg } from "./image";
import { NoticeError } from "./model";
import { selectMonth } from "./select";
import { Attempt, NotifyStore } from "./store";

export interface NotifyDependencies {
  /** 015 `runMonthlySync` 以排程身分同步該月。 */
  sync(month: string, mode: "current" | "next"): Promise<SyncResult>;
  store: NotifyStore;
  rasterize(svg: string): Uint8Array;
  /** 發送時才建立，設定錯誤（TELEGRAM_CONFIG）歸到該月份的失敗。 */
  telegram(): { sendPhoto(png: Uint8Array, caption: string): Promise<number> };
  jobTitles: readonly string[];
  now(): number;
  log: SyncLogger;
}

export type ReconcileResult = "skip" | "sent" | "noChange" | "notReady" | "failed";
export interface ReconcileOutcome {
  month: string;
  result: ReconcileResult;
  kind?: "initial" | "update";
  errorCode?: string;
  unlistedCount?: number;
}

const COMPONENT = "duty-notify";

/** 同步失敗原因 → 通知錯誤代碼；其他同步正在進行（含被接手）一律記 SYNC_BUSY。 */
export function syncErrorCode(error: unknown): string {
  if (!(error instanceof DutyError)) return "SYNC_FAILED";
  return error.reason === "SYNC_IN_PROGRESS" || error.reason === "SYNC_SUPERSEDED" ? "SYNC_BUSY" : error.reason;
}

/** 台北時間 YYYY/MM/DD HH:mm。 */
export function syncedLabel(time: number): string {
  const iso = new Date(time + 8 * 3_600_000).toISOString();
  return `${iso.slice(0, 10).replaceAll("-", "/")} ${iso.slice(11, 16)}`;
}

function deliveryErrorCode(error: unknown): string {
  if (error instanceof TelegramError || error instanceof NoticeError) return error.code;
  return "NOTICE_FAILED";
}

/**
 * 單一月份的每日檢查：同步 → 讀日文件 → 對帳 → 繪圖 → 發送 → 寫結果。
 * 任何失敗只記錄代碼、不拋錯，隔天 09:00 自然再試。
 */
export async function reconcile(deps: NotifyDependencies, month: string, today: string): Promise<ReconcileOutcome> {
  if (!isNoticeWindow(today, month)) return { month, result: "skip" };
  const sent = await deps.store.loadSent(month);

  let readiness: Readiness;
  let unlistedCount: number | undefined;
  let selection: ReturnType<typeof selectMonth> | undefined;
  let synced = false;
  try {
    const result = await deps.sync(month, month === today.slice(0, 7) ? "current" : "next");
    if (result.result !== "synced") throw new DutyError("failed-precondition", "SOURCE_NOT_READY");
    synced = true;
    const loaded = await deps.store.loadDays(month);
    const present = new Set(loaded.map(day => day.date));
    if (!daysOfMonth(month).every(date => present.has(date))) throw new DutyError("failed-precondition", "INCOMPLETE_MONTH");
    const dates = new Set(daysOfMonth(month));
    selection = selectMonth(loaded.filter(day => dates.has(day.date)).sort((a, b) => a.date.localeCompare(b.date)), deps.jobTitles);
    unlistedCount = selection.unlistedCount;
    if (selection.days.every(day => !day.people.length) && selection.unlistedCount > 0) {
      throw new DutyError("failed-precondition", "UNRESOLVED_EMPTY");
    }
    readiness = { ready: true, fingerprints: monthFingerprints(selection.days) };
  } catch (error) {
    // 同步成功後的非預期錯誤（例如讀日文件失敗）不歸咎來源，記 NOTICE_FAILED。
    const errorCode = synced && !(error instanceof DutyError) ? "NOTICE_FAILED" : syncErrorCode(error);
    readiness = { ready: false, errorCode };
  }

  const decision = decide(today, month, sent, readiness);
  const record = async (attempt: Attempt) => deps.store.recordAttempt(month, attempt);
  switch (decision.action) {
    case "skip":
      return { month, result: "skip" };
    case "notReady":
      await record({ result: "notReady", errorCode: decision.errorCode, unlistedCount });
      deps.log.error("值班通知未就緒，隔天再檢查", { component: COMPONENT, month, errorCode: decision.errorCode, unlistedCount });
      return { month, result: "notReady", errorCode: decision.errorCode, unlistedCount };
    case "noChange":
      await record({ result: "noChange", unlistedCount });
      deps.log.info("值班通知無異動", { component: COMPONENT, month, unlistedCount });
      return { month, result: "noChange", unlistedCount };
  }

  const kind = decision.action;
  const changed = decision.action === "update" ? decision.changed : [];
  const fingerprints = (readiness as Extract<Readiness, { ready: true }>).fingerprints;
  try {
    const composed = composeNotice({
      days: selection!.days, month, today, update: kind === "update", changed, syncedLabel: syncedLabel(deps.now()),
    });
    const png = deps.rasterize(renderSvg(composed.layout));
    const messageId = await deps.telegram().sendPhoto(png, composed.caption);
    const attempt: Attempt = { result: "sent", unlistedCount };
    await deps.store.recordSent(month, { sentDays: fingerprints, messageId, attempt });
    deps.log.info("值班通知已送出", {
      component: COMPONENT, month, kind, changed, expanded: composed.expanded, unlistedCount, messageId,
    });
    return { month, result: "sent", kind, unlistedCount };
  } catch (error) {
    const errorCode = deliveryErrorCode(error);
    await record({ result: "failed", errorCode, unlistedCount });
    deps.log.error("值班通知發送失敗，隔天再試", { component: COMPONENT, month, kind, errorCode });
    return { month, result: "failed", kind, errorCode, unlistedCount };
  }
}

/**
 * 每天 09:00：月底先處理下月（首次通知），再處理當月；兩個月份互不影響。
 * 不拋錯，所以不會觸發排程重試。
 */
export async function runDailyNotice(deps: NotifyDependencies): Promise<ReconcileOutcome[]> {
  const today = taipeiDate(deps.now());
  const current = today.slice(0, 7);
  const months = isLastDayOfMonth(today) ? [addMonths(current, 1), current] : [current];
  const outcomes: ReconcileOutcome[] = [];
  for (const month of months) {
    try {
      outcomes.push(await reconcile(deps, month, today));
    } catch {
      // 讀寫 Firestore 等非預期錯誤：盡力留下紀錄，不影響另一個月份。
      const errorCode = "NOTICE_FAILED";
      await deps.store.recordAttempt(month, { result: "failed", errorCode }).catch(() => undefined);
      deps.log.error("值班通知非預期錯誤，隔天再試", { component: COMPONENT, month, errorCode });
      outcomes.push({ month, result: "failed", errorCode });
    }
  }
  return outcomes;
}

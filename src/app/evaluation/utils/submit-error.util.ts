/**
 * 評鑑表單提交錯誤的分類與訊息映射（issue #51）。
 *
 * 與元件分離以便單元測試。
 *
 * 背景：#42／#50 收緊 Firestore Rules 後，部署採「先 Rules、後 Hosting」，
 * 兩者之間的窗口內舊版前端提交會被新 Rules 以 permission-denied 拒絕。
 * 元件原本直接顯示 err.message，使用者只會看到 SDK 原始英文訊息
 * （Missing or insufficient permissions），不知道重新整理頁面即可解。
 *
 * 分類採結構式判斷（讀取錯誤物件的 code），不使用 instanceof FirebaseError：
 * 與 journey-event.service 的 isPermissionDenied、attachment 的
 * attachmentErrorCode 既有先例一致，且被包裝過的錯誤仍可由 message 辨識。
 */

/** 提交遭 permission-denied 拒絕時顯示的提示（措辭保留「可能」，因也可能是真正的權限問題；#54 起加註重整將清除填寫中內容、可先複製評語留存） */
export const PERMISSION_DENIED_SUBMIT_MESSAGE =
  '權限已被拒絕，可能是頁面版本過舊，請重新整理頁面後再試一次（重新整理將清除目前填寫內容，可先複製評語留存）。';

/** 無法取得可用訊息時的通用提交失敗文字（與元件原有 fallback 相同） */
export const GENERIC_SUBMIT_ERROR_MESSAGE = '提交失敗，請稍後再試。';

function errorCode(error: unknown): string {
  if (typeof error === 'object' && error !== null && 'code' in error) {
    const code = (error as { code?: unknown }).code;
    return typeof code === 'string' ? code : '';
  }
  return '';
}

function errorMessageText(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (typeof error === 'object' && error !== null && 'message' in error) {
    const message = (error as { message?: unknown }).message;
    return typeof message === 'string' ? message : '';
  }
  return '';
}

/**
 * 是否為 Firestore／Firebase 的 permission-denied 錯誤。
 *
 * 辨識方式：
 *  1. code 為 'permission-denied'（FirestoreError 的標準 code）
 *  2. code 為 'firestore/permission-denied'（帶服務前綴的形式）
 *  3. code 缺失時，message 含 'Missing or insufficient permissions'
 *     （錯誤被包裝、code 遺失時的後備；此為英文子字串比對，SDK 訊息改版或
 *     在地化時會失效，屆時退化為原訊息透傳、不會誤判，故 code 始終為主要判斷；
 *     已有其他 code 的錯誤一律以 code 為準，不採 message 比對）
 */
export function isPermissionDeniedError(error: unknown): boolean {
  const code = errorCode(error);
  if (code === 'permission-denied' || code === 'firestore/permission-denied') {
    return true;
  }
  // message 後備僅在 code 缺失時採用：已有其他 code 的錯誤以 code 為準，
  // 避免自訂／第三方錯誤因訊息恰含 SDK 原文而被誤判
  if (code !== '') return false;
  return errorMessageText(error).includes('Missing or insufficient permissions');
}

/** 非 permission-denied 錯誤的訊息：原訊息透傳，無可用訊息時回通用文字 */
function passthroughSubmitErrorMessage(error: unknown): string {
  const message = errorMessageText(error);
  return message ? message : GENERIC_SUBMIT_ERROR_MESSAGE;
}

/**
 * 提交失敗時要顯示給使用者的訊息。
 *
 * - permission-denied → 重新整理提示，不露出 SDK 原始訊息
 * - 其他 Error → 原訊息透傳（service 層驗證錯誤為中文自訂訊息，仰賴此透傳：
 *   評語字數、極端分數說明、未登入、指派不一致／逾期等）
 * - 非 Error 或訊息為空 → 通用文字
 */
export function evaluationSubmitErrorMessage(error: unknown): string {
  if (isPermissionDeniedError(error)) {
    return PERMISSION_DENIED_SUBMIT_MESSAGE;
  }
  return passthroughSubmitErrorMessage(error);
}

/** 一般提交錯誤的 snackBar 顯示時間（與 #51 前元件既有行為相同） */
export const SUBMIT_ERROR_DURATION_MS = 6000;

/**
 * permission-denied 提示的 snackBar 顯示時間（issue #54）。
 * 此提示需要使用者讀完並採取動作（重新整理），故較一般錯誤加長。
 */
export const PERMISSION_DENIED_SUBMIT_DURATION_MS = 10000;

/** 提交錯誤 snackBar 的 action 種類：dismiss 為一般關閉；reload 為點擊後重新整理頁面 */
export type SubmitErrorAction = 'dismiss' | 'reload';

/** 「重新整理」action 的按鈕文字（與 SubmitErrorAction 的 reload 對應，集中定義避免多處字串漂移） */
export const RELOAD_ACTION_LABEL = '重新整理';

/** 「關閉」action 的按鈕文字（與 SubmitErrorAction 的 dismiss 對應） */
export const DISMISS_ACTION_LABEL = '關閉';

/** 提交錯誤 snackBar 的完整呈現設定（訊息、action 與顯示時間），供元件直接套用 */
export interface SubmitErrorPresentation {
  message: string;
  actionLabel: string;
  action: SubmitErrorAction;
  durationMs: number;
}

/**
 * 依錯誤分類回傳 snackBar 呈現設定（issue #54）。
 *
 * - permission-denied → 重新整理提示＋「重新整理」action＋加長顯示（10 秒）。
 *   注意：重新整理會遺失填寫中的分數與評語（無草稿保存）；但遭 Rules 拒絕時
 *   舊頁面本就無法完成提交，內容無論如何都需於重整後重新填寫，且 snackBar
 *   顯示期間頁面內容仍可見、可先複製評語，故不另加確認步驟。
 *   已知限制：permission-denied 也可能是真正的權限不足（週期已截止、指派狀態
 *   已變等），目前無法與「舊版頁面被新 Rules 拒絕」區分，文案以「可能」措辭
 *   因應；日後若有可比對的前端版本資訊，再收斂 reload action 的出現條件。
 * - 其他錯誤 → 原訊息＋「關閉」action＋一般顯示時間（6 秒），行為與既往相同；
 *   不提供重新整理 action，因重整對一般錯誤無助於解題且同樣會遺失輸入。
 */
export function evaluationSubmitErrorPresentation(
  error: unknown,
): SubmitErrorPresentation {
  if (isPermissionDeniedError(error)) {
    return {
      message: PERMISSION_DENIED_SUBMIT_MESSAGE,
      actionLabel: RELOAD_ACTION_LABEL,
      action: 'reload',
      durationMs: PERMISSION_DENIED_SUBMIT_DURATION_MS,
    };
  }
  return {
    // 已確認非 permission-denied，直接走透傳分支，不重複分類判斷
    message: passthroughSubmitErrorMessage(error),
    actionLabel: DISMISS_ACTION_LABEL,
    action: 'dismiss',
    durationMs: SUBMIT_ERROR_DURATION_MS,
  };
}

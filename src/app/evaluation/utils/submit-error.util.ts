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

/** 提交遭 permission-denied 拒絕時顯示的提示（措辭保留「可能」，因也可能是真正的權限問題） */
export const PERMISSION_DENIED_SUBMIT_MESSAGE =
  '權限已被拒絕，可能是頁面版本過舊，請重新整理頁面後再試一次。';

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
  const message = errorMessageText(error);
  return message ? message : GENERIC_SUBMIT_ERROR_MESSAGE;
}

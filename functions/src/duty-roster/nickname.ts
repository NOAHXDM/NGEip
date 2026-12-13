/**
 * 暱稱格式與比對鍵。前端 `src/app/services/nickname.ts` 以同一組規則與測試向量實作，
 * 兩邊不共用程式碼（前後端分開建置），修改時必須同步。
 */
export const NICKNAME_PATTERN = /^[\p{L}\p{N}]{1,20}$/u;

export type NicknameCheck =
  | { ok: true; display: string; key: string }
  | { ok: true; display: ""; key: null }
  | { ok: false; error: "INVALID_NICKNAME" };

/** 由日曆或 users 取得的原文產生比對鍵；無效時回傳 null。 */
export function nicknameKey(value: string): string | null {
  const display = value.trim();
  if (!NICKNAME_PATTERN.test(display)) return null;
  const key = display.normalize("NFKC").toLowerCase();
  return NICKNAME_PATTERN.test(key) ? key : null;
}

/** 使用者輸入：trim 後空字串代表清空；其餘需顯示值與比對鍵都符合字元規則。 */
export function checkNicknameInput(value: unknown): NicknameCheck {
  if (value === null || value === undefined) return { ok: true, display: "", key: null };
  if (typeof value !== "string") return { ok: false, error: "INVALID_NICKNAME" };
  const display = value.trim();
  if (!display) return { ok: true, display: "", key: null };
  const key = nicknameKey(display);
  return key ? { ok: true, display, key } : { ok: false, error: "INVALID_NICKNAME" };
}

/** users 文件上的暱稱（字串且 trim 後非空）。 */
export function storedNickname(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

/** 未填離職日（含舊資料的空字串與 null）即為在職。 */
export function isActiveUser(exitDate: unknown): boolean {
  return !exitDate;
}

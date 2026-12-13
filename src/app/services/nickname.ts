import { AbstractControl, ValidationErrors, ValidatorFn } from '@angular/forms';

/**
 * 暱稱格式與比對鍵。後端 `functions/src/duty-roster/nickname.ts` 以同一組規則與測試向量實作，
 * 兩邊不共用程式碼，修改時必須同步。
 * - 去頭尾空白後 1–20 個字（以 code point 計），只能是各語系文字與數字。
 * - 比對鍵：trim → NFKC → toLowerCase，結果需再次符合同一規則（全形半形、大小寫視為相同）。
 */
export const NICKNAME_PATTERN = /^[\p{L}\p{N}]{1,20}$/u;
export const NICKNAME_HINT = '1–20 個字，只能用文字與數字，不可含空白、符號（含 /）或 emoji';

export function nicknameKey(value: string | null | undefined): string | null {
  const display = (value ?? '').trim();
  if (!NICKNAME_PATTERN.test(display)) return null;
  const key = display.normalize('NFKC').toLowerCase();
  return NICKNAME_PATTERN.test(key) ? key : null;
}

/** 空字串代表清空（未填），視為合法。 */
export function isValidNicknameInput(value: string | null | undefined): boolean {
  const display = (value ?? '').trim();
  return !display || nicknameKey(display) !== null;
}

export interface NicknameHolder {
  uid?: string;
  name?: string;
  nickname?: unknown;
  exitDate?: unknown;
}

/**
 * 在職同仁中（未填離職日、UID 與編輯對象不同）找出同一比對鍵的持有人；
 * 管理員代填也排除被編輯者。伺服器以相同規則作最終判定。
 */
export function findNicknameHolder(
  users: readonly NicknameHolder[],
  value: string | null | undefined,
  targetUid: string | null | undefined,
): NicknameHolder | null {
  const key = nicknameKey(value);
  if (!key) return null;
  return (
    users.find(
      (user) =>
        user.uid !== targetUid &&
        !user.exitDate &&
        typeof user.nickname === 'string' &&
        nicknameKey(user.nickname) === key,
    ) ?? null
  );
}

export function nicknameFormatValidator(): ValidatorFn {
  return (control: AbstractControl): ValidationErrors | null =>
    isValidNicknameInput(control.value) ? null : { nicknameFormat: true };
}

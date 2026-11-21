/**
 * 首頁「同仁」側欄的抽樣規則：
 *  - 排除目前使用者與已離職者（設計稿 home-v10 只列其他同仁）
 *  - 以「當地日期＋目前使用者 UID」為種子做穩定洗牌：
 *    同一天內重新整理名單不跳動，隔天自動輪替；不同使用者看到的組合也不同。
 * 只對已載入的 users 清單重排，不增加 Firestore 讀取。
 */

/** 以 FNV-1a 將字串轉成 32-bit 種子 */
export function hashSeed(text: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

/** mulberry32：小型可重現的偽隨機產生器 */
export function seededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 當地日期鍵 yyyy-MM-dd */
export function localDateKey(date: Date): string {
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export interface SampleableUser {
  uid?: string;
  exitDate?: unknown;
}

export function pickDailyColleagues<T extends SampleableUser>(
  users: readonly T[],
  currentUid: string | undefined,
  count: number,
  today: Date = new Date(),
): T[] {
  // 先依 uid 排序，讓結果不受 Firestore 回傳順序影響。
  const pool = users
    .filter((user) => !user.exitDate && user.uid && user.uid !== currentUid)
    .sort((a, b) => (a.uid! < b.uid! ? -1 : a.uid! > b.uid! ? 1 : 0));
  const random = seededRandom(hashSeed(`${localDateKey(today)}|${currentUid ?? ''}`));
  // Fisher–Yates；只需前 count 個
  const limit = Math.min(count, pool.length);
  for (let i = 0; i < limit; i++) {
    const j = i + Math.floor(random() * (pool.length - i));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool.slice(0, limit);
}

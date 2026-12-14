import { createHash } from "node:crypto";
import { stableStringify } from "../duty-roster/store";
import { NoticeDay } from "./model";
import { cleanText } from "./text";

/**
 * 每日指紋：截斷前完整顯示文字（經 cleanText） `[{main, sub}]` 的正規化 JSON → SHA-256。
 * 名單已由 select 以 uid 去重並排序；uid、職稱、假日、同步時間與未列入人數都不參與雜湊。
 */
export function dayFingerprint(day: NoticeDay): string {
  // 與圖片、說明文字相同的清理後文字：只差空白或控制字元時不算異動。
  const people = day.people.map(p => ({ main: cleanText(p.main), sub: p.sub ? cleanText(p.sub) : null }));
  return createHash("sha256").update(stableStringify(people)).digest("hex");
}

export function monthFingerprints(days: NoticeDay[]): Record<string, string> {
  return Object.fromEntries(days.map(day => [day.date, dayFingerprint(day)]));
}

/** 今天起與群組上次收到的名單不同的日期（排序）。 */
export function changedDates(current: Record<string, string>, sent: Record<string, string> | undefined, today: string): string[] {
  return Object.keys(current)
    .filter(date => date >= today && current[date] !== sent?.[date])
    .sort();
}

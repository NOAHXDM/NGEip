export type MealPeriod = 'week' | 'month' | 'custom';

export interface MealRange {
  start: Date;
  /** 查詢上界（不含），對應 searchByDateRange 的 `<` 條件 */
  endExclusive: Date;
  /** 畫面顯示用的實際起訖（含結束日） */
  label: string;
}

const pad = (n: number) => String(n).padStart(2, '0');
const format = (d: Date) => `${d.getFullYear()}/${pad(d.getMonth() + 1)}/${pad(d.getDate())}`;

/**
 * 計算餐費查詢區間，邊界與原服務一致：週一為每週起點、週日算上週；本月為當月 1 日至下月 1 日。
 * 自訂區間的結束日由使用者選取，視為「含當日」，因此上界為結束日隔天 00:00。
 */
export function mealRange(
  period: MealPeriod,
  now: Date,
  customStart?: Date | null,
  customEnd?: Date | null,
): MealRange | null {
  let start: Date;
  let endExclusive: Date;
  if (period === 'week') {
    const day = now.getDay();
    start = new Date(now.getFullYear(), now.getMonth(), now.getDate() + (day === 0 ? -6 : 1 - day));
    endExclusive = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 7);
  } else if (period === 'month') {
    start = new Date(now.getFullYear(), now.getMonth(), 1);
    endExclusive = new Date(now.getFullYear(), now.getMonth() + 1, 1);
  } else {
    if (!customStart || !customEnd || customEnd < customStart) return null;
    start = new Date(customStart.getFullYear(), customStart.getMonth(), customStart.getDate());
    endExclusive = new Date(customEnd.getFullYear(), customEnd.getMonth(), customEnd.getDate() + 1);
  }
  const lastDay = new Date(endExclusive.getFullYear(), endExclusive.getMonth(), endExclusive.getDate() - 1);
  return { start, endExclusive, label: `${format(start)} – ${format(lastDay)}` };
}

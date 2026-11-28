import { UserMealStats } from '../../../services/meal-subsidy.service';

const WEEKDAYS = ['週日', '週一', '週二', '週三', '週四', '週五', '週六'];

export interface MealYearSummary {
  mealCount: number;
  totalAmount: number;
  /** 平均每餐；沒有餐數時為 null（畫面顯示「—」） */
  averagePerMeal: number | null;
}

/** 年度摘要：平均每餐＝合計 ÷ 餐數，只供顯示。 */
export function summarizeMealYear(stats: readonly Pick<UserMealStats, 'mealCount' | 'totalAmount'>[]): MealYearSummary {
  const mealCount = stats.reduce((sum, s) => sum + (Number(s.mealCount) || 0), 0);
  const totalAmount = stats.reduce((sum, s) => sum + (Number(s.totalAmount) || 0), 0);
  return { mealCount, totalAmount, averagePerMeal: mealCount > 0 ? Math.round(totalAmount / mealCount) : null };
}

/** 2026-11 → 2026/11 */
export function formatYearMonth(yearMonth: string): string {
  return (yearMonth ?? '').replace('-', '/');
}

/** details.date（yyyy-MM-dd）→ { date: '2026/11/03', weekday: '週二' }；格式不符時原樣回傳。 */
export function formatMealDay(dateId: string): { date: string; weekday: string } {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateId ?? '');
  if (!match) return { date: dateId ?? '', weekday: '' };
  const [, y, m, d] = match;
  const day = new Date(Number(y), Number(m) - 1, Number(d)).getDay();
  return { date: `${y}/${m}/${d}`, weekday: WEEKDAYS[day] };
}

/** 明細依日期排序（舊到新），不改動原陣列。 */
export function sortedMealDetails<T extends { date: string }>(details: readonly T[]): T[] {
  return [...(details ?? [])].sort((a, b) => a.date.localeCompare(b.date));
}

import { formatMealDay, formatYearMonth, sortedMealDetails, summarizeMealYear } from './meal-stats-format';

describe('個人餐費統計格式化', () => {
  it('年度摘要計算合計與平均每餐', () => {
    expect(summarizeMealYear([
      { mealCount: 10, totalAmount: 1200 },
      { mealCount: 10, totalAmount: 1250 },
    ])).toEqual({ mealCount: 20, totalAmount: 2450, averagePerMeal: 123 });
  });

  it('沒有餐數時平均為 null，不除以 0', () => {
    expect(summarizeMealYear([])).toEqual({ mealCount: 0, totalAmount: 0, averagePerMeal: null });
  });

  it('月份與日期轉為畫面格式並附星期', () => {
    expect(formatYearMonth('2026-11')).toBe('2026/11');
    expect(formatMealDay('2026-11-03')).toEqual({ date: '2026/11/03', weekday: '週二' });
    expect(formatMealDay('2026-11-22')).toEqual({ date: '2026/11/22', weekday: '週日' });
    expect(formatMealDay('legacy')).toEqual({ date: 'legacy', weekday: '' });
  });

  it('明細依日期排序且不改動原陣列', () => {
    const details = [{ date: '2026-11-10', amount: 1 }, { date: '2026-11-03', amount: 2 }];
    expect(sortedMealDetails(details).map((d) => d.date)).toEqual(['2026-11-03', '2026-11-10']);
    expect(details[0].date).toBe('2026-11-10');
  });
});

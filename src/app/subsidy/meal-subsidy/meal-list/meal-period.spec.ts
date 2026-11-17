import { mealRange } from './meal-period';

describe('mealRange（餐費期間）', () => {
  const tuesday = new Date(2026, 10, 17, 15, 30); // 2026/11/17 週二

  it('本週以週一為起點，上界為下週一', () => {
    const range = mealRange('week', tuesday)!;
    expect(range.start).toEqual(new Date(2026, 10, 16));
    expect(range.endExclusive).toEqual(new Date(2026, 10, 23));
    expect(range.label).toBe('2026/11/16 – 2026/11/22');
  });

  it('週日屬於上一週', () => {
    const sunday = new Date(2026, 10, 22, 9);
    expect(mealRange('week', sunday)!.start).toEqual(new Date(2026, 10, 16));
  });

  it('本月為 1 日到月底，跨年正確', () => {
    expect(mealRange('month', tuesday)!.label).toBe('2026/11/01 – 2026/11/30');
    const dec = mealRange('month', new Date(2026, 11, 5))!;
    expect(dec.endExclusive).toEqual(new Date(2027, 0, 1));
  });

  it('自訂區間包含結束日當天', () => {
    const range = mealRange('custom', tuesday, new Date(2026, 10, 3), new Date(2026, 10, 10, 12))!;
    expect(range.start).toEqual(new Date(2026, 10, 3));
    expect(range.endExclusive).toEqual(new Date(2026, 10, 11));
    expect(range.label).toBe('2026/11/03 – 2026/11/10');
  });

  it('自訂區間未選完整或起訖顛倒時不查詢', () => {
    expect(mealRange('custom', tuesday, new Date(2026, 10, 3), null)).toBeNull();
    expect(mealRange('custom', tuesday, new Date(2026, 10, 10), new Date(2026, 10, 3))).toBeNull();
  });
});

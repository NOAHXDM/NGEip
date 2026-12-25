import { replaceMealDetails } from './meal-stats';

const day = (date: string, amount: number) => ({ date, amount });

describe('replaceMealDetails', () => {
  const current = { totalAmount: 220, mealCount: 2, details: [day('2026-12-01', 100), day('2026-12-02', 120)] };

  it('沒有既有統計時由新增餐點建立', () => {
    expect(replaceMealDetails(undefined, ['2026-12-01'], [day('2026-12-01', 90)]))
      .toEqual({ totalAmount: 90, mealCount: 1, details: [day('2026-12-01', 90)] });
  });

  it('同一天重新儲存時以新金額取代，不重複累加', () => {
    expect(replaceMealDetails(current, ['2026-12-02'], [day('2026-12-02', 150)]))
      .toEqual({ totalAmount: 250, mealCount: 2, details: [day('2026-12-01', 100), day('2026-12-02', 150)] });
  });

  it('被移出當天名單時扣回金額與餐數', () => {
    expect(replaceMealDetails(current, ['2026-12-02'], []))
      .toEqual({ totalAmount: 100, mealCount: 1, details: [day('2026-12-01', 100)] });
  });

  it('同一人同一天的多筆餐點全數計入', () => {
    expect(replaceMealDetails(current, ['2026-12-03'], [day('2026-12-03', 80), day('2026-12-03', 0)]))
      .toEqual(jasmine.objectContaining({ totalAmount: 300, mealCount: 4 }));
  });

  it('沒有明細的歷史累計維持不變，只套用差額', () => {
    expect(replaceMealDetails({ totalAmount: 500, mealCount: 5, details: [] }, ['2026-12-03'], [day('2026-12-03', 80)]))
      .toEqual({ totalAmount: 580, mealCount: 6, details: [day('2026-12-03', 80)] });
  });
});

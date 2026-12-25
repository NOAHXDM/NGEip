import { UserMealStats } from './meal-subsidy.service';

type MealTotals = Pick<UserMealStats, 'totalAmount' | 'mealCount' | 'details'>;
type MealDetails = UserMealStats['details'];

const sumAmount = (details: MealDetails) => details.reduce((sum, detail) => sum + detail.amount, 0);

export function replaceMealDetails(
  current: MealTotals | undefined,
  replacedDateIds: readonly string[],
  added: MealDetails
): MealTotals {
  const { totalAmount, mealCount, details } = current ?? { totalAmount: 0, mealCount: 0, details: [] };
  const removed = details.filter(({ date }) => replacedDateIds.includes(date));
  const kept = details.filter(({ date }) => !replacedDateIds.includes(date));
  return {
    totalAmount: totalAmount - sumAmount(removed) + sumAmount(added),
    mealCount: mealCount - removed.length + added.length,
    details: [...kept, ...added],
  };
}

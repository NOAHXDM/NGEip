import {
  addDays,
  addMonths,
  startOfDay,
  startOfMonth,
  startOfWeek,
  subMonths,
} from 'date-fns';

export interface DateRange {
  readonly start: Date;
  readonly endExclusive: Date;
}

export function dayOf(now: Date): DateRange {
  const start = startOfDay(now);
  return { start, endExclusive: addDays(start, 1) };
}

export function weekOf(now: Date): DateRange {
  const start = startOfWeek(now, { weekStartsOn: 1 });
  return { start, endExclusive: addDays(start, 7) };
}

export function monthOf(now: Date): DateRange {
  const start = startOfMonth(now);
  return { start, endExclusive: addMonths(start, 1) };
}

export function previousMonthOf(now: Date): DateRange {
  return monthOf(subMonths(startOfMonth(now), 1));
}

export function isSameInstant(a: Date, b: Date): boolean {
  return a.getTime() === b.getTime();
}

export function isSameRange(a: DateRange, b: DateRange): boolean {
  return isSameInstant(a.start, b.start) && isSameInstant(a.endExclusive, b.endExclusive);
}

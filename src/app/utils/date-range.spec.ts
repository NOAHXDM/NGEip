import {
  dayOf,
  isSameRange,
  monthOf,
  previousMonthOf,
  weekOf,
} from './date-range';

describe('date-range', () => {
  const at = (y: number, m: number, d: number, h = 0, min = 0) => new Date(y, m - 1, d, h, min);

  it('dayOf：當天 00:00 到隔天 00:00', () => {
    expect(dayOf(at(2026, 12, 31, 23, 59))).toEqual({
      start: at(2026, 12, 31),
      endExclusive: at(2027, 1, 1),
    });
  });

  it('weekOf：週一開頭，週日仍屬於前一週', () => {
    expect(weekOf(at(2026, 12, 20, 12))).toEqual({
      start: at(2026, 12, 14),
      endExclusive: at(2026, 12, 21),
    });
    expect(weekOf(at(2026, 12, 21))).toEqual({
      start: at(2026, 12, 21),
      endExclusive: at(2026, 12, 28),
    });
  });

  it('monthOf：當月 1 日到下月 1 日，跨年正確', () => {
    expect(monthOf(at(2026, 12, 19, 8))).toEqual({
      start: at(2026, 12, 1),
      endExclusive: at(2027, 1, 1),
    });
  });

  it('previousMonthOf：月底大日期不會溢位到同月', () => {
    expect(previousMonthOf(at(2027, 3, 31))).toEqual({
      start: at(2027, 2, 1),
      endExclusive: at(2027, 3, 1),
    });
    expect(previousMonthOf(at(2027, 1, 15))).toEqual({
      start: at(2026, 12, 1),
      endExclusive: at(2027, 1, 1),
    });
  });

  it('isSameRange 以時間值比較，不看物件參照', () => {
    expect(isSameRange(dayOf(at(2026, 12, 19, 1)), dayOf(at(2026, 12, 19, 23)))).toBeTrue();
    expect(isSameRange(dayOf(at(2026, 12, 19, 23, 59)), dayOf(at(2026, 12, 20)))).toBeFalse();
  });
});

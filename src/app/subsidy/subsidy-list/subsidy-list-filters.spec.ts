import { formatDateRangeLabel, toExclusiveEndDate } from './subsidy-list.component';

describe('補助清單篩選工具', () => {
  it('formatDateRangeLabel：不依賴 zh-TW locale data 也能格式化（避免 NG0701 讓畫面中斷）', () => {
    expect(formatDateRangeLabel(new Date(2026, 10, 1), new Date(2026, 10, 30))).toBe('2026/11/01 – 2026/11/30');
  });

  it('toExclusiveEndDate：結束日當天的申請要被包含', () => {
    const end = toExclusiveEndDate(new Date(2026, 10, 30));
    expect(end).toEqual(new Date(2026, 11, 1));
    const lastDayApplication = new Date(2026, 10, 30, 15, 30);
    expect(lastDayApplication < end).toBeTrue();
  });

  it('toExclusiveEndDate：跨年與月底正確進位', () => {
    expect(toExclusiveEndDate(new Date(2026, 11, 31))).toEqual(new Date(2027, 0, 1));
    expect(toExclusiveEndDate(new Date(2028, 1, 28))).toEqual(new Date(2028, 1, 29));
  });
});

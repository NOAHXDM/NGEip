import { FormControl, FormGroup } from '@angular/forms';

import {
  completionRate,
  cyclePeriodValidator,
  endOfDay,
  formatCyclePeriod,
  isDeadlineBeforeStart,
  isStartOutsideYear,
} from './cycle-period.util';

describe('cycle-period.util', () => {
  it('endOfDay：截止日以當天最後一刻儲存，不改變日期', () => {
    const picked = new Date(2026, 11, 15); // Datepicker 回傳 00:00
    const result = endOfDay(picked);
    expect(result.getFullYear()).toBe(2026);
    expect(result.getMonth()).toBe(11);
    expect(result.getDate()).toBe(15);
    expect([result.getHours(), result.getMinutes(), result.getSeconds(), result.getMilliseconds()]).toEqual([23, 59, 59, 999]);
    // 截止日當天下午仍未過期（與 deadline < now 的判斷一致）
    expect(result < new Date(2026, 11, 15, 18, 0)).toBeFalse();
    expect(picked.getHours()).toBe(0); // 不修改原物件
  });

  it('isDeadlineBeforeStart：只比較日期，同一天允許', () => {
    const start = new Date(2026, 6, 1, 15, 0);
    expect(isDeadlineBeforeStart(start, new Date(2026, 5, 30))).toBeTrue();
    expect(isDeadlineBeforeStart(start, new Date(2026, 6, 1))).toBeFalse();
    expect(isDeadlineBeforeStart(start, new Date(2026, 11, 31))).toBeFalse();
    expect(isDeadlineBeforeStart(null, new Date())).toBeFalse();
    expect(isDeadlineBeforeStart(start, null)).toBeFalse();
  });

  it('isStartOutsideYear：開始日需在所選年份', () => {
    expect(isStartOutsideYear(new Date(2025, 11, 31), 2026)).toBeTrue();
    expect(isStartOutsideYear(new Date(2026, 0, 1), 2026)).toBeFalse();
    expect(isStartOutsideYear(null, 2026)).toBeFalse();
    expect(isStartOutsideYear(new Date(2026, 0, 1), null)).toBeFalse();
  });

  it('cyclePeriodValidator：回報反向期間與年份不符', () => {
    const group = new FormGroup(
      {
        year: new FormControl(2026),
        start: new FormControl<Date | null>(new Date(2026, 11, 31)),
        end: new FormControl<Date | null>(new Date(2026, 0, 1)),
      },
      { validators: cyclePeriodValidator({ start: 'start', deadline: 'end', year: 'year' }) },
    );
    expect(group.hasError('deadlineBeforeStart')).toBeTrue();
    expect(group.hasError('startOutsideYear')).toBeFalse();

    group.patchValue({ start: new Date(2025, 6, 1), end: new Date(2026, 0, 1) });
    expect(group.hasError('deadlineBeforeStart')).toBeFalse();
    expect(group.hasError('startOutsideYear')).toBeTrue();

    group.patchValue({ start: new Date(2026, 6, 1), end: new Date(2026, 11, 15) });
    expect(group.errors).toBeNull();
  });

  it('completionRate：避免除以零並四捨五入，上限 100', () => {
    expect(completionRate(0, 0)).toBe(0);
    expect(completionRate(18, 24)).toBe(75);
    expect(completionRate(1, 3)).toBe(33);
    expect(completionRate(5, 4)).toBe(100);
  });

  it('formatCyclePeriod：同年只顯示月日，跨年顯示完整日期', () => {
    expect(formatCyclePeriod(new Date(2026, 6, 1), new Date(2026, 11, 15))).toBe('07/01 — 12/15');
    expect(formatCyclePeriod(new Date(2026, 6, 1), new Date(2027, 0, 5))).toBe('2026/07/01 — 2027/01/05');
  });
});

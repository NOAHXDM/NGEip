/**
 * 考核週期期間的純函式：截止日換算、期間驗證與完成率。
 * 與元件分離以便單元測試。
 */
import { AbstractControl, ValidationErrors, ValidatorFn } from '@angular/forms';

/**
 * 截止日以「當天最後一刻」儲存。
 * Datepicker 回傳當地 00:00；若直接儲存，同仁在截止日當天一開始就無法填寫。
 */
export function endOfDay(date: Date): Date {
  const result = new Date(date);
  result.setHours(23, 59, 59, 999);
  return result;
}

/** 只比較日期（忽略時分秒） */
export function startOfDay(date: Date): Date {
  const result = new Date(date);
  result.setHours(0, 0, 0, 0);
  return result;
}

/** 截止日（以日為單位）不可早於開始日 */
export function isDeadlineBeforeStart(
  startDate: Date | null | undefined,
  deadline: Date | null | undefined,
): boolean {
  if (!startDate || !deadline) return false;
  return startOfDay(deadline).getTime() < startOfDay(startDate).getTime();
}

/** 開始日期需落在所選年份內 */
export function isStartOutsideYear(
  startDate: Date | null | undefined,
  year: number | null | undefined,
): boolean {
  if (!startDate || year == null || Number.isNaN(Number(year))) return false;
  return startDate.getFullYear() !== Number(year);
}

/**
 * 表單層級驗證器：回傳 deadlineBeforeStart／startOutsideYear 兩種 FormGroup 錯誤。
 * 元件再把錯誤同步到截止日與開始日欄位，讓 mat-error 顯示在對應欄位下方。
 */
export function cyclePeriodValidator(
  keys: { start: string; deadline: string; year?: string },
): ValidatorFn {
  return (group: AbstractControl): ValidationErrors | null => {
    const start = group.get(keys.start)?.value as Date | null;
    const deadline = group.get(keys.deadline)?.value as Date | null;
    const year = keys.year ? (group.get(keys.year)?.value as number | null) : null;
    const errors: ValidationErrors = {};
    if (isDeadlineBeforeStart(start, deadline)) errors['deadlineBeforeStart'] = true;
    if (keys.year && isStartOutsideYear(start, year)) errors['startOutsideYear'] = true;
    return Object.keys(errors).length ? errors : null;
  };
}

/** 完成率（整數百分比）；totalAssignments 為 0 時回傳 0 */
export function completionRate(completed: number, total: number): number {
  if (!total) return 0;
  return Math.min(100, Math.round((completed / total) * 100));
}

const pad = (value: number) => String(value).padStart(2, '0');
const monthDay = (date: Date) =>
  `${pad(date.getMonth() + 1)}/${pad(date.getDate())}`;
const fullDate = (date: Date) => `${date.getFullYear()}/${monthDay(date)}`;

/** 期間標籤：同年 MM/dd — MM/dd；跨年 yyyy/MM/dd — yyyy/MM/dd */
export function formatCyclePeriod(start: Date, deadline: Date): string {
  if (start.getFullYear() === deadline.getFullYear()) {
    return `${monthDay(start)} — ${monthDay(deadline)}`;
  }
  return `${fullDate(start)} — ${fullDate(deadline)}`;
}

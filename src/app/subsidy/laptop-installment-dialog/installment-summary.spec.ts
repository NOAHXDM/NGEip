import { calculateLaptopSubsidyPlan } from '../../services/subsidy.service';
import { summarizeInstallments } from './laptop-installment-dialog.component';

describe('summarizeInstallments', () => {
  const plan = calculateLaptopSubsidyPlan(60000); // 補助總額 48,000

  it('尚無記錄時下一期為第 1 期 1,000', () => {
    const summary = summarizeInstallments([], plan);
    expect(summary).toEqual(jasmine.objectContaining({
      recordedCount: 0, recordedAmount: 0, remainingAmount: 48000, ratio: 0,
      nextNumber: 1, nextAmount: 1000, complete: false,
    }));
  });

  it('以實際記錄金額（含自訂）計算已記錄與剩餘', () => {
    const summary = summarizeInstallments([{ amount: 1000 }, { amount: 2500 }], plan);
    expect(summary.recordedAmount).toBe(3500);
    expect(summary.remainingAmount).toBe(44500);
    expect(summary.nextNumber).toBe(3);
    expect(summary.nextAmount).toBe(1000);
    expect(summary.ratio).toBeCloseTo(3500 / 48000);
  });

  it('第 13 期起金額為 1,500', () => {
    const twelve = Array.from({ length: 12 }, () => ({ amount: 1000 }));
    expect(summarizeInstallments(twelve, plan).nextAmount).toBe(1500);
  });

  it('期數達計畫長度即完成，剩餘不為負數', () => {
    const small = calculateLaptopSubsidyPlan(2500); // 2,000 → 兩期
    const summary = summarizeInstallments([{ amount: 1000 }, { amount: 1500 }], small);
    expect(summary.complete).toBeTrue();
    expect(summary.remainingAmount).toBe(0);
    expect(summary.ratio).toBe(1);
  });

  it('補助為 0 時不除以 0', () => {
    const summary = summarizeInstallments([], calculateLaptopSubsidyPlan(0));
    expect(summary.ratio).toBe(0);
    expect(summary.complete).toBeTrue();
  });
});

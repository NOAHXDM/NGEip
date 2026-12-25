import { TestBed } from '@angular/core/testing';
import { Firestore } from '@angular/fire/firestore';
import { of } from 'rxjs';

import {
  calculateLaptopSubsidyPlan,
  countRecordedInstallments,
  hasOutstandingLaptopInstallments,
  SubsidyService,
  SubsidyType,
} from './subsidy.service';
import { AttachmentService } from './attachment.service';
import { ManualClock, provideManualClock } from './testing/manual-clock';

describe('laptop subsidy installments', () => {
  it('keeps an approved laptop application outstanding until every planned installment is recorded', () => {
    const plan = calculateLaptopSubsidyPlan(30000);

    expect(hasOutstandingLaptopInstallments(30000, 0)).toBeTrue();
    expect(
      hasOutstandingLaptopInstallments(
        30000,
        plan.installmentAmounts.length - 1
      )
    ).toBeTrue();
    expect(
      hasOutstandingLaptopInstallments(30000, plan.installmentAmounts.length)
    ).toBeFalse();
  });

  it('does not show applications without a payable laptop subsidy', () => {
    expect(hasOutstandingLaptopInstallments(0, 0)).toBeFalse();
  });
});

describe('由最後幾期推算已記錄筆數', () => {
  const PLAN_LENGTHS = Array.from({ length: 36 }, (_, index) => index + 1);

  function isSettled(numbers: number[], planLength: number) {
    const lastNumbers = numbers.filter((installmentNumber) => installmentNumber >= planLength - 1);
    return countRecordedInstallments(lastNumbers) >= planLength;
  }

  it('依序記錄或任一期被兩人同時記錄時，結清與否都與筆數一致', () => {
    const mismatches: string[] = [];
    for (const planLength of PLAN_LENGTHS) {
      for (let recorded = 0; recorded <= 36; recorded++) {
        for (let duplicatedAt = 1; duplicatedAt <= Math.max(recorded, 1); duplicatedAt++) {
          const numbers = Array.from({ length: recorded }, (_, index) => index + 1)
            .map((position) => position === duplicatedAt && position > 1 ? position - 1 : position);
          if (isSettled(numbers, planLength) !== recorded >= planLength) {
            mismatches.push(`${planLength} 期已記錄 ${recorded} 筆，第 ${duplicatedAt} 筆重號`);
          }
        }
      }
    }
    expect(mismatches).toEqual([]);
  });

  it('三人同時記錄倒數第三期時視為未結清', () => {
    const numbers = [...Array.from({ length: 34 }, (_, index) => index + 1), 34, 34];

    expect(numbers.length).toBe(36);
    expect(isSettled(numbers, 36)).toBeFalse();
  });
});

describe('SubsidyService.getCurrentMonthApplications', () => {
  it('跨日不重查；跨月改查新月份並保留類型篩選', () => {
    TestBed.configureTestingModule({
      providers: [
        provideManualClock(new Date(2026, 10, 30, 23, 50)),
        { provide: Firestore, useValue: {} },
        { provide: AttachmentService, useValue: {} },
      ],
    });
    const service = TestBed.inject(SubsidyService);
    const clock = TestBed.inject(ManualClock);
    const search = spyOn(service, 'searchByTypeAndDate').and.returnValue(of([]));

    const sub = service.getCurrentMonthApplications(SubsidyType.Laptop).subscribe();
    clock.set(new Date(2026, 10, 30, 23, 59));
    clock.set(new Date(2026, 11, 1, 0, 1));

    expect(search.calls.allArgs()).toEqual([
      [SubsidyType.Laptop, new Date(2026, 10, 1), new Date(2026, 11, 1)],
      [SubsidyType.Laptop, new Date(2026, 11, 1), new Date(2027, 0, 1)],
    ]);
    sub.unsubscribe();
  });
});

import { TestBed } from '@angular/core/testing';
import { Firestore } from '@angular/fire/firestore';
import { of } from 'rxjs';

import {
  calculateLaptopSubsidyPlan,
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

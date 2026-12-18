import { TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';

import { MealListComponent } from './meal-list.component';
import { MealSubsidyService } from '../../../services/meal-subsidy.service';
import { UserService } from '../../../services/user.service';
import { ManualClock, provideManualClock } from '../../../services/testing/manual-clock';

describe('MealListComponent 期間隨日期更新', () => {
  function create() {
    const searchByDateRange = jasmine.createSpy('searchByDateRange').and.returnValue(of([]));
    TestBed.configureTestingModule({
      providers: [
        provideManualClock(new Date(2026, 10, 30, 23, 50)),
        provideRouter([]),
        { provide: MealSubsidyService, useValue: { searchByDateRange } },
        { provide: UserService, useValue: { isAdmin$: of(true) } },
        { provide: MatDialog, useValue: {} },
        { provide: MatSnackBar, useValue: {} },
      ],
    });
    const fixture = TestBed.createComponent(MealListComponent);
    fixture.detectChanges();
    return {
      fixture,
      component: fixture.componentInstance,
      clock: TestBed.inject(ManualClock),
      searchByDateRange,
      label: () => (fixture.nativeElement as HTMLElement).querySelector('.range-label')!.textContent!.trim(),
    };
  }

  it('本月：跨日不重查，跨月改查新月份並更新區間標籤', () => {
    const { fixture, clock, searchByDateRange, label } = create();

    clock.set(new Date(2026, 10, 30, 23, 59));
    clock.set(new Date(2026, 11, 1, 0, 1));
    fixture.detectChanges();

    expect(searchByDateRange.calls.allArgs()).toEqual([
      [new Date(2026, 10, 1), new Date(2026, 11, 1)],
      [new Date(2026, 11, 1), new Date(2027, 0, 1)],
    ]);
    expect(label()).toBe('2026/12/01 – 2026/12/31');
  });

  it('自訂區間不隨日期變動；未選完整時不查詢並提示選擇日期', () => {
    const { fixture, component, clock, searchByDateRange } = create();
    component.onPeriodChange('custom');
    fixture.detectChanges();
    searchByDateRange.calls.reset();

    clock.set(new Date(2026, 11, 1, 0, 1));
    fixture.detectChanges();
    expect(searchByDateRange).not.toHaveBeenCalled();
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('請選擇開始與結束日期。');

    component.dateRangeForm.setValue({ start: new Date(2026, 9, 1), end: new Date(2026, 9, 31) });
    clock.set(new Date(2026, 11, 2, 9));
    component.dateRangeForm.setValue({ start: new Date(2026, 9, 1), end: new Date(2026, 9, 31) });
    fixture.detectChanges();
    expect(searchByDateRange.calls.allArgs()).toEqual([[new Date(2026, 9, 1), new Date(2026, 10, 1)]]);
  });
});

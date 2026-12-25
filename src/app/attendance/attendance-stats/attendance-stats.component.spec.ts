import { TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { of } from 'rxjs';

import { AttendanceStatsComponent } from './attendance-stats.component';
import { AttendanceService } from '../../services/attendance.service';
import { AttendanceStatsService } from '../../services/attendance-stats.service';
import { ClientPreferencesService } from '../../services/client-preferences.service';
import { SystemConfigService } from '../../services/system-config.service';
import { TimezoneService } from '../../services/timezone.service';
import { UserService } from '../../services/user.service';
import { ManualClock, provideManualClock } from '../../services/testing/manual-clock';

describe('AttendanceStatsComponent 本期隨月份更新', () => {
  function create({ preference = 'CURRENT', initialSettlementYear = 2026 } = {}) {
    const statsService = {
      getAllMonthsFromYear: AttendanceStatsService.prototype.getAllMonthsFromYear,
      getAttendanceStatsMonthly: jasmine.createSpy('getAttendanceStatsMonthly').and.returnValue(of(null)),
      getAttendanceStatsTemporaryForMonth: jasmine.createSpy('getAttendanceStatsTemporaryForMonth').and.returnValue(of({ stats: [] })),
      getAttendanceStatsTemporary: jasmine.createSpy('getAttendanceStatsTemporary').and.returnValue(of({ stats: [] })),
    };
    TestBed.configureTestingModule({
      providers: [
        provideManualClock(new Date(2026, 10, 30, 23, 50)),
        { provide: ClientPreferencesService, useValue: { getPreference: () => preference, setPreference: () => undefined } },
        { provide: AttendanceService, useValue: { typeList: [] } },
        { provide: AttendanceStatsService, useValue: statsService },
        { provide: UserService, useValue: { isAdmin$: of(false), list$: of([]), namesByUid$: of(new Map()) } },
        { provide: SystemConfigService, useValue: { license$: of({ initialSettlementYear }) } },
        { provide: TimezoneService, useValue: {} },
        { provide: MatSnackBar, useValue: {} },
        { provide: MatDialog, useValue: {} },
      ],
    });
    const component = TestBed.createComponent(AttendanceStatsComponent).componentInstance;
    return { component, clock: TestBed.inject(ManualClock), statsService };
  }

  it('跨月後本期標籤改為新月份，快選清單補上剛結束的月份', () => {
    const { component, clock } = create();
    const options: string[][] = [];
    const sub = component.quickPickOptions$.subscribe((months) => options.push(months));

    expect(component.periodLabel).toBe('2026/11 本期');

    clock.set(new Date(2026, 10, 30, 23, 59));
    clock.set(new Date(2026, 11, 1, 0, 1));

    expect(component.periodLabel).toBe('2026/12 本期');
    expect(options.map((months) => months.at(-1))).toEqual(['2026-10', '2026-11']);
    sub.unsubscribe();
  });

  it('跨月後正在檢視的最舊月份被移出快選清單時，改回本期並重新載入、停用結算', () => {
    const { component, clock, statsService } = create({ preference: '2025-12', initialSettlementYear: 2025 });
    component.ngOnInit();
    const sub = component.quickPickOptions$.subscribe();
    expect(component.quickPickOption).toBe('2025-12');
    expect(component.settlementDisabled()).toBeFalse();

    clock.set(new Date(2026, 11, 1, 0, 1));

    expect(component.quickPickOption).toBe('CURRENT');
    expect(component.settlementDisabled()).toBeTrue();
    expect(component.periodLabel).toBe('2026/12 本期');
    expect(statsService.getAttendanceStatsTemporary).toHaveBeenCalledTimes(1);
    sub.unsubscribe();
  });
});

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
  function create() {
    TestBed.configureTestingModule({
      providers: [
        provideManualClock(new Date(2026, 10, 30, 23, 50)),
        { provide: ClientPreferencesService, useValue: { getPreference: () => 'CURRENT', setPreference: () => undefined } },
        { provide: AttendanceService, useValue: { typeList: [] } },
        {
          provide: AttendanceStatsService,
          useValue: { getAllMonthsFromYear: AttendanceStatsService.prototype.getAllMonthsFromYear },
        },
        { provide: UserService, useValue: { isAdmin$: of(false), list$: of([]) } },
        { provide: SystemConfigService, useValue: { license$: of({ initialSettlementYear: 2026 }) } },
        { provide: TimezoneService, useValue: {} },
        { provide: MatSnackBar, useValue: {} },
        { provide: MatDialog, useValue: {} },
      ],
    });
    const component = TestBed.createComponent(AttendanceStatsComponent).componentInstance;
    return { component, clock: TestBed.inject(ManualClock) };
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
});

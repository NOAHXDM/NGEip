import { TestBed } from '@angular/core/testing';
import { Firestore, Timestamp } from '@angular/fire/firestore';
import { of } from 'rxjs';

import { AttendanceStatsService } from './attendance-stats.service';
import { AttendanceService } from './attendance.service';
import { SystemConfigService } from './system-config.service';
import { User, UserService } from './user.service';
import { ManualClock, provideManualClock } from './testing/manual-clock';

describe('AttendanceStatsService 本期', () => {
  const users = [
    { uid: 'active' },
    { uid: 'left-oct-25', exitDate: Timestamp.fromDate(new Date(2026, 9, 25)) },
  ] as User[];

  let service: AttendanceStatsService;
  let clock: ManualClock;
  let currentMonthSubscriptions: number;

  beforeEach(() => {
    currentMonthSubscriptions = 0;
    TestBed.configureTestingModule({
      providers: [
        provideManualClock(new Date(2026, 11, 20, 9)),
        { provide: Firestore, useValue: {} },
        { provide: SystemConfigService, useValue: { license$: of({ overtimePriorityReplacedByLeave: false }) } },
        {
          provide: UserService,
          useValue: {
            list$: of(users),
            filterUsersWithinExitWindow: UserService.prototype.filterUsersWithinExitWindow,
          },
        },
        {
          provide: AttendanceService,
          useValue: {
            typeList: [],
            get currentMonth$() {
              currentMonthSubscriptions++;
              return of([]);
            },
          },
        },
      ],
    });
    service = TestBed.inject(AttendanceStatsService);
    clock = TestBed.inject(ManualClock);
  });

  it('離職過濾基準日隨日期前進，且不因此重新查詢出勤紀錄', () => {
    const shown: string[][] = [];
    const sub = service
      .getAttendanceStatsTemporary()
      .subscribe(({ stats }) => shown.push(stats.map((s) => s.userId)));

    clock.set(new Date(2026, 11, 26, 0, 1));

    expect(shown).toEqual([['active', 'left-oct-25'], ['active']]);
    expect(currentMonthSubscriptions).toBe(1);
    sub.unsubscribe();
  });

  it('getAllMonthsFromYear 以傳入的今天決定最後一個已結束月份', () => {
    expect(service.getAllMonthsFromYear(2026, new Date(2027, 0, 1)).slice(-2)).toEqual([
      '2026-11',
      '2026-12',
    ]);
    expect(service.getAllMonthsFromYear(2026, new Date(2026, 11, 31)).at(-1)).toBe('2026-11');
  });
});

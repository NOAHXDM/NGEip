import { TestBed } from '@angular/core/testing';
import { Firestore, Timestamp } from '@angular/fire/firestore';
import { firstValueFrom, Observable, of, Subject, throwError } from 'rxjs';

import { AttendanceStatsService } from './attendance-stats.service';
import { AttendanceLog, AttendanceService, AttendanceType } from './attendance.service';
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

describe('AttendanceStatsService 過去月份', () => {
  const { SickLeave, PersonalLeave, Overtime } = AttendanceType;
  const typeList = [SickLeave, PersonalLeave, Overtime].map((value) => ({ value }));

  function createService({
    userIds = [] as string[],
    logs = [] as Partial<AttendanceLog>[],
    serverLogs$ = of([]) as Observable<Partial<AttendanceLog>[]>,
  } = {}) {
    TestBed.configureTestingModule({
      providers: [
        provideManualClock(new Date(2026, 11, 20, 9)),
        { provide: Firestore, useValue: {} },
        {
          provide: SystemConfigService,
          useValue: { license$: of({ overtimePriorityReplacedByLeave: [2, 4] }) },
        },
        {
          provide: UserService,
          useValue: {
            list$: of(userIds.map((uid) => ({ uid }))),
            filterUsersWithinExitWindow: UserService.prototype.filterUsersWithinExitWindow,
          },
        },
        { provide: AttendanceService, useValue: { typeList, search: () => of(logs), searchFromServer: () => serverLogs$ } },
      ],
    });
    return TestBed.inject(AttendanceStatsService);
  }

  it('結算文件不存在時，快取與伺服器先後回報不存在只通知一次', () => {
    const service = createService();
    const settlementDoc = new Subject<any>();
    service._fn.doc = jasmine.createSpy('doc').and.returnValue({});
    service._fn.docData = jasmine.createSpy('docData').and.returnValue(settlementDoc);
    const emitted: (string[] | null)[] = [];
    const sub = service
      .getAttendanceStatsMonthly('2026-11')
      .subscribe((summary) => emitted.push(summary && summary.stats.map((stat) => stat.userId)));
    const settled = (userId: string) => ({ lastUpdated: null, stats: [{ userId, attendances: [] }] });

    settlementDoc.next(undefined);
    settlementDoc.next(undefined);
    expect(emitted).toEqual([null]);

    settlementDoc.next(settled('a'));
    settlementDoc.next(settled('b'));
    settlementDoc.next(undefined);
    expect(emitted).toEqual([null, ['a'], ['b'], null]);
    sub.unsubscribe();
  });

  it('依使用者與類型加總已核准時數，並以可抵銷的加班沖抵事假', async () => {
    const log = (
      userId: string,
      type: AttendanceType,
      hours: number,
      extra: Partial<AttendanceLog> = {},
    ): Partial<AttendanceLog> => ({ userId, type, hours, status: 'approved', ...extra });
    const service = createService({
      userIds: ['more-leave', 'more-overtime', 'no-logs'],
      logs: [
        log('more-leave', PersonalLeave, 8),
        log('more-overtime', Overtime, 6, { reasonPriority: 4 }),
        log('more-leave', Overtime, 3, { reasonPriority: 2 }),
        log('more-leave', Overtime, 5, { reasonPriority: 1 }),
        log('more-overtime', PersonalLeave, 2),
        log('more-leave', SickLeave, 1.5),
        log('more-leave', SickLeave, 2),
        log('more-leave', PersonalLeave, 4, { status: 'pending' }),
        log('more-overtime', SickLeave, 4, { status: 'rejected' }),
        log('left', SickLeave, 8),
      ],
    });

    const { stats } = await firstValueFrom(service.getAttendanceStatsTemporaryForMonth('2026-11'));

    expect(stats.map((stat) => ({ ...stat }))).toEqual([
      { userId: 'more-leave', SickLeave: 3.5, _PersonalLeave: 8, PersonalLeave: 5, _Overtime: 8, Overtime: 5 },
      { userId: 'more-overtime', SickLeave: 0, _PersonalLeave: 2, PersonalLeave: 0, _Overtime: 6, Overtime: 4 },
      { userId: 'no-logs', SickLeave: 0, PersonalLeave: 0, Overtime: 0 },
    ]);
  });

  describe('結算', () => {
    const sickLeave = { userId: 'a', type: SickLeave, hours: 8, status: 'approved' as const };

    function settle(serverLogs$: Observable<Partial<AttendanceLog>[]>) {
      const service = createService({ userIds: ['a'], logs: [sickLeave], serverLogs$ });
      service._fn.doc = jasmine.createSpy('doc').and.returnValue({});
      const setDoc = jasmine.createSpy('setDoc').and.resolveTo();
      service._fn.setDoc = setDoc;
      return { setDoc, settled: firstValueFrom(service.updateAttendanceStatsMonthly('2026-11')) };
    }

    it('只以伺服器回傳的紀錄計算並寫入一次', async () => {
      const { setDoc, settled } = settle(of([sickLeave, sickLeave]));
      await settled;

      expect(setDoc).toHaveBeenCalledTimes(1);
      const { stats } = setDoc.calls.mostRecent().args[1];
      expect(stats[0].attendances[0]).toEqual({ type: SickLeave, hours: 16, offset: 0 });
    });

    it('讀取伺服器失敗時回報錯誤且不寫入', async () => {
      const { setDoc, settled } = settle(throwError(() => new Error('unavailable')));

      await expectAsync(settled).toBeRejectedWithError('unavailable');
      expect(setDoc).not.toHaveBeenCalled();
    });
  });

  it('每筆紀錄的讀取次數不隨人數增加', async () => {
    let userIdReads = 0;
    const userIds = Array.from({ length: 50 }, (_, index) => `user${index}`);
    const logs = userIds.map((userId) => ({
      get userId() {
        userIdReads++;
        return userId;
      },
      type: SickLeave,
      status: 'approved' as const,
      hours: 1,
    }));

    const { stats } = await firstValueFrom(
      createService({ userIds, logs }).getAttendanceStatsTemporaryForMonth('2026-11'),
    );

    expect(stats.every((stat) => stat['SickLeave'] === 1)).toBeTrue();
    expect(userIdReads).toBeLessThanOrEqual(logs.length * 2);
  });
});

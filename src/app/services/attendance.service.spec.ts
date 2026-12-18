import { TestBed } from '@angular/core/testing';
import { Firestore } from '@angular/fire/firestore';
import { Subject } from 'rxjs';

import { AttendanceService, RELATIVE_RANGE_LISTENER_GRACE_MS } from './attendance.service';
import { AttachmentService } from './attachment.service';
import { TimezoneService } from './timezone.service';
import { ManualClock, provideManualClock } from './testing/manual-clock';

describe('AttendanceService 相對日期區間', () => {
  let service: AttendanceService;
  let clock: ManualClock;
  let queries: { start: Date; end: Date; results: Subject<unknown[]> }[];

  beforeEach(() => {
    jasmine.clock().install();
    TestBed.configureTestingModule({
      providers: [
        provideManualClock(new Date(2026, 11, 31, 23, 50)),
        { provide: Firestore, useValue: {} },
        { provide: AttachmentService, useValue: {} },
        { provide: TimezoneService, useValue: {} },
      ],
    });
    service = TestBed.inject(AttendanceService);
    clock = TestBed.inject(ManualClock);
    queries = [];
    spyOn(service, 'search').and.callFake((start: Date, end: Date) => {
      const results = new Subject<unknown[]>();
      queries.push({ start, end, results });
      return results as never;
    });
  });

  afterEach(() => jasmine.clock().uninstall());

  const ranges = () => queries.map(({ start, end }) => [start, end]);

  it('今天：同一天內時間前進不重查，跨過午夜改查新的一天並退訂舊查詢', () => {
    const sub = service.currentDay$.subscribe();
    clock.set(new Date(2026, 11, 31, 23, 59));
    expect(ranges()).toEqual([[new Date(2026, 11, 31), new Date(2027, 0, 1)]]);

    clock.set(new Date(2027, 0, 1, 0, 1));
    expect(ranges()).toEqual([
      [new Date(2026, 11, 31), new Date(2027, 0, 1)],
      [new Date(2027, 0, 1), new Date(2027, 0, 2)],
    ]);
    expect(queries[0].results.observed).toBeFalse();
    expect(queries[1].results.observed).toBeTrue();
    sub.unsubscribe();
  });

  it('本週：週內跨日不重查，跨到下週一才重查', () => {
    clock.set(new Date(2026, 11, 26, 23, 50));
    const sub = service.currentWeek$.subscribe();
    clock.set(new Date(2026, 11, 27, 12));
    clock.set(new Date(2026, 11, 28, 0, 1));
    expect(ranges()).toEqual([
      [new Date(2026, 11, 21), new Date(2026, 11, 28)],
      [new Date(2026, 11, 28), new Date(2027, 0, 4)],
    ]);
    sub.unsubscribe();
  });

  it('本月、上個月：跨日不重查，跨月才重查', () => {
    const month = service.currentMonth$.subscribe();
    const previous = service.previousMonth$.subscribe();
    clock.set(new Date(2026, 11, 31, 23, 59));
    clock.set(new Date(2027, 0, 1, 0, 1));
    expect(ranges()).toEqual([
      [new Date(2026, 11, 1), new Date(2027, 0, 1)],
      [new Date(2026, 10, 1), new Date(2026, 11, 1)],
      [new Date(2027, 0, 1), new Date(2027, 1, 1)],
      [new Date(2026, 11, 1), new Date(2027, 0, 1)],
    ]);
    month.unsubscribe();
    previous.unsubscribe();
  });

  it('多個訂閱共用同一個查詢；全部退訂後經過寬限時間才關閉 Firestore 監聽', () => {
    const first = service.currentDay$.subscribe();
    const second = service.currentDay$.subscribe();
    expect(queries.length).toBe(1);

    first.unsubscribe();
    second.unsubscribe();
    jasmine.clock().tick(RELATIVE_RANGE_LISTENER_GRACE_MS - 1);
    expect(queries[0].results.observed).toBeTrue();

    jasmine.clock().tick(1);
    expect(queries[0].results.observed).toBeFalse();
  });

  it('寬限時間內切回頁面沿用既有監聽，立即取得上次結果且不重讀', () => {
    const seen: unknown[][] = [];
    const leave = service.currentDay$.subscribe();
    queries[0].results.next(['今天的紀錄']);
    leave.unsubscribe();
    jasmine.clock().tick(RELATIVE_RANGE_LISTENER_GRACE_MS - 1);

    const back = service.currentDay$.subscribe((rows) => seen.push(rows));

    expect(queries.length).toBe(1);
    expect(seen).toEqual([['今天的紀錄']]);
    back.unsubscribe();
  });

  it('超過寬限時間後重新訂閱，以當下日期查詢且不重播舊日期的結果', () => {
    const seen: unknown[][] = [];
    const leave = service.currentDay$.subscribe();
    queries[0].results.next(['前一天的紀錄']);
    leave.unsubscribe();
    jasmine.clock().tick(RELATIVE_RANGE_LISTENER_GRACE_MS);
    clock.set(new Date(2027, 0, 1, 9));

    const sub = service.currentDay$.subscribe((rows) => seen.push(rows));
    queries[1].results.next(['新的一天']);

    expect(queries[1].start).toEqual(new Date(2027, 0, 1));
    expect(seen).toEqual([['新的一天']]);
    sub.unsubscribe();
  });
});

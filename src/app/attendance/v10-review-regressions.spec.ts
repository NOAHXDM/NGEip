import { signal } from '@angular/core';
import { Subject } from 'rxjs';
import { AttendanceStatsComponent } from './attendance-stats/attendance-stats.component';
import { AttendanceListComponent } from './attendance-list/attendance-list.component';
import { UserListComponent } from '../user-list/user-list.component';

describe('v10 review regressions', () => {
  it('retains the chosen direction when changing colleague sort columns', () => {
    const sort = {active: 'name', direction: 'desc', sortChange: {emit: jasmine.createSpy()}};
    UserListComponent.prototype.changeSort.call({sort} as any, 'startDate', 'desc');
    expect(sort.sortChange.emit).toHaveBeenCalledWith({active: 'startDate', direction: 'desc'});
    expect(sort.direction).toBe('desc');
  });

  it('prevents duplicate settlement, reports failure and allows retry', () => {
    const request = new Subject<void>();
    const state = {
      settling: signal(false), settlementDisabled: signal(false), quickPickOption: '2026-10',
      attendanceStatsService: {updateAttendanceStatsMonthly: jasmine.createSpy().and.returnValue(request)},
      openSnackBar: jasmine.createSpy(),
    };
    const settle = () => AttendanceStatsComponent.prototype.settlement.call(state as any);
    settle(); settle();
    expect(state.attendanceStatsService.updateAttendanceStatsMonthly).toHaveBeenCalledTimes(1);
    expect(state.settling()).toBeTrue();
    request.error(new Error('offline'));
    expect(state.settling()).toBeFalse();
    expect(state.openSnackBar).toHaveBeenCalledWith('結算失敗，請稍後再試。');
    state.settlementDisabled.set(true);
    settle();
    expect(state.attendanceStatsService.updateAttendanceStatsMonthly).toHaveBeenCalledTimes(1);
  });

  it('shows concrete dates for every shortcut and preserves custom dates', () => {
    jasmine.clock().install();
    try {
      jasmine.clock().mockDate(new Date(2026, 10, 17, 12));
      const get = Object.getOwnPropertyDescriptor(AttendanceListComponent.prototype, 'dateSummary')!.get!;
      const periodRange = (AttendanceListComponent.prototype as any).periodRange;
      const state = {dateRangeForm: {value: {start: null, end: null}}, logsSearchOption: '0', periodRange};
      for (const [option, start, end] of [['0','2026/11/17','2026/11/17'],['1','2026/11/16','2026/11/22'],['2','2026/11/1','2026/11/30'],['3','2026/10/1','2026/10/31']]) {
        state.logsSearchOption = option;
        expect(get.call(state)).toBe(`${start} — ${end}`);
      }
      expect(get.call({periodRange,logsSearchOption:'4',dateRangeForm:{value:{start:new Date(2026,9,3),end:new Date(2026,9,5)}}})).toBe('2026/10/3 — 2026/10/5');
    } finally { jasmine.clock().uninstall(); }
  });
});

describe('v10 月統計 P2／P3 修正', () => {
  it('只有抵銷後數值不同時才顯示抵銷前', () => {
    const offset = AttendanceStatsComponent.prototype.offsetBefore;
    expect(offset({ PersonalLeave: 4, _PersonalLeave: 8 }, 'PersonalLeave')).toBe(8);
    expect(offset({ PersonalLeave: 4, _PersonalLeave: 4 }, 'PersonalLeave')).toBeNull();
    expect(offset({ AnnualLeave: 4, _AnnualLeave: 8 }, 'AnnualLeave')).toBeNull();
  });

  it('結算前先確認，取消不結算、確認才結算', () => {
    const cancelled = new Subject<boolean>();
    const confirmed = new Subject<boolean>();
    const state = {
      settling: signal(false), settlementDisabled: signal(false), periodLabel: '2026/10',
      dialog: { open: jasmine.createSpy().and.returnValues(
        { afterClosed: () => cancelled }, { afterClosed: () => confirmed }) },
      settlement: jasmine.createSpy('settlement'),
    };
    AttendanceStatsComponent.prototype.confirmSettlement.call(state as any);
    expect(state.dialog.open.calls.mostRecent().args[1].data).toEqual({ period: '2026/10' });
    cancelled.next(false);
    expect(state.settlement).not.toHaveBeenCalled();
    AttendanceStatsComponent.prototype.confirmSettlement.call(state as any);
    confirmed.next(true);
    expect(state.settlement).toHaveBeenCalledTimes(1);
    state.settlementDisabled.set(true);
    AttendanceStatsComponent.prototype.confirmSettlement.call(state as any);
    expect(state.dialog.open).toHaveBeenCalledTimes(2);
  });
});

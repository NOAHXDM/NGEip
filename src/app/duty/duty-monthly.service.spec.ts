import { TestBed } from '@angular/core/testing';
import { Firestore } from '@angular/fire/firestore';
import { Functions } from '@angular/fire/functions';

import { DutyMonthlyService, SYNC_CALL_TIMEOUT_MS } from './duty-monthly.service';

function snapshot(id: string, data: object | null) {
  return { id, exists: () => data !== null, data: () => data };
}

describe('DutyMonthlyService', () => {
  let service: DutyMonthlyService;
  let getDocs: jasmine.Spy;
  let getDoc: jasmine.Spy;
  let where: jasmine.Spy;
  let callable: jasmine.Spy;
  let httpsCallable: jasmine.Spy;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        DutyMonthlyService,
        { provide: Firestore, useValue: {} },
        { provide: Functions, useValue: {} },
      ],
    });
    service = TestBed.inject(DutyMonthlyService);
    where = jasmine.createSpy('where').and.callFake((...args: unknown[]) => ({ where: args }));
    getDocs = jasmine.createSpy('getDocs').and.resolveTo({
      docs: [snapshot('2026-12-02', { month: '2026-12' }), snapshot('2026-12-01', { month: '2026-12' })],
    });
    getDoc = jasmine.createSpy('getDoc').and.callFake(async (ref: { path: string }) =>
      ref.path.startsWith('dutySyncState') ? snapshot('2026-12', { syncedBy: 'schedule' }) : snapshot('2026-12-11', null),
    );
    callable = jasmine.createSpy('callable').and.resolveTo({ data: { added: 1, updated: 2, unmappedNicknames: [], warnings: [] } });
    httpsCallable = jasmine.createSpy('httpsCallable').and.returnValue(callable);
    Object.assign(service._fn, {
      collection: (_: unknown, name: string) => ({ name }),
      doc: (_: unknown, ...segments: string[]) => ({ path: segments.join('/') }),
      query: (...args: unknown[]) => ({ query: args }),
      where,
      getDocs,
      getDoc,
      httpsCallable,
    });
  });

  it('以 month 單欄位查詢一次性讀取日文件，並行讀月狀態；依日期排序', async () => {
    const month = await service.getMonth('2026-12');
    expect(where).toHaveBeenCalledOnceWith('month', '==', '2026-12');
    expect(month.days.map((d) => d.id)).toEqual(['2026-12-01', '2026-12-02']);
    expect(month.state).toEqual({ syncedBy: 'schedule' });
    expect(getDoc.calls.mostRecent().args[0]).toEqual({ path: 'dutySyncState/2026-12' });
  });

  it('切月快取：同月份只讀一次，invalidate 後重讀；讀取失敗不留快取', async () => {
    await service.getMonth('2026-12');
    await service.getMonth('2026-12');
    expect(getDocs).toHaveBeenCalledTimes(1);
    service.invalidate('2026-12');
    await service.getMonth('2026-12');
    expect(getDocs).toHaveBeenCalledTimes(2);

    getDocs.and.rejectWith(new Error('offline'));
    await expectAsync(service.getMonth('2027-01')).toBeRejected();
    getDocs.and.resolveTo({ docs: [] });
    await expectAsync(service.getMonth('2027-01')).toBeResolved();
  });

  it('今日值班：並行讀取當天日文件與當月狀態', async () => {
    const result = await service.getDay('2026-12-11');
    const paths = getDoc.calls.allArgs().map((args) => args[0].path);
    expect(paths).toEqual(['dutyRosterDays/2026-12-11', 'dutySyncState/2026-12']);
    expect(result.day).toBeNull();
    expect(result.state).toEqual({ syncedBy: 'schedule' });
  });

  it('同步呼叫 syncMonthlyDuty（165 秒），成功後清除該月快取', async () => {
    await service.getMonth('2026-12');
    const result = await service.sync('2026-12');
    expect(httpsCallable).toHaveBeenCalledWith(jasmine.anything(), 'syncMonthlyDuty', { timeout: SYNC_CALL_TIMEOUT_MS });
    expect(SYNC_CALL_TIMEOUT_MS).toBe(165_000);
    expect(callable).toHaveBeenCalledOnceWith({ month: '2026-12' });
    expect(result.updated).toBe(2);
    await service.getMonth('2026-12');
    expect(getDocs).toHaveBeenCalledTimes(2);
  });
});

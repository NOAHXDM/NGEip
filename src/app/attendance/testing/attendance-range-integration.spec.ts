import { TestBed } from '@angular/core/testing';
import { Firestore, Timestamp, doc, setDoc } from '@angular/fire/firestore';
import { RulesTestEnvironment, initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { Observable, firstValueFrom, timeout } from 'rxjs';

import { AttachmentService } from '../../services/attachment.service';
import { AttendanceService } from '../../services/attendance.service';
import { TimezoneService } from '../../services/timezone.service';
import { provideManualClock } from '../../services/testing/manual-clock';
import { firestoreEmulatorAddress } from '../../testing/firestore-emulator-address';

const enabled = (globalThis.window?.__karma__?.config?.args ?? []).includes('mealIntegration');
const describeWithEmulator = enabled ? describe : xdescribe;

describeWithEmulator('出勤申請期間查詢（Firestore Emulator）', () => {
  let env: RulesTestEnvironment;
  let service: AttendanceService;
  let timezone: TimezoneService;

  beforeAll(async () => {
    const browserGlobal = globalThis as unknown as { process?: { env?: Record<string, string> } };
    browserGlobal.process ??= {};
    browserGlobal.process.env ??= {};
    const rules = await (await fetch('/firestore.rules')).text();
    env = await initializeTestEnvironment({
      projectId: 'demo-meal-subsidy',
      firestore: { ...firestoreEmulatorAddress(), rules },
    });
  });

  afterAll(() => env?.cleanup());

  beforeEach(async () => {
    await env.clearFirestore();
    await env.withSecurityRulesDisabled(async (context) => {
      await setDoc(doc(context.firestore() as unknown as Firestore, 'users/member'), { role: 'user' });
    });
    TestBed.configureTestingModule({
      providers: [
        provideManualClock(new Date(2026, 7, 11, 10)),
        { provide: Firestore, useValue: env.authenticatedContext('member').firestore() },
        { provide: AttachmentService, useValue: {} },
      ],
    });
    timezone = TestBed.inject(TimezoneService);
    timezone.clientTimezone = 'Asia/Taipei';
    service = TestBed.inject(AttendanceService);
  });

  function seed(logs: Record<string, [Date, Date]>) {
    return env.withSecurityRulesDisabled(async (context) => {
      const db = context.firestore() as unknown as Firestore;
      await Promise.all(Object.entries(logs).map(([id, [start, end]]) => setDoc(doc(db, 'attendanceLogs', id), {
        startDateTime: Timestamp.fromMillis(timezone.convertTimestampByClientTimezone(start).toMillis()),
        endDateTime: Timestamp.fromMillis(timezone.convertTimestampByClientTimezone(end).toMillis()),
      })));
    });
  }

  const listedIds = async (source: Observable<unknown[]>) =>
    (await firstValueFrom(source.pipe(timeout(8000)))).map((log) => (log as { id: string }).id).sort();

  it('列出所有與期間重疊或結束於期間起點的申請，不列期間外的申請', async () => {
    const before = new Date(2026, 7, 10, 9);
    const start = new Date(2026, 7, 11);
    const inside = new Date(2026, 7, 11, 9);
    const end = new Date(2026, 7, 12);
    const after = new Date(2026, 7, 12, 9);
    const oneHourAfter = (date: Date) => new Date(+date + 3_600_000);
    const listed: Record<string, [Date, Date]> = {
      '期間前→起點': [before, start],
      '期間前→期間內': [before, inside],
      '期間前→終點': [before, end],
      '期間前→期間後': [before, after],
      '起點→起點': [start, start],
      '起點→期間內': [start, inside],
      '起點→終點': [start, end],
      '起點→期間後': [start, after],
      '期間內→期間內': [inside, oneHourAfter(inside)],
      '期間內→終點': [inside, end],
      '期間內→期間後': [inside, after],
    };
    await seed({
      ...listed,
      '期間前→期間前': [before, oneHourAfter(before)],
      '終點→終點': [end, end],
      '終點→期間後': [end, after],
      '期間後→期間後': [after, oneHourAfter(after)],
    });

    expect(await listedIds(service.search(start, end))).toEqual(Object.keys(listed).sort());
  });

  it('整日連假的最後一天與最後一週，在今天、本週與自訂範圍都列出', async () => {
    await seed({
      '結束於今天午夜': [new Date(2026, 7, 10), new Date(2026, 7, 12)],
      '結束於週日午夜': [new Date(2026, 7, 7, 9), new Date(2026, 7, 17)],
    });
    const both = ['結束於今天午夜', '結束於週日午夜'].sort();

    expect(await listedIds(service.currentDay$)).toEqual(both);
    expect(await listedIds(service.currentWeek$)).toEqual(both);
    expect(await listedIds(service.getTimeFilter(new Date(2026, 7, 11), new Date(2026, 7, 11)))).toEqual(both);
    expect(await listedIds(service.getTimeFilter(new Date(2026, 7, 11), new Date(2026, 7, 16)))).toEqual(both);
  });
});

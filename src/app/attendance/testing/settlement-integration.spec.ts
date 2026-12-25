import { TestBed } from '@angular/core/testing';
import { Auth } from '@angular/fire/auth';
import { Firestore, Timestamp, disableNetwork, doc, enableNetwork, getDocFromServer, setDoc } from '@angular/fire/firestore';
import { RulesTestEnvironment, initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { Observable, Subscription, filter, firstValueFrom, timeout } from 'rxjs';

import { AttachmentService } from '../../services/attachment.service';
import { AttendanceStatsService } from '../../services/attendance-stats.service';
import { AttendanceService, AttendanceType } from '../../services/attendance.service';
import { StorageService } from '../../services/storage.service';
import { SystemConfigService } from '../../services/system-config.service';
import { provideManualClock } from '../../services/testing/manual-clock';
import { TimezoneService } from '../../services/timezone.service';
import { UserService } from '../../services/user.service';
import { firestoreEmulatorAddress } from '../../testing/firestore-emulator-address';

const enabled = (globalThis.window?.__karma__?.config?.args ?? []).includes('mealIntegration');
const describeWithEmulator = enabled ? describe : xdescribe;

describeWithEmulator('重新結算過去月份（Firestore Emulator）', () => {
  let env: RulesTestEnvironment;
  let rules: string;
  let firestore: Firestore;
  let timezone: TimezoneService;
  let openQueries: Subscription;

  beforeAll(async () => {
    const browserGlobal = globalThis as unknown as { process?: { env?: Record<string, string> } };
    browserGlobal.process ??= {};
    browserGlobal.process.env ??= {};
    rules = await (await fetch('/firestore.rules')).text();
  });

  beforeEach(async () => {
    env = await initializeTestEnvironment({
      projectId: 'demo-meal-subsidy',
      firestore: { ...firestoreEmulatorAddress(), rules },
    });
    await env.clearFirestore();
    firestore = env.authenticatedContext('admin').firestore() as unknown as Firestore;
    openQueries = new Subscription();
    TestBed.configureTestingModule({
      providers: [
        provideManualClock(new Date(2026, 11, 20, 9)),
        { provide: Firestore, useValue: firestore },
        {
          provide: Auth,
          useValue: {
            onAuthStateChanged: (next: (user: { uid: string }) => void) => {
              next({ uid: 'admin' });
              return () => undefined;
            },
          },
        },
        { provide: AttachmentService, useValue: {} },
        { provide: StorageService, useValue: {} },
      ],
    });
    timezone = TestBed.inject(TimezoneService);
    timezone.clientTimezone = 'Asia/Taipei';

    const workdays = [2, 3, 4, 5, 6, 9, 10, 11, 12, 13];
    await seed({
      'systemConfig/license': { overtimePriorityReplacedByLeave: [], initialSettlementYear: 2026 },
      'users/admin': { name: '管理員', role: 'admin', startDate: Timestamp.fromDate(new Date(2020, 0, 1)) },
      'users/member': { name: '同仁', role: 'user', startDate: Timestamp.fromDate(new Date(2021, 0, 1)) },
      'attendanceLogs/crossMonth': sickLeave(new Date(2026, 10, 30, 14), new Date(2026, 11, 1, 14)),
      ...Object.fromEntries(workdays.map((day) => [
        `attendanceLogs/november${day}`,
        sickLeave(new Date(2026, 10, day, 9), new Date(2026, 10, day, 18)),
      ])),
      'attendanceStats/2026-11': { lastUpdated: Timestamp.now(), stats: previousStats },
    });
    await openPageWithDecemberList();
  });

  afterEach(async () => {
    openQueries.unsubscribe();
    TestBed.resetTestingModule();
    await env.cleanup();
  });

  const previousStats = [{ userId: 'member', attendances: [{ type: AttendanceType.SickLeave, hours: 80, offset: 0 }] }];

  const sickLeave = (start: Date, end: Date) => ({
    userId: 'member',
    type: AttendanceType.SickLeave,
    status: 'approved',
    hours: 8,
    startDateTime: Timestamp.fromMillis(timezone.convertTimestampByClientTimezone(start).toMillis()),
    endDateTime: Timestamp.fromMillis(timezone.convertTimestampByClientTimezone(end).toMillis()),
  });

  function seed(documents: Record<string, object>) {
    return env.withSecurityRulesDisabled(async (context) => {
      const db = context.firestore() as unknown as Firestore;
      await Promise.all(Object.entries(documents).map(([path, data]) => setDoc(doc(db, path), data)));
    });
  }

  function keepOpen<T>(source: Observable<T>, ready: (value: T) => boolean) {
    openQueries.add(source.subscribe());
    return firstValueFrom(source.pipe(filter(ready), timeout(8000)));
  }

  async function openPageWithDecemberList() {
    await keepOpen(TestBed.inject(SystemConfigService).license$, Boolean);
    await keepOpen(TestBed.inject(UserService).list$, (users) => users.length === 2);
    await keepOpen(TestBed.inject(AttendanceService).currentMonth$, (logs) => logs.length === 1);
  }

  const settleNovember = () =>
    firstValueFrom(TestBed.inject(AttendanceStatsService).updateAttendanceStatsMonthly('2026-11').pipe(timeout(8000)));

  const savedStats = async () =>
    (await getDocFromServer(doc(firestore, 'attendanceStats/2026-11'))).data()!['stats'] as typeof previousStats;

  const savedSickLeaveHours = async () =>
    (await savedStats()).find(({ userId }) => userId === 'member')!
      .attendances.find(({ type }) => type === AttendanceType.SickLeave)!.hours;

  it('十二月清單已載入跨月假時，仍計入十一月的全部紀錄', async () => {
    await settleNovember();

    expect(await savedSickLeaveHours()).toBe(88);
  });

  it('十一月清單仍在監聽時，每次結算都計入他人剛核准的紀錄', async () => {
    await keepOpen(TestBed.inject(AttendanceService).previousMonth$, (logs) => logs.length === 11);
    const approved = sickLeave(new Date(2026, 10, 20, 9), new Date(2026, 10, 20, 18));
    const expectedHours: number[] = [];
    const settledHours: number[] = [];

    for (let round = 1; round <= 30; round++) {
      await seed({ [`attendanceLogs/approvedByOther${round}`]: approved });
      await settleNovember();
      expectedHours.push(88 + 8 * round);
      settledHours.push(await savedSickLeaveHours());
    }

    expect(settledHours).toEqual(expectedHours);
  });

  it('離線時結算失敗，恢復連線後仍保留原本的結算結果', async () => {
    await disableNetwork(firestore);
    await expectAsync(settleNovember()).toBeRejectedWith(jasmine.objectContaining({ code: 'unavailable' }));
    await enableNetwork(firestore);

    expect(await savedStats()).toEqual(previousStats);
  });
});

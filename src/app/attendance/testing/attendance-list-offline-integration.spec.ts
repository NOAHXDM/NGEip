import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Firestore, Timestamp, disableNetwork, doc, enableNetwork, getDocFromServer, setDoc } from '@angular/fire/firestore';
import { MatDialog } from '@angular/material/dialog';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { RulesTestEnvironment, initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { firstValueFrom, of } from 'rxjs';

import { AttachmentService } from '../../services/attachment.service';
import { AttendanceStatsService } from '../../services/attendance-stats.service';
import { AttendanceService, AttendanceType } from '../../services/attendance.service';
import { ClientPreferencesService } from '../../services/client-preferences.service';
import { SystemConfigService } from '../../services/system-config.service';
import { provideManualClock } from '../../services/testing/manual-clock';
import { UserService } from '../../services/user.service';
import { firestoreEmulatorAddress } from '../../testing/firestore-emulator-address';
import { AttendanceListComponent } from '../attendance-list/attendance-list.component';

const enabled = (globalThis.window?.__karma__?.config?.args ?? []).includes('mealIntegration');
const describeWithEmulator = enabled ? describe : xdescribe;

const THIS_MONTH = '2';
const PREVIOUS_MONTH = '3';
const LOADING = '正在載入申請紀錄…';
const EMPTY = '此期間沒有申請紀錄';
const users = [
  { uid: 'u1', name: '陳怡君', role: 'admin' },
  { uid: 'u2', name: '林子安', role: 'user' },
];

describeWithEmulator('申請紀錄查詢的離線狀態（Firestore Emulator）', () => {
  let env: RulesTestEnvironment;
  let rules: string;
  let firestore: Firestore;
  let fixture: ComponentFixture<AttendanceListComponent> | undefined;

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
    await seed({ 'users/u1': { role: 'admin' } });
    firestore = env.authenticatedContext('u1').firestore() as unknown as Firestore;
  });

  afterEach(async () => {
    fixture?.destroy();
    fixture = undefined;
    TestBed.resetTestingModule();
    await env.cleanup();
  });

  const request = (userId: string, date: Date) => ({
    userId, type: AttendanceType.AnnualLeave, status: 'pending', hours: 1, reason: '家庭事務',
    startDateTime: Timestamp.fromDate(date),
    endDateTime: Timestamp.fromMillis(date.getTime() + 60 * 60 * 1000),
  });

  function seed(documents: Record<string, object>) {
    return env.withSecurityRulesDisabled(async (context) => {
      const db = context.firestore() as unknown as Firestore;
      await Promise.all(Object.entries(documents).map(([path, data]) => setDoc(doc(db, path), data)));
    });
  }

  const seedLogs = (logs: Record<string, object>) =>
    seed(Object.fromEntries(Object.entries(logs).map(([id, log]) => [`attendanceLogs/${id}`, log])));

  function configure(preferences: Record<string, string> = {}, now = new Date(2026, 11, 25, 12)) {
    TestBed.configureTestingModule({
      imports: [AttendanceListComponent],
      providers: [
        provideNoopAnimations(),
        provideManualClock(now),
        { provide: Firestore, useValue: firestore },
        { provide: AttachmentService, useValue: {} },
        { provide: MatDialog, useValue: {} },
        { provide: ClientPreferencesService, useValue: { getPreference: (key: string) => preferences[key] ?? null, setPreference: () => {} } },
        { provide: SystemConfigService, useValue: { license$: of({ timeFilterRange: false, overtimePriorityReplacedByLeave: [] }) } },
        {
          provide: UserService,
          useValue: {
            list$: of(users),
            namesByUid$: of(new Map(users.map(({ uid, name }) => [uid, name]))),
            currentUser$: of(users[0]),
            getUsersWithinExitWindow: () => of(users),
            filterUsersWithinExitWindow: () => users,
          },
        },
      ],
    });
  }

  function openList(preferences?: Record<string, string>) {
    configure(preferences);
    fixture = TestBed.createComponent(AttendanceListComponent);
    fixture.detectChanges();
  }

  const screen = () => {
    fixture!.detectChanges();
    return (fixture!.nativeElement as HTMLElement).textContent ?? '';
  };
  const spokenStatus = () => fixture!.nativeElement.querySelector('.list-state[role="status"]')?.textContent.trim();
  const showPeriod = (period: string) => {
    fixture!.componentInstance.dateRangeChange(period);
    fixture!.detectChanges();
  };

  async function waitForScreen(text: string) {
    const deadline = Date.now() + 15_000;
    while (!screen().includes(text)) {
      if (Date.now() > deadline) throw new Error(`畫面未出現「${text}」：${screen()}`);
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
  }

  async function settledLeaveHours(yearMonth: string, userId: string) {
    const settlement = (await getDocFromServer(doc(firestore, 'attendanceStats', yearMonth))).data()!;
    const { attendances } = settlement['stats'].find((stat: { userId: string }) => stat.userId === userId);
    return attendances.find(({ type }: { type: number }) => type === AttendanceType.AnnualLeave).hours;
  }

  async function expectStillLoading() {
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(screen()).not.toMatch(/共 \d+ 筆/);
    expect(spokenStatus()).toBe(LOADING);
  }

  const today = request('u1', new Date(2026, 11, 25, 9));
  const earlierThisMonth = request('u2', new Date(2026, 11, 3, 9));
  const previousMonth = request('u2', new Date(2026, 10, 5, 9));

  it('斷線後切到沒查過的期間顯示載入中，重連後列出資料', async () => {
    await seedLogs({ today, previousMonth });
    openList();
    await waitForScreen('共 1 筆');

    await disableNetwork(firestore);
    showPeriod(PREVIOUS_MONTH);
    await expectStillLoading();

    await enableNetwork(firestore);
    await waitForScreen('共 1 筆');
    expect(screen()).toContain('林子安');
  });

  it('連線前就斷線顯示載入中，重連後列出資料', async () => {
    await seedLogs({ today });
    await disableNetwork(firestore);
    openList();
    await expectStillLoading();

    await enableNetwork(firestore);
    await waitForScreen('共 1 筆');
  });

  it('斷線時不以其他期間的部分資料判定篩選結果為 0 筆', async () => {
    await seedLogs({ today, earlierThisMonth });
    openList({ filterRequesters: JSON.stringify(['林子安']) });
    await waitForScreen('共 0 筆');

    await disableNetwork(firestore);
    showPeriod(THIS_MONTH);
    await expectStillLoading();

    await enableNetwork(firestore);
    await waitForScreen('共 1 筆');
  });

  it('伺服器確認沒有資料時顯示空狀態，斷線期間開啟的也在重連後顯示', async () => {
    openList();
    await waitForScreen('共 0 筆');
    expect(spokenStatus()).toContain(EMPTY);

    await disableNetwork(firestore);
    showPeriod(PREVIOUS_MONTH);
    await expectStillLoading();

    await enableNetwork(firestore);
    await waitForScreen('共 0 筆');
    expect(spokenStatus()).toContain(EMPTY);
  });

  it('已載入的資料在斷線後保留，等待寫入的新申請立即出現', async () => {
    await seedLogs({ today });
    openList();
    await waitForScreen('共 1 筆');

    await disableNetwork(firestore);
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(screen()).toContain('共 1 筆');

    setDoc(doc(firestore, 'attendanceLogs', 'waiting'), request('u1', new Date(2026, 11, 25, 14))).catch(() => {});
    await waitForScreen('共 2 筆');
  });

  it('斷線時結算月統計會等伺服器資料，不寫入時數為 0 的結果', async () => {
    await seedLogs({ previousMonth: { ...previousMonth, status: 'approved' } });
    configure();
    await disableNetwork(firestore);
    const settled = firstValueFrom(TestBed.inject(AttendanceStatsService).updateAttendanceStatsMonthly('2026-11'));
    await new Promise((resolve) => setTimeout(resolve, 300));

    await enableNetwork(firestore);
    await settled;

    expect(await settledLeaveHours('2026-11', 'u2')).toBe(1);
  });

  it('本月清單已載入跨月申請時，結算上個月仍計入全部申請', async () => {
    const approved = (userId: string, start: Date, end: Date, hours: number) => ({
      ...request(userId, start), endDateTime: Timestamp.fromDate(end), hours, status: 'approved',
    });
    await seedLogs({
      crossMonth: approved('u1', new Date(2026, 7, 28, 9), new Date(2026, 8, 1, 18), 16),
      august: approved('u2', new Date(2026, 7, 10, 9), new Date(2026, 7, 10, 18), 8),
    });
    configure({}, new Date(2026, 8, 15, 12));
    const thisMonth = TestBed.inject(AttendanceService).currentMonth$;
    const subscription = thisMonth.subscribe();
    expect((await firstValueFrom(thisMonth)).length).toBe(1);

    await firstValueFrom(TestBed.inject(AttendanceStatsService).updateAttendanceStatsMonthly('2026-08'));
    subscription.unsubscribe();

    expect(await settledLeaveHours('2026-08', 'u1')).toBe(16);
    expect(await settledLeaveHours('2026-08', 'u2')).toBe(8);
  });
});

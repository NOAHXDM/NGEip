import { TestBed } from '@angular/core/testing';
import { Firestore, Timestamp, doc, setDoc } from '@angular/fire/firestore';
import { RulesTestEnvironment, initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { Observable, Subscription, filter, firstValueFrom, timeout } from 'rxjs';

import { AttachmentService } from '../../services/attachment.service';
import { SubsidyStatsService } from '../../services/subsidy-stats.service';
import { SubsidyService, SubsidyType } from '../../services/subsidy.service';
import { firestoreEmulatorAddress } from '../../testing/firestore-emulator-address';

const enabled = (globalThis.window?.__karma__?.config?.args ?? []).includes('mealIntegration');
const describeWithEmulator = enabled ? describe : xdescribe;

const FULL_PLAN_INVOICE = 67500;
const EIGHT_INSTALLMENTS_INVOICE = 10000;
const numbersUpTo = (count: number) => Array.from({ length: count }, (_, index) => index + 1);

describeWithEmulator('筆電分期跨申請查詢（Firestore Emulator）', () => {
  let env: RulesTestEnvironment;
  let rules: string;
  let firestore: Firestore;
  let subscriptions: Subscription;

  const startEnvironment = (rulesText: string) => initializeTestEnvironment({
    projectId: 'demo-meal-subsidy',
    firestore: { ...firestoreEmulatorAddress(), rules: rulesText },
  });

  beforeAll(async () => {
    const browserGlobal = globalThis as unknown as { process?: { env?: Record<string, string> } };
    browserGlobal.process ??= {};
    browserGlobal.process.env ??= {};
    rules = await (await fetch('/firestore.rules')).text();
  });

  beforeEach(async () => {
    env = await startEnvironment(rules);
    await env.clearFirestore();
    await seed({ 'users/admin': { role: 'admin' } });
    firestore = env.authenticatedContext('admin').firestore() as unknown as Firestore;
    subscriptions = new Subscription();
    TestBed.configureTestingModule({
      providers: [
        { provide: Firestore, useValue: firestore },
        { provide: AttachmentService, useValue: {} },
      ],
    });
  });

  afterEach(async () => {
    subscriptions.unsubscribe();
    await env.cleanup();
  });

  function seed(documents: Record<string, object>) {
    return env.withSecurityRulesDisabled(async (context) => {
      const db = context.firestore() as unknown as Firestore;
      await Promise.all(Object.entries(documents).map(([path, data]) => setDoc(doc(db, path), data)));
    });
  }

  function application(
    id: string,
    { invoiceAmount = FULL_PLAN_INVOICE, numbers = [] as number[], day = 1, userId = id, status = 'approved', appliedYear = 2026, receivedDates = [] as Date[] }
  ): Record<string, object> {
    const path = `subsidyApplications/${id}`;
    return {
      [path]: {
        userId, status, invoiceAmount, type: SubsidyType.Laptop, approvedAmount: 54000,
        applicationDate: Timestamp.fromDate(new Date(appliedYear, 0, day)),
      },
      ...Object.fromEntries(numbers.map((installmentNumber, index) => [
        `${path}/installments/i${index}`,
        { installmentNumber, amount: 1000, recordedBy: 'admin', receivedDate: Timestamp.fromDate(receivedDates[index] ?? new Date(2026, 5, 5)) },
      ])),
    };
  }

  const first = <T>(source: Observable<T>, matches: (value: T) => boolean = () => true) =>
    firstValueFrom(source.pipe(filter(matches), timeout(8000)));
  const ids = (applications: { id?: string }[]) => applications.map(({ id }) => id);
  const outstanding = () => TestBed.inject(SubsidyService).getOutstandingLaptopApplications();

  it('未結清清單依各申請的計畫期數判斷，新到舊排列', async () => {
    await seed({
      ...application('full-done', { numbers: numbersUpTo(36), day: 1 }),
      ...application('full-one-left', { numbers: numbersUpTo(35), day: 2 }),
      ...application('short-done', { invoiceAmount: EIGHT_INSTALLMENTS_INVOICE, numbers: numbersUpTo(8), day: 3 }),
      ...application('short-one-left', { invoiceAmount: EIGHT_INSTALLMENTS_INVOICE, numbers: numbersUpTo(7), day: 4 }),
      ...application('full-eight', { numbers: numbersUpTo(8), day: 5 }),
      ...application('nothing-payable', { invoiceAmount: 0, day: 6 }),
      ...application('not-started', { day: 7 }),
      ...application('pending', { status: 'pending', day: 8 }),
    });

    expect(ids(await first(outstanding()))).toEqual(['not-started', 'full-eight', 'short-one-left', 'full-one-left']);
  });

  it('只有補助總額為 0 的申請時清單為空', async () => {
    await seed(application('nothing-payable', { invoiceAmount: 0 }));

    expect(await first(outstanding())).toEqual([]);
  });

  it('兩人同時記錄同一期時仍以筆數判斷是否結清', async () => {
    await seed({
      ...application('settled', { numbers: [...numbersUpTo(35), 35], day: 1 }),
      ...application('one-left', { numbers: [...numbersUpTo(34), 34], day: 2 }),
    });

    expect(ids(await first(outstanding()))).toEqual(['one-left']);
  });

  it('記錄最後一期後清單即時移除該申請', async () => {
    await seed(application('last', { numbers: numbersUpTo(35) }));
    const lists: (string | undefined)[][] = [];
    subscriptions.add(outstanding().subscribe((applications) => lists.push(ids(applications))));
    await first(outstanding());

    await first(TestBed.inject(SubsidyService).recordInstallment('last', 36, 2000, 'admin'));
    await first(outstanding(), (applications) => applications.length === 0);

    expect(lists[0]).toEqual(['last']);
    expect(lists.at(-1)).toEqual([]);
  });

  it('清單已載入部分分期時，分期對話框第一次就取得完整筆數', async () => {
    await seed({
      ...application('short', { invoiceAmount: EIGHT_INSTALLMENTS_INVOICE }),
      ...application('full', { numbers: numbersUpTo(20) }),
    });
    subscriptions.add(outstanding().subscribe());
    await first(outstanding());

    const installments = await first(TestBed.inject(SubsidyService).getInstallments('full'));

    expect(installments.map(({ installmentNumber }) => installmentNumber)).toEqual(numbersUpTo(20));
    expect(installments[0].id).toBe('i0');
  });

  it('筆電統計與排行只計入該年度收款，並歸戶到已核准的申請', async () => {
    const newYear = new Date(2026, 0, 1);
    const nextNewYear = new Date(2027, 0, 1);
    await seed({
      ...application('a1', { userId: 'a', numbers: [1, 2, 3], receivedDates: [new Date(+newYear - 1), newYear, new Date(+nextNewYear - 1)] }),
      ...application('a2', { userId: 'a', numbers: [1] }),
      ...application('b1', { userId: 'b', numbers: numbersUpTo(5) }),
      ...application('c1', { userId: 'c', numbers: [1], receivedDates: [nextNewYear] }),
      ...application('rejected', { userId: 'd', numbers: numbersUpTo(9), status: 'rejected' }),
      ...application('expired', { userId: 'e', numbers: numbersUpTo(9), appliedYear: 2022 }),
    });
    const service = TestBed.inject(SubsidyStatsService);

    expect(await first(service.getSystemSubsidyStatsByType(SubsidyType.Laptop, 2026))).toEqual(jasmine.objectContaining({
      totalAmount: 8000, installmentCount: 8, count: 3, userCount: 2, approvedAmount: 162000,
    }));
    expect(await first(service.getTopUsersByType(SubsidyType.Laptop, 2026))).toEqual([
      { userId: 'b', totalAmount: 5000, count: 5 },
      { userId: 'a', totalAmount: 3000, count: 3 },
    ]);
  });

  it('已載入個人申請時，系統統計第一次就取得全員資料', async () => {
    await seed({
      ...application('mine', { userId: 'admin', numbers: numbersUpTo(2) }),
      ...application('others', { numbers: numbersUpTo(3) }),
    });
    const service = TestBed.inject(SubsidyStatsService);
    subscriptions.add(TestBed.inject(SubsidyService).getMyApplications('admin').subscribe());
    await first(TestBed.inject(SubsidyService).getMyApplications('admin'));

    expect((await first(service.getSystemSubsidyStatsByType(SubsidyType.Laptop, 2026))).installmentCount).toBe(5);
    expect((await first(service.getTopUsersByType(SubsidyType.Laptop, 2026))).length).toBe(2);
  });

  it('已載入個人餐費時，全員餐費統計與排行第一次就取得完整資料', async () => {
    const meal = (userId: string, mealCount: number) => ({
      [`userMealStats/${userId}_2026-03`]: { userId, yearMonth: '2026-03', mealCount, totalAmount: mealCount * 100 },
    });
    await seed({ ...meal('me', 1), ...meal('x', 2), ...meal('y', 3) });
    const service = TestBed.inject(SubsidyStatsService);
    subscriptions.add(service.getUserMealStats('me', 2026).subscribe());
    await first(service.getUserMealStats('me', 2026));

    const months = await first(service.getSystemMealStatsByYear(2026));
    expect(months[2]).toEqual(jasmine.objectContaining({ userCount: 3, totalMealCount: 6, totalAmount: 600 }));

    expect((await first(service.getTopUsersByMeal(2026))).map(({ userId }) => userId)).toEqual(['y', 'x', 'me']);
  });

  it('跨申請查詢被拒時回報錯誤，不停留在等待', async () => {
    await seed(application('any', { numbers: [1] }));
    const rulesWithoutGroupRead = rules.replace(/match \/\{path=\*\*\}\/installments\/\{installmentId\} \{[^}]*\}/, '');
    expect(rulesWithoutGroupRead).not.toBe(rules);
    await env.cleanup();
    env = await startEnvironment(rulesWithoutGroupRead);
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        { provide: Firestore, useValue: env.authenticatedContext('admin').firestore() },
        { provide: AttachmentService, useValue: {} },
      ],
    });
    const denied = jasmine.objectContaining({ code: 'permission-denied' });
    const stats = TestBed.inject(SubsidyStatsService);

    await expectAsync(first(outstanding())).toBeRejectedWith(denied);
    await expectAsync(first(stats.getSystemAllSubsidyStats(2026))).toBeRejectedWith(denied);
    await expectAsync(first(stats.getTopUsersByType(SubsidyType.Laptop, 2026))).toBeRejectedWith(denied);
  });
});

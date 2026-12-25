import { TestBed } from '@angular/core/testing';
import { Firestore, Timestamp, doc, getDoc, setDoc } from '@angular/fire/firestore';
import { RulesTestEnvironment, initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { firstValueFrom } from 'rxjs';

import { MealDateConflictError, MealEntry, MealSubsidyService } from '../../services/meal-subsidy.service';
import { firestoreEmulatorAddress } from '../../testing/firestore-emulator-address';

const enabled = (globalThis.window?.__karma__?.config?.args ?? []).includes('mealIntegration');
const describeWithEmulator = enabled ? describe : xdescribe;

const meal = (userId: string, amount: number): MealEntry => ({ userId, amount, orderContent: '午餐' });

describeWithEmulator('餐費儲存與月統計（Firestore Emulator）', () => {
  let env: RulesTestEnvironment;
  let firestore: Firestore;
  let memberFirestore: Firestore;

  beforeAll(async () => {
    const browserGlobal = globalThis as unknown as { process?: { env?: Record<string, string> } };
    browserGlobal.process ??= {};
    browserGlobal.process.env ??= {};
    const rules = await (await fetch('/firestore.rules')).text();
    env = await initializeTestEnvironment({
      projectId: 'demo-meal-subsidy',
      firestore: { ...firestoreEmulatorAddress(), rules },
    });
    firestore = env.authenticatedContext('admin').firestore() as unknown as Firestore;
    memberFirestore = env.authenticatedContext('member').firestore() as unknown as Firestore;
  });

  afterAll(() => env?.cleanup());

  beforeEach(async () => {
    await env.clearFirestore();
    await env.withSecurityRulesDisabled(async (context) => {
      await setDoc(doc(context.firestore() as unknown as Firestore, 'users/admin'), { role: 'admin' });
      await setDoc(doc(context.firestore() as unknown as Firestore, 'users/member'), { role: 'user' });
    });
  });

  function save(dateId: string, meals: MealEntry[], previousDateId?: string, db = firestore) {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [{ provide: Firestore, useValue: db }] });
    const date = new Date(`${dateId}T00:00:00`);
    return firstValueFrom(TestBed.inject(MealSubsidyService).saveDailyMeal(dateId, {
      date: Timestamp.fromDate(date),
      dayOfWeek: date.getDay(),
      meals,
      dailyTotal: meals.reduce((sum, { amount }) => sum + amount, 0),
      userIds: meals.map(({ userId }) => userId),
    }, previousDateId));
  }

  const read = async (path: string) => (await getDoc(doc(firestore, path))).data();

  it('編輯時移除的人扣回統計，沒有餐點的月份統計一併刪除', async () => {
    await save('2026-12-01', [meal('a', 100), meal('b', 120)]);
    await save('2026-12-02', [meal('a', 80)]);
    await save('2026-12-01', [meal('a', 90)], '2026-12-01');

    expect(await read('userMealStats/a_2026-12')).toEqual(jasmine.objectContaining({ totalAmount: 170, mealCount: 2 }));
    expect(await read('userMealStats/b_2026-12')).toBeUndefined();
  });

  it('跨月改日期時搬移紀錄與統計並保留建立時間', async () => {
    await save('2026-11-30', [meal('a', 100)]);
    const createdAt = (await read('mealSubsidies/2026-11-30'))!['createdAt'];
    await save('2026-12-01', [meal('a', 110)], '2026-11-30');

    expect(await read('mealSubsidies/2026-11-30')).toBeUndefined();
    expect((await read('mealSubsidies/2026-12-01'))!['createdAt']).toEqual(createdAt);
    expect(await read('userMealStats/a_2026-11')).toBeUndefined();
    expect(await read('userMealStats/a_2026-12')).toEqual(jasmine.objectContaining({ totalAmount: 110, mealCount: 1 }));
  });

  it('同月改日期不重複計算', async () => {
    await save('2026-12-01', [meal('a', 100)]);
    await save('2026-12-02', [meal('a', 100)], '2026-12-01');

    expect(await read('userMealStats/a_2026-12')).toEqual(jasmine.objectContaining({
      totalAmount: 100, mealCount: 1, details: [{ date: '2026-12-02', amount: 100 }],
    }));
  });

  it('新增或改到已有紀錄的日期時拒絕，原資料不變', async () => {
    await save('2026-12-01', [meal('a', 100)]);
    await save('2026-12-02', [meal('b', 120)]);

    await expectAsync(save('2026-12-01', [meal('c', 50)])).toBeRejectedWithError(MealDateConflictError);
    await expectAsync(save('2026-12-01', [meal('b', 50)], '2026-12-02')).toBeRejectedWithError(MealDateConflictError);

    expect((await read('mealSubsidies/2026-12-01'))!['userIds']).toEqual(['a']);
    expect((await read('mealSubsidies/2026-12-02'))!['userIds']).toEqual(['b']);
    expect(await read('userMealStats/c_2026-12')).toBeUndefined();
  });

  it('同一人同一天兩筆餐點都計入統計', async () => {
    await save('2026-12-01', [meal('a', 100), meal('a', 50)]);

    expect(await read('userMealStats/a_2026-12')).toEqual(jasmine.objectContaining({ totalAmount: 150, mealCount: 2 }));
  });

  it('非管理員不可儲存', async () => {
    await expectAsync(save('2026-12-01', [meal('member', 100)], undefined, memberFirestore)).toBeRejected();
    expect(await read('mealSubsidies/2026-12-01')).toBeUndefined();
  });
});

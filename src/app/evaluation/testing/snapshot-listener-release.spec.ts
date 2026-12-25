import { TestBed } from '@angular/core/testing';
import { Auth } from '@angular/fire/auth';
import { Firestore } from '@angular/fire/firestore';
import { collection, doc, getDocsFromCache, onSnapshot, query, where } from 'firebase/firestore';
import { filter, firstValueFrom, map, Subscription } from 'rxjs';

import { UserAttributeSnapshot } from '../models/evaluation.models';
import { UserAttributeSnapshotService } from '../services/user-attribute-snapshot.service';
import {
  clearFirestoreData,
  createAdminContext,
  evaluationIntegrationEnabled,
  getTestEnv,
  initTestEnv,
  seedAdminUser,
  teardownTestEnv,
} from './emulator-setup';

const USER_ID = 'listener-evaluatee';
const SENTINEL_ID = 'listener-sentinel';

(evaluationIntegrationEnabled() ? describe : xdescribe)('指定使用者快照監聽釋放', () => {
  let service: UserAttributeSnapshotService;
  let firestore: Firestore;

  beforeEach(async () => {
    await initTestEnv();
    await clearFirestoreData();
    await seedAdminUser();
    await writeSnapshot('c1');
    firestore = createAdminContext().firestore() as unknown as Firestore;
    TestBed.configureTestingModule({
      providers: [
        { provide: Firestore, useValue: firestore },
        { provide: Auth, useValue: {} },
      ],
    });
    service = TestBed.inject(UserAttributeSnapshotService);
  });

  afterEach(() => teardownTestEnv());

  function writeSnapshot(cycleId: string): Promise<void> {
    return getTestEnv().withSecurityRulesDisabled((context) =>
      context.firestore().doc(`userAttributeSnapshots/${cycleId}_${USER_ID}`)
        .set({ cycleId, userId: USER_ID, computedAt: new Date() }));
  }

  function subscribeUntilFirstValue(snapshots$: ReturnType<UserAttributeSnapshotService['getSnapshotsByUserId']>) {
    return new Promise<Subscription>((resolve, reject) => {
      const subscription: Subscription = snapshots$.subscribe({
        next: () => queueMicrotask(() => resolve(subscription)),
        error: reject,
      });
    });
  }

  async function receivesNewSnapshot(cycleId: string): Promise<boolean> {
    const sentinel = doc(firestore, `users/${SENTINEL_ID}`);
    await writeSnapshot(cycleId);
    await getTestEnv().withSecurityRulesDisabled((context) =>
      context.firestore().doc(sentinel.path).set({ name: cycleId }));
    await new Promise<void>((resolve, reject) => {
      const stopSentinel = onSnapshot(sentinel, (snapshot) => {
        if (snapshot.metadata.fromCache || snapshot.data()?.['name'] !== cycleId) return;
        queueMicrotask(() => stopSentinel());
        resolve();
      }, reject);
    });
    const cached = await getDocsFromCache(
      query(collection(firestore, 'userAttributeSnapshots'), where('userId', '==', USER_ID)));
    return cached.docs.some((snapshot) => snapshot.data()['cycleId'] === cycleId);
  }

  const cycleIds = (snapshots: UserAttributeSnapshot[]) => snapshots.map(({ cycleId }) => cycleId);

  it('最後一個訂閱者離開才釋放 Firestore 監聽', async () => {
    const snapshots$ = service.getSnapshotsByUserId(USER_ID);
    const first = await subscribeUntilFirstValue(snapshots$);
    const second = await subscribeUntilFirstValue(snapshots$);

    first.unsubscribe();
    expect(await receivesNewSnapshot('c2')).toBeTrue();

    second.unsubscribe();
    expect(await receivesNewSnapshot('c3')).toBeFalse();
  });

  it('釋放後重新訂閱同一人，不論沿用或重取串流都讀到最新快照', async () => {
    const snapshots$ = service.getSnapshotsByUserId(USER_ID);
    (await subscribeUntilFirstValue(snapshots$)).unsubscribe();
    await writeSnapshot('c2');

    const refreshed = (source$: typeof snapshots$) =>
      firstValueFrom(source$.pipe(map(cycleIds), filter((ids) => ids.length === 2)));
    expect(await refreshed(snapshots$)).toEqual(['c2', 'c1']);
    expect(await refreshed(service.getSnapshotsByUserId(USER_ID))).toEqual(['c2', 'c1']);
  });
});

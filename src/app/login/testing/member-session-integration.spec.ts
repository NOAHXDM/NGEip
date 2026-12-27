import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Auth } from '@angular/fire/auth';
import { Firestore } from '@angular/fire/firestore';
import { Functions } from '@angular/fire/functions';
import { MatSnackBar } from '@angular/material/snack-bar';
import { provideRouter, Router } from '@angular/router';
import { RulesTestEnvironment, initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { deleteApp, FirebaseApp, initializeApp } from 'firebase/app';
import { connectAuthEmulator, inMemoryPersistence, initializeAuth, signInWithEmailAndPassword } from 'firebase/auth';
import { connectFirestoreEmulator, doc, getFirestore, setDoc, Timestamp } from 'firebase/firestore';
import { filter, firstValueFrom, map, Subscription } from 'rxjs';

import { AppComponent } from '../../app.component';
import { authGuard, noAuthGuard } from '../../guards/auth.guard';
import { StorageService } from '../../services/storage.service';
import { UserService } from '../../services/user.service';
import { firestoreEmulatorAddress } from '../../testing/firestore-emulator-address';

const args: unknown[] = globalThis.window?.__karma__?.config?.args ?? [];
const describeWithEmulator = args.includes('mealIntegration') ? describe : xdescribe;
const PROJECT_ID = 'demo-meal-subsidy';
const PASSWORD = 'emulator-password';

@Component({ template: '' })
class PageComponent {}

describeWithEmulator('登入狀態與在職資格（Auth、Firestore Emulator）', () => {
  let env: RulesTestEnvironment;
  let app: FirebaseApp;
  let auth: Auth;
  let fixture: ComponentFixture<AppComponent>;
  let router: Router;
  let service: UserService;
  let snackBar: jasmine.SpyObj<MatSnackBar>;
  let subscriptions: Subscription;
  let errors: unknown[];
  let sequence = 0;

  beforeAll(async () => {
    const browserGlobal = globalThis as unknown as { process?: { env?: Record<string, string> } };
    browserGlobal.process ??= {};
    browserGlobal.process.env ??= {};
    const rules = await (await fetch('/firestore.rules')).text();
    env = await initializeTestEnvironment({ projectId: PROJECT_ID, firestore: { ...firestoreEmulatorAddress(), rules } });
  });

  afterAll(() => env?.cleanup());

  beforeEach(async () => {
    await env.clearFirestore();
    const { host, port } = firestoreEmulatorAddress();
    app = initializeApp({ projectId: PROJECT_ID, apiKey: 'demo' }, `member-session-${++sequence}`);
    const rawAuth = initializeAuth(app, { persistence: inMemoryPersistence });
    connectAuthEmulator(rawAuth, authUrl(), { disableWarnings: true });
    auth = rawAuth as unknown as Auth;
    const firestore = getFirestore(app);
    connectFirestoreEmulator(firestore, host, port);
    snackBar = jasmine.createSpyObj<MatSnackBar>('MatSnackBar', ['open']);
    subscriptions = new Subscription();
    errors = [];
  });

  afterEach(async () => {
    subscriptions.unsubscribe();
    fixture?.destroy();
    TestBed.resetTestingModule();
    await deleteApp(app);
  });

  function authUrl() {
    return `http://${args[args.indexOf('mealIntegration') + 2]}`;
  }

  async function createAccount(name: string, member?: object) {
    const email = `${name}-${sequence}-${Date.now()}@example.test`;
    const response = await fetch(`${authUrl()}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password: PASSWORD }),
    });
    const { localId: uid } = await response.json();
    if (member) await saveMember(uid, { name, email, role: 'user', startDate: Timestamp.fromMillis(0), ...member });
    return { uid, email };
  }

  function saveMember(uid: string, data: object) {
    return env.withSecurityRulesDisabled(async (context) => {
      await setDoc(doc(context.firestore() as never, 'users', uid), data, { merge: true });
    });
  }

  function start() {
    TestBed.configureTestingModule({
      imports: [AppComponent],
      providers: [
        provideRouter([
          { path: '', component: PageComponent, canActivate: [authGuard] },
          { path: 'Login', component: PageComponent, canActivate: [noAuthGuard] },
        ]),
        { provide: Auth, useValue: auth },
        { provide: Firestore, useValue: getFirestore(app) },
        { provide: Functions, useValue: {} },
        { provide: StorageService, useValue: {} },
        { provide: MatSnackBar, useValue: snackBar },
      ],
    });
    service = TestBed.inject(UserService);
    router = TestBed.inject(Router);
    fixture = TestBed.createComponent(AppComponent);
    fixture.detectChanges();
  }

  const signIn = (email: string) => signInWithEmailAndPassword(auth as never, email, PASSWORD);

  async function eventually(condition: () => boolean, label: string) {
    const deadline = Date.now() + 10_000;
    while (!condition()) {
      if (Date.now() > deadline) throw new Error(`等待逾時：${label}`);
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
  }

  async function expectSignedOut() {
    await eventually(() => snackBar.open.calls.any() && router.url === '/Login', '登出並回登入頁');
    expect(auth.currentUser).toBeNull();
    expect(snackBar.open).toHaveBeenCalledTimes(1);
    expect(snackBar.open.calls.mostRecent().args[0]).toContain('沒有在職同仁資料');
  }

  it('沒有同仁資料的帳號登入後被登出，留在登入頁並看到原因', async () => {
    const { email } = await createAccount('orphan');
    start();
    await router.navigateByUrl('/Login');
    await signIn(email);
    await expectSignedOut();
  });

  it('已離職帳號以原有登入狀態開啟首頁時，被登出並導向登入頁', async () => {
    const { email } = await createAccount('departed', { exitDate: Timestamp.fromMillis(1) });
    await signIn(email);
    start();
    await router.navigateByUrl('/');
    await expectSignedOut();
  });

  it('使用中被設為離職時登出，共用的同仁清單不拋出錯誤', async () => {
    const { uid, email } = await createAccount('member', { exitDate: null });
    await signIn(email);
    start();
    const names: string[][] = [];
    subscriptions.add(service.list$.subscribe({
      next: (users) => names.push(users.map(({ name }) => name)),
      error: (error) => errors.push(error),
    }));
    await router.navigateByUrl('/');
    await eventually(() => names.length > 0, '同仁清單');
    expect(router.url).toBe('/');

    await saveMember(uid, { exitDate: Timestamp.fromMillis(1) });
    await expectSignedOut();
    expect(errors).toEqual([]);
  });

  it('離職登出後復職，同一分頁可直接再登入', async () => {
    const { uid, email } = await createAccount('returning', { exitDate: null });
    start();
    await signIn(email);
    await firstValueFrom(service.currentUser$);
    await router.navigateByUrl('/');
    await saveMember(uid, { exitDate: Timestamp.fromMillis(1) });
    await expectSignedOut();

    await saveMember(uid, { exitDate: null });
    await signIn(email);
    expect(await firstValueFrom(service.access$.pipe(filter((access) => access !== 'signed-out')))).toBe('active');
    expect(auth.currentUser?.uid).toBe(uid);
    expect(snackBar.open).toHaveBeenCalledTimes(1);
  });

  it('登出後換另一個帳號登入，啟動時的監聽改用新帳號資料', async () => {
    const first = await createAccount('first', { exitDate: '' });
    const second = await createAccount('second', { role: 'admin', exitDate: Timestamp.fromMillis(Date.now() + 86_400_000) });
    start();
    const listed: string[] = [];
    subscriptions.add(service.list$.subscribe({
      next: (users) => listed.push(users[0].name),
      error: (error) => errors.push(error),
    }));
    subscriptions.add(service.isAdmin$.subscribe({ error: (error) => errors.push(error) }));
    const current = (name: string) =>
      firstValueFrom(service.currentUser$.pipe(map((user) => user.name), filter((value) => value === name)));

    await signIn(first.email);
    await current('first');
    await eventually(() => listed.at(-1) === 'first', '第一個帳號的清單');
    await firstValueFrom(service.logout());
    await signIn(second.email);
    await current('second');
    await eventually(() => listed.at(-1) === 'second', '第二個帳號的清單');

    expect(await firstValueFrom(service.isAdmin$)).toBeTrue();
    expect(errors).toEqual([]);
    expect(snackBar.open).not.toHaveBeenCalled();
  });
});

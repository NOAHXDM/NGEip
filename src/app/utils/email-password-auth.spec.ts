import { TestBed } from '@angular/core/testing';
import {
  deleteApp,
  getApp,
  getApps,
  initializeApp,
  provideFirebaseApp,
} from '@angular/fire/app';
import {
  Auth,
  browserPopupRedirectResolver,
  getAuth,
  initializeAuth,
  provideAuth,
} from '@angular/fire/auth';

import { appConfig } from '../app.config';
import { SystemConfigService } from '../services/system-config.service';
import { authPersistence, initializeEmailPasswordAuth } from './email-password-auth';

const iPhoneUserAgent =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';

const firebaseOptions = {
  apiKey: 'demo-key',
  authDomain: 'demo-email-password-auth.invalid',
  projectId: 'demo-email-password-auth',
};

describe('initializeEmailPasswordAuth', () => {
  let requestedScripts: string[];

  const deleteDefaultApp = () =>
    Promise.all(
      getApps()
        .filter(({ name }) => name === '[DEFAULT]')
        .map((app) => deleteApp(app))
    );

  beforeEach(async () => {
    await deleteDefaultApp();
    spyOnProperty(navigator, 'userAgent').and.returnValue(iPhoneUserAgent);
    requestedScripts = [];
    const appendChild = document.head.appendChild.bind(document.head);
    spyOn(document.head, 'appendChild').and.callFake(<T extends Node>(node: T): T => {
      if (node instanceof HTMLScriptElement) {
        requestedScripts.push(node.src);
        queueMicrotask(() => node.onerror?.(new Event('error')));
        return node;
      }
      return appendChild(node);
    });
  });

  afterEach(async () => {
    TestBed.resetTestingModule();
    await deleteDefaultApp();
  });

  it('App 的 Auth provider 在手機上不載入 popup 所需的 Google 腳本', async () => {
    TestBed.configureTestingModule({
      providers: [
        ...appConfig.providers,
        {
          provide: SystemConfigService,
          useValue: { createLicenseIfNotExists: () => Promise.resolve() },
        },
      ],
    });

    await TestBed.inject(Auth).authStateReady();

    expect(requestedScripts).toEqual([]);
  });

  it('getAuth 在手機上會載入 Google 腳本，證明上述檢查有效', async () => {
    initializeApp(firebaseOptions);

    await getAuth().authStateReady();

    expect(requestedScripts.some((src) => src.startsWith('https://apis.google.com/'))).toBeTrue();
  });

  it('persistence 清單與順序和 getAuth 完全相同，既有登入狀態不會遺失', () => {
    const app = initializeApp(firebaseOptions);
    const defaultAuth = getAuth();

    const matchingAuth = initializeAuth(app, {
      popupRedirectResolver: browserPopupRedirectResolver,
      persistence: authPersistence,
    });

    expect(matchingAuth).toBe(defaultAuth);
    expect(() =>
      initializeAuth(app, {
        popupRedirectResolver: browserPopupRedirectResolver,
        persistence: [...authPersistence].reverse(),
      })
    ).toThrowError(/already-initialized/);
  });

  for (const useEmulators of [false, true]) {
    it(`重複初始化時沿用同一個 Auth（useEmulators=${useEmulators}）`, async () => {
      initializeApp(firebaseOptions);
      const first = initializeEmailPasswordAuth(useEmulators);
      await first.authStateReady();

      expect(initializeEmailPasswordAuth(useEmulators)).toBe(first);
      expect(getAuth()).toBe(first);
    });

    it(`AngularFire 重建 provider 時沿用同一個 Auth（useEmulators=${useEmulators}）`, async () => {
      const providers = [
        provideFirebaseApp(() => initializeApp(firebaseOptions)),
        provideAuth(() => initializeEmailPasswordAuth(useEmulators)),
      ];
      TestBed.configureTestingModule({ providers });
      const first = TestBed.inject(Auth);
      await first.authStateReady();
      TestBed.resetTestingModule();
      TestBed.configureTestingModule({ providers });

      expect(TestBed.inject(Auth)).toBe(first);
      expect(first.app).toBe(getApp());
    });
  }

  it('只有使用 emulator 時才連線到 Auth emulator', () => {
    initializeApp(firebaseOptions);

    expect(initializeEmailPasswordAuth(false).emulatorConfig).toBeNull();
    expect(initializeEmailPasswordAuth(true).emulatorConfig).toEqual(
      jasmine.objectContaining({ host: 'localhost', port: 9099 })
    );
  });
});

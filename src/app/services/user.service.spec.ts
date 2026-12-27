/**
 * UserService 單元測試（基本資料與進階資料改經 callable 儲存）
 *
 * 015 起基本資料（含暱稱）走 updateUserProfile、進階資料（含離復職）走 updateUserAdvancedProfile，
 * 由伺服器在同一交易維護暱稱唯一性。離職時伺服器清除頭像參照，前端於成功後刪除 Storage 頭像
 * （孤兒檔第二道防線；清理失敗不阻斷離職）。
 *
 * Firebase 模組函式透過 service._fn 介面攔截（與 evaluation 服務同策略）。
 */

import { TestBed } from '@angular/core/testing';
import { deleteApp, initializeApp } from 'firebase/app';
import { disableNetwork, doc, initializeFirestore, setDoc, Timestamp } from 'firebase/firestore';
import { filter, firstValueFrom, of, throwError } from 'rxjs';

import { Auth } from '@angular/fire/auth';
import { Firestore } from '@angular/fire/firestore';
import { Functions } from '@angular/fire/functions';

import { isActiveMember, normalizeEmail, telegramProfileUrl, toMillis, User, UserService } from './user.service';
import { StorageService } from './storage.service';
import { TimezoneService } from './timezone.service';

const MOCK_UID = 'user-001';
const ts = (millis: number) => ({ toMillis: () => millis });

describe('UserService（callable 儲存）', () => {
  let service: UserService;
  let storageServiceSpy: jasmine.SpyObj<StorageService>;
  let httpsCallableSpy: jasmine.Spy;
  let callableSpy: jasmine.Spy;

  beforeEach(() => {
    storageServiceSpy = jasmine.createSpyObj<StorageService>('StorageService', ['deleteAvatar']);
    storageServiceSpy.deleteAvatar.and.returnValue(of(void 0));

    TestBed.configureTestingModule({
      providers: [
        UserService,
        { provide: Firestore, useValue: jasmine.createSpyObj('Firestore', ['_dummy']) },
        { provide: Functions, useValue: { region: 'asia-east1' } },
        { provide: Auth, useValue: { onAuthStateChanged: () => () => {} } },
        { provide: StorageService, useValue: storageServiceSpy },
        {
          provide: TimezoneService,
          useValue: jasmine.createSpyObj('TimezoneService', [
            'convertTimestampByClientTimezone',
            'convertDateByClientTimezone',
          ]),
        },
      ],
    });

    service = TestBed.inject(UserService);
    callableSpy = jasmine.createSpy('callable').and.resolveTo({ data: { avatarCleared: false, nickname: '' } });
    httpsCallableSpy = service._fn.httpsCallable = jasmine.createSpy('httpsCallable').and.returnValue(callableSpy) as any;
    service._fn.updateDoc = jasmine.createSpy('updateDoc').and.throwError('不應直接寫 users') as any;
  });

  it('新增同仁：只送出正規化後的姓名與電子郵件', async () => {
    await firstValueFrom(service.createAccount(' 新同仁 ', ' New@Example.com '));

    expect(httpsCallableSpy).toHaveBeenCalledWith(jasmine.anything(), 'createUserAccount');
    expect(callableSpy).toHaveBeenCalledOnceWith({ name: '新同仁', email: 'new@example.com' });
  });

  it('設定密碼信使用正規化後的電子郵件', async () => {
    const send = jasmine.createSpy('sendPasswordResetEmail').and.resolveTo();
    service._fn.sendPasswordResetEmail = send;
    await firstValueFrom(service.sendPasswordReset(' New@Example.com '));

    expect(send).toHaveBeenCalledOnceWith(jasmine.anything(), 'new@example.com');
  });

  it('基本資料：經 updateUserProfile，Telegram 去 @、暱稱 trim、生日轉毫秒，不直接寫 Firestore', async () => {
    const user = {
      uid: MOCK_UID,
      name: '測試使用者',
      phone: '0912345678',
      birthday: ts(1_000),
      remoteWorkEligibility: 'N/A',
      remoteWorkRecommender: ['u2'],
      telegramUsername: '@ops_user',
      nickname: '  Nova ',
    } as unknown as User;

    await firstValueFrom(service.updateUser(user));

    expect(httpsCallableSpy).toHaveBeenCalledWith(jasmine.anything(), 'updateUserProfile');
    expect(callableSpy).toHaveBeenCalledOnceWith({
      uid: MOCK_UID,
      name: '測試使用者',
      phone: '0912345678',
      birthday: 1_000,
      telegramUsername: 'ops_user',
      remoteWorkEligibility: 'N/A',
      remoteWorkRecommender: ['u2'],
      nickname: 'Nova',
    });
  });

  it('進階資料（在職）：經 updateUserAdvancedProfile，不刪 Storage 頭像', async () => {
    const user = { uid: MOCK_UID, jobRank: 'R1', jobTitle: 'Engineer', role: 'user', startDate: ts(5), exitDate: '' } as unknown as User;
    await firstValueFrom(service.updateUserAdvanced(user));
    expect(httpsCallableSpy).toHaveBeenCalledWith(jasmine.anything(), 'updateUserAdvancedProfile');
    expect(callableSpy).toHaveBeenCalledOnceWith({ uid: MOCK_UID, jobRank: 'R1', jobTitle: 'Engineer', role: 'user', startDate: 5, exitDate: null });
    expect(storageServiceSpy.deleteAvatar).not.toHaveBeenCalled();
  });

  it('離職：伺服器回報已清除頭像參照後，刪除 Storage 頭像', async () => {
    callableSpy.and.resolveTo({ data: { avatarCleared: true } });
    const user = { uid: MOCK_UID, role: 'user', exitDate: ts(9) } as unknown as User;
    await firstValueFrom(service.updateUserAdvanced(user));
    expect(callableSpy.calls.mostRecent().args[0].exitDate).toBe(9);
    expect(storageServiceSpy.deleteAvatar).toHaveBeenCalledOnceWith(MOCK_UID);
  });

  it('離職且 deleteAvatar 失敗：整條流程仍成功完成（不阻斷離職）', async () => {
    callableSpy.and.resolveTo({ data: { avatarCleared: true } });
    storageServiceSpy.deleteAvatar.and.returnValue(throwError(() => ({ code: 'storage/unauthorized' })));
    const user = { uid: MOCK_UID, role: 'user', exitDate: ts(9) } as unknown as User;
    await expectAsync(firstValueFrom(service.updateUserAdvanced(user))).toBeResolved();
  });

  it('callable 失敗（例如復職暱稱衝突）時錯誤往上拋，不刪頭像', async () => {
    callableSpy.and.rejectWith({ code: 'functions/already-exists', details: { reason: 'REHIRE_NICKNAME_TAKEN' } });
    const user = { uid: MOCK_UID, role: 'user', exitDate: '' } as unknown as User;
    await expectAsync(firstValueFrom(service.updateUserAdvanced(user))).toBeRejected();
    expect(storageServiceSpy.deleteAvatar).not.toHaveBeenCalled();
  });

  it('toMillis：Timestamp、Date 與空值', () => {
    expect(toMillis(ts(3))).toBe(3);
    expect(toMillis(new Date(4))).toBe(4);
    expect(toMillis('')).toBeNull();
    expect(toMillis(null)).toBeNull();
  });
});

describe('isActiveMember', () => {
  const now = new Date('2026-12-27T00:00:00Z');
  const exitDate = (value: unknown) => ({ exitDate: value }) as Pick<User, 'exitDate'>;

  it('沒有離職日（缺欄位、null、空字串）或離職日在未來時為在職', () => {
    for (const user of [{}, exitDate(null), exitDate(''), exitDate(ts(now.getTime() + 1))]) {
      expect(isActiveMember(user, now)).toBeTrue();
    }
  });

  it('沒有同仁資料、離職日已到或格式不明時不是在職', () => {
    for (const user of [undefined, exitDate(ts(now.getTime())), exitDate(ts(1)), exitDate(1)]) {
      expect(isActiveMember(user, now)).toBeFalse();
    }
  });
});

describe('telegramProfileUrl', () => {
  it('只為合法使用者名稱建立 t.me 連結', () => {
    expect(telegramProfileUrl('@ops_user')).toBe('https://t.me/ops_user');
    expect(telegramProfileUrl('invalid-name')).toBeNull();
    expect(telegramProfileUrl('')).toBeNull();
  });
});

describe('normalizeEmail', () => {
  it('與 Firebase Auth 相同：去除前後空白並轉小寫', () => {
    expect(normalizeEmail('  Mixed.Case@Example.COM ')).toBe('mixed.case@example.com');
    expect(normalizeEmail(undefined)).toBe('');
  });
});

describe('UserService 共用姓名對照', () => {
  it('所有訂閱者共用同一份 Map，改名後同步取得新姓名', async () => {
    const app = initializeApp({ projectId: 'demo-user-names', apiKey: 'demo' }, 'user-names-spec');
    const firestore = initializeFirestore(app, {});
    await disableNetwork(firestore);
    const saveUser = (uid: string, name: string) =>
      void setDoc(doc(firestore, 'users', uid), { name, startDate: Timestamp.fromMillis(0) });
    saveUser('u1', '甲');
    saveUser('u2', '乙');
    TestBed.configureTestingModule({
      providers: [
        UserService,
        { provide: Firestore, useValue: firestore },
        { provide: Functions, useValue: {} },
        {
          provide: Auth,
          useValue: {
            onAuthStateChanged: (next: (user: { uid: string }) => void) => {
              next({ uid: 'u1' });
              return () => {};
            },
          },
        },
        { provide: StorageService, useValue: {} },
        { provide: TimezoneService, useValue: {} },
      ],
    });
    const service = TestBed.inject(UserService);
    const nameOf = (uid: string, name: string) =>
      firstValueFrom(service.namesByUid$.pipe(filter((names) => names.get(uid) === name)));

    const [first, second] = await Promise.all([nameOf('u2', '乙'), nameOf('u2', '乙')]);
    expect(first).toBe(second);
    expect([...first]).toEqual([['u1', '甲'], ['u2', '乙']]);

    saveUser('u2', '丙');
    expect((await nameOf('u2', '丙')).size).toBe(2);
    await deleteApp(app);
  });
});

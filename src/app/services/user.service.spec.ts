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

import { normalizeRegistrationEmail, telegramProfileUrl, toMillis, User, UserService } from './user.service';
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

  describe('createUser', () => {
    const authUser = { uid: 'new-user', email: 'new@example.com' };
    let steps: string[];
    let transactionSet: jasmine.Spy;
    let deleteUserSpy: jasmine.Spy;

    function setup(existingUsers: Partial<User>[], maxUsers = 10) {
      steps = [];
      transactionSet = jasmine.createSpy('set');
      deleteUserSpy = jasmine.createSpy('deleteUser').and.resolveTo();
      Object.assign(service._fn, {
        collection: () => 'users',
        doc: (_: unknown, ...path: string[]) => path.join('/'),
        createUserWithEmailAndPassword: async () => {
          steps.push('auth');
          return { user: authUser };
        },
        getDocs: async () => {
          steps.push('read-users');
          return { docs: existingUsers.map((user) => ({ data: () => user })) };
        },
        runTransaction: (_: unknown, update: (transaction: unknown) => Promise<void>) =>
          update({ get: async () => ({ data: () => ({ maxUsers }) }), set: transactionSet }),
        deleteUser: deleteUserSpy,
      });
    }

    const register = () => firstValueFrom(service.createUser(' New@Example.com ', 'secret', ' 新同仁 '));

    it('先建立登入帳號再讀取 users，之後的註冊者為一般使用者', async () => {
      setup([{ email: 'first@example.com' }]);
      await register();

      expect(steps).toEqual(['auth', 'read-users']);
      expect(transactionSet).toHaveBeenCalledOnceWith(
        'users/new-user',
        jasmine.objectContaining({ email: 'new@example.com', name: '新同仁', role: 'user', remainingLeaveHours: 0 })
      );
      expect(deleteUserSpy).not.toHaveBeenCalled();
    });

    it('第一位註冊者成為管理員並建立 adminBootstrap', async () => {
      setup([]);
      await register();

      expect(transactionSet).toHaveBeenCalledWith('users/new-user', jasmine.objectContaining({ role: 'admin' }));
      expect(transactionSet).toHaveBeenCalledWith(
        'systemConfig/adminBootstrap',
        jasmine.objectContaining({ adminUid: 'new-user' })
      );
    });

    it('離職者不占用授權人數', async () => {
      setup([{ email: 'left@example.com', exitDate: ts(1) as unknown as User['exitDate'] }], 1);
      await register();

      expect(transactionSet).toHaveBeenCalled();
    });

    it('電子郵件重複或人數已滿時拒絕並刪除剛建立的登入帳號', async () => {
      setup([{ email: 'new@example.com' }]);
      await expectAsync(register()).toBeRejectedWithError('電子郵件已存在');
      expect(deleteUserSpy).toHaveBeenCalledOnceWith(authUser);

      setup([{ email: 'first@example.com' }], 1);
      await expectAsync(register()).toBeRejectedWithError(/最大使用者數量/);
      expect(deleteUserSpy).toHaveBeenCalledOnceWith(authUser);
      expect(transactionSet).not.toHaveBeenCalled();
    });

    it('清除登入帳號失敗時仍回報原本的錯誤', async () => {
      setup([{ email: 'new@example.com' }]);
      deleteUserSpy.and.rejectWith(new Error('network'));

      await expectAsync(register()).toBeRejectedWithError('電子郵件已存在');
    });

    it('登入帳號建立失敗時不讀取也不刪除', async () => {
      setup([]);
      service._fn.createUserWithEmailAndPassword = async () => { throw new Error('auth/email-already-in-use'); };

      await expectAsync(register()).toBeRejectedWithError('auth/email-already-in-use');
      expect(steps).toEqual([]);
      expect(deleteUserSpy).not.toHaveBeenCalled();
    });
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

describe('telegramProfileUrl', () => {
  it('只為合法使用者名稱建立 t.me 連結', () => {
    expect(telegramProfileUrl('@ops_user')).toBe('https://t.me/ops_user');
    expect(telegramProfileUrl('invalid-name')).toBeNull();
    expect(telegramProfileUrl('')).toBeNull();
  });
});

describe('normalizeRegistrationEmail', () => {
  it('與 Firebase Auth 相同：去除前後空白並轉小寫', () => {
    expect(normalizeRegistrationEmail('  Mixed.Case@Example.COM ')).toBe('mixed.case@example.com');
    expect(normalizeRegistrationEmail(undefined)).toBe('');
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

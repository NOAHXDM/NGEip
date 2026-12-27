import { Injectable, inject, EnvironmentInjector, runInInjectionContext } from '@angular/core';
import {
  Auth,
  User as FirebaseUser,
  authState,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut,
} from '@angular/fire/auth';
import {
  FieldValue,
  Firestore,
  Timestamp,
  collection,
  collectionData,
  doc,
  DocumentSnapshot,
  fromRef,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  updateDoc,
  where,
} from '@angular/fire/firestore';
import { Functions, httpsCallable } from '@angular/fire/functions';
import { subMonths, subYears } from 'date-fns';
import {
  catchError,
  combineLatest,
  distinctUntilChanged,
  filter,
  from,
  map,
  Observable,
  of,
  shareReplay,
  startWith,
  switchMap,
} from 'rxjs';

import { ClockService } from './clock.service';
import { StorageService } from './storage.service';
import { TimezoneService } from './timezone.service';

export const TELEGRAM_USERNAME_PATTERN = /^@?[A-Za-z0-9_]{5,32}$/;

export const USER_NAME_MAX_LENGTH = 50;

export function normalizeEmail(value: string | null | undefined): string {
  return (value || '').trim().toLowerCase();
}

export function normalizeTelegramUsername(value: string | null | undefined): string {
  return (value || '').trim().replace(/^@/, '');
}

export function telegramProfileUrl(value: string | null | undefined): string | null {
  const username = normalizeTelegramUsername(value);
  return TELEGRAM_USERNAME_PATTERN.test(username)
    ? `https://t.me/${username}`
    : null;
}

/** Firestore Timestamp（或 Date）轉毫秒；空值為 null。 */
export function toMillis(value: unknown): number | null {
  if (!value) return null;
  if (value instanceof Date) return value.getTime();
  const candidate = value as { toMillis?: () => number };
  return typeof candidate.toMillis === 'function' ? candidate.toMillis() : null;
}

export function isActiveMember(user: Pick<User, 'exitDate'> | undefined, now: Date): boolean {
  if (!user) return false;
  const exitDate: unknown = user.exitDate;
  if (exitDate === undefined || exitDate === null || exitDate === '') return true;
  const exitMillis = toMillis(exitDate);
  return exitMillis !== null && exitMillis > now.getTime();
}

interface Session {
  access: 'loading' | 'signed-out' | 'denied' | 'active';
  user?: User;
}

@Injectable({
  providedIn: 'root',
})
export class UserService {
  private readonly auth = inject(Auth);
  private readonly firestore: Firestore = inject(Firestore);
  private readonly injector = inject(EnvironmentInjector);
  private readonly clock = inject(ClockService);
  private readonly authState$: Observable<FirebaseUser | null> = authState(
    this.auth
  );
  private readonly session$: Observable<Session> = this.authState$.pipe(
    switchMap((user) =>
      user
        ? this.memberSession(user.uid).pipe(startWith<Session>({ access: 'loading' }))
        : of<Session>({ access: 'signed-out' })
    ),
    shareReplay(1)
  );
  readonly access$ = this.session$.pipe(
    map(({ access }) => access),
    filter((access) => access !== 'loading'),
    distinctUntilChanged()
  );
  readonly currentUser$ = this.session$.pipe(
    map(({ user }) => user),
    filter((user) => user !== undefined)
  );
  readonly list$ = this.session$.pipe(
    map(({ user }) => user?.uid),
    distinctUntilChanged(),
    switchMap((uid) =>
      uid
        ? combineLatest([
            this.currentUser$,
            runInInjectionContext(this.injector, () =>
              collectionData(
                query(collection(this.firestore, 'users'), orderBy('startDate', 'asc')),
                { idField: 'uid' }
              )
            ) as Observable<User[]>,
          ]).pipe(catchError(() => of(null)))
        : of(null)
    ),
    map((data) => {
      if (!data) return null;
      const [currentUser, users] = data;
      return [currentUser, ...users.filter((user) => user.uid !== currentUser.uid)];
    }),
    shareReplay(1),
    filter((users) => users !== null)
  );
  readonly namesByUid$ = this.list$.pipe(
    map((users) => new Map(users.map((user) => [user.uid!, user.name]))),
    shareReplay(1)
  );
  readonly isAdmin$ = this.currentUser$.pipe(
    map((user) => user.role == 'admin')
  );
  readonly timezoneService = inject(TimezoneService);
  private readonly storageService = inject(StorageService);

  /**
   * Firestore 模組層級函式的 seam：以 instance 屬性持有，供單元測試直接覆寫攔截，
   * 規避 ES module 匯出 non-configurable 無法 spyOn 的限制（與 evaluation 服務同策略）。
   */
  readonly _fn = {
    doc,
    httpsCallable,
    sendPasswordResetEmail,
    updateDoc,
  };

  createAccount(name: string, email: string): Observable<void> {
    const data = { name: name.trim(), email: normalizeEmail(email) };
    return from(this.callable<typeof data, { uid: string }>('createUserAccount')(data)).pipe(map(() => undefined));
  }

  sendPasswordReset(email: string): Observable<void> {
    return from(this._fn.sendPasswordResetEmail(this.auth, normalizeEmail(email)));
  }

  /**
   * 基本資料（含暱稱）經 `updateUserProfile` callable 於同一交易儲存，
   * 由伺服器驗證本人／管理員權限、欄位白名單與暱稱唯一性（Rules 禁止前端直接寫 nickname）。
   */
  updateUser(user: User) {
    const data = {
      uid: user.uid!,
      name: user.name,
      phone: user.phone ?? '',
      birthday: toMillis(user.birthday),
      telegramUsername: normalizeTelegramUsername(user.telegramUsername),
      remoteWorkEligibility: user.remoteWorkEligibility,
      remoteWorkRecommender: user.remoteWorkRecommender ?? [],
      nickname: (user.nickname ?? '').trim(),
    };
    return from(this.callable<typeof data, { nickname: string }>('updateUserProfile')(data)).pipe(
      map((result) => result.data)
    );
  }

  updateUserPhotoUrl(user: User) {
    const docRef = this._fn.doc(this.firestore, 'users', user.uid!);
    const data = {
      photoUrl: user.photoUrl,
    };
    return from(this._fn.updateDoc(docRef, data));
  }

  /**
   * 進階資料經 `updateUserAdvancedProfile` callable 儲存：離職釋放暱稱、復職重新取得，
   * 衝突時整筆拒絕。離職時伺服器一併清除頭像參照，成功後再刪除 Storage 頭像檔
   * （孤兒檔清理第二道防線；清理失敗不影響離職流程，留待 storage-orphan-audit 兜底）。
   */
  updateUserAdvanced(user: User) {
    const data = {
      uid: user.uid!,
      jobRank: user.jobRank ?? '',
      jobTitle: user.jobTitle ?? '',
      role: user.role,
      startDate: toMillis(user.startDate),
      exitDate: toMillis(user.exitDate),
    };
    return from(
      this.callable<typeof data, { avatarCleared: boolean }>('updateUserAdvancedProfile')(data)
    ).pipe(
      switchMap((result) =>
        result.data.avatarCleared
          ? this.storageService.deleteAvatar(user.uid!).pipe(catchError(() => of(void 0)))
          : of(void 0)
      )
    );
  }

  private memberSession(uid: string): Observable<Session> {
    const snapshots$ = runInInjectionContext(this.injector, () =>
      fromRef(doc(this.firestore, 'users', uid), { includeMetadataChanges: true })
    ) as Observable<DocumentSnapshot>;
    return snapshots$.pipe(
      map((snapshot) => ({
        fromCache: snapshot.metadata.fromCache,
        user: snapshot.exists() ? ({ ...snapshot.data(), uid } as User) : undefined,
      })),
      filter(({ fromCache, user }) => !fromCache || isActiveMember(user, new Date())),
      map(({ user }) => user),
      switchMap((user) =>
        this.clock
          .select((now) => isActiveMember(user, now))
          .pipe(map((active): Session => (active ? { access: 'active', user } : { access: 'denied' })))
      ),
      catchError(() => of<Session>({ access: 'denied' }))
    );
  }

  private callable<Req, Res>(name: string) {
    // 延後取得 Functions，未用到 callable 的頁面與測試不需提供。
    return this._fn.httpsCallable<Req, Res>(this.injector.get(Functions), name);
  }

  updateRemainingLeaveHours(data: LeaveTransaction) {
    return from(
      runTransaction(this.firestore, async (transaction) => {
        const userRef = doc(this.firestore, 'users', data.uid!);
        const userSnapshot = await transaction.get(userRef);
        const leaveTransactionHistoryCollectionRef = collection(
          userRef,
          'leaveTransactionHistory'
        );
        const newleaveTransactionHistoryDocRef = doc(
          leaveTransactionHistoryCollectionRef
        );

        const { remainingLeaveHours } = userSnapshot.data() as User;
        const leaveTransactionHistory = {
          actionBy: data.actionBy,
          date: serverTimestamp(),
          hours: data.hours,
          reason: data.reason,
        };

        transaction
          .update(userRef, {
            remainingLeaveHours: remainingLeaveHours + data.hours,
          })
          .set(newleaveTransactionHistoryDocRef, leaveTransactionHistory);
      })
    );
  }

  leaveTransactionHistory(uid: string) {
    const oneYearAgo = subYears(new Date(), 1);

    return collectionData(
      query(
        collection(this.firestore, 'users', uid, 'leaveTransactionHistory'),
        where(
          'date',
          '>=',
          this.timezoneService.convertTimestampByClientTimezone(oneYearAgo)
        ),
        orderBy('date', 'desc')
      ),
      { idField: 'id' }
    ) as Observable<LeaveTransaction[]>;
  }

  login(email: string, password: string) {
    return from(signInWithEmailAndPassword(this.auth, email, password));
  }

  logout() {
    return from(signOut(this.auth));
  }

  getUsersWithinExitWindow(referenceDate: Date = new Date(), months = 2) {
    return this.list$.pipe(
      map((users) => this.filterUsersWithinExitWindow(users, referenceDate, months))
    );
  }

  filterUsersWithinExitWindow(
    users: User[],
    referenceDate: Date = new Date(),
    months = 2
  ): User[] {
    const cutoffDate = subMonths(referenceDate, months);
    return users.filter((user) => {
      if (!user.exitDate) return true;
      const exitDate = (user.exitDate as Timestamp).toDate();
      return exitDate >= cutoffDate;
    });
  }
}

export interface User {
  birthday?: Timestamp | FieldValue;
  email: string;
  jobRank?: string;
  jobTitle?: string;
  leaveTransactionHistory?: LeaveTransaction[]; // 休假交易紀錄
  name: string;
  phone?: string;
  photoUrl?: string;
  remainingLeaveHours: number; // 剩餘特休時數
  remoteWorkEligibility: 'N/A' | 'WFH2' | 'WFH4.5'; // 遠距工作資格
  remoteWorkRecommender: string[];
  role: 'admin' | 'user';
  startDate?: Timestamp | FieldValue; // 到職日
  telegramUsername?: string; // Telegram 使用者名稱（不含 @）
  nickname?: string; // 暱稱（選填）：在職同仁唯一，只能經 updateUserProfile callable 寫入
  exitDate?: Timestamp | FieldValue; // 離職日
  uid?: string;
}

export interface LeaveTransaction {
  actionBy: string;
  date: Timestamp | FieldValue;
  hours: number;
  reason: string;
  uid?: string;
}

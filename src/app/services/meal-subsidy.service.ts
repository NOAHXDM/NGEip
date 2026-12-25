import { inject, Injectable, EnvironmentInjector, runInInjectionContext } from '@angular/core';
import {
  collection,
  collectionData,
  doc,
  docData,
  Firestore,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  Timestamp,
  where,
  FieldValue,
} from '@angular/fire/firestore';
import { format } from 'date-fns';
import { from, Observable } from 'rxjs';

import { replaceMealDetails } from './meal-stats';

export class MealDateConflictError extends Error {
  constructor(readonly dateId: string) {
    super(`${dateId} 已有餐費紀錄`);
  }
}

@Injectable({
  providedIn: 'root',
})
export class MealSubsidyService {
  readonly firestore: Firestore = inject(Firestore);
  private readonly injector = inject(EnvironmentInjector);

  /**
   * 取得特定日期的餐點記錄
   */
  getDailyMeal(dateId: string): Observable<DailyMealRecord | undefined> {
    const docRef = doc(this.firestore, 'mealSubsidies', dateId);
    return runInInjectionContext(this.injector, () =>
      docData(docRef, { idField: 'id' }) as Observable<
        DailyMealRecord | undefined
      >
    );
  }

  /**
   * 依日期範圍查詢餐點記錄
   */
  searchByDateRange(
    startDate: Date,
    endDate: Date
  ): Observable<DailyMealRecord[]> {
    const collectRef = collection(this.firestore, 'mealSubsidies');
    const startTimestamp = Timestamp.fromDate(startDate);
    const endTimestamp = Timestamp.fromDate(endDate);

    return collectionData(
      query(
        collectRef,
        where('date', '>=', startTimestamp),
        where('date', '<', endTimestamp),
        orderBy('date', 'desc')
      ),
      { idField: 'id' }
    ) as Observable<DailyMealRecord[]>;
  }

  /**
   * 儲存每日餐點記錄（含自動更新使用者月度統計）
   */
  saveDailyMeal(
    dateId: string,
    mealRecord: Omit<DailyMealRecord, 'id' | 'createdAt' | 'updatedAt'>,
    previousDateId?: string
  ): Observable<void> {
    const dateIds = [...new Set([dateId, previousDateId ?? dateId])];
    const recordRef = (id: string) => doc(this.firestore, 'mealSubsidies', id);
    const newStatsId = (userId: string) => `${userId}_${dateId.slice(0, 7)}`;

    return from(
      runTransaction(this.firestore, async (transaction) => {
        const snapshots = await Promise.all(dateIds.map((id) => transaction.get(recordRef(id))));
        if (dateId !== previousDateId && snapshots[0].exists()) {
          throw new MealDateConflictError(dateId);
        }
        const previous = snapshots
          .find((snapshot) => snapshot.exists())
          ?.data() as DailyMealRecord | undefined;

        const affectedStats = new Map<string, { userId: string; yearMonth: string }>();
        const addAffected = (meals: MealEntry[], yearMonth: string) =>
          meals.forEach(({ userId }) =>
            affectedStats.set(`${userId}_${yearMonth}`, { userId, yearMonth })
          );
        addAffected(previous?.meals ?? [], (previousDateId ?? dateId).slice(0, 7));
        addAffected(mealRecord.meals, dateId.slice(0, 7));

        const statsReads = await Promise.all(
          [...affectedStats].map(async ([statsId, owner]) => {
            const ref = doc(this.firestore, 'userMealStats', statsId);
            return { statsId, owner, ref, snapshot: await transaction.get(ref) };
          })
        );

        if (previousDateId && previousDateId !== dateId) {
          transaction.delete(recordRef(previousDateId));
        }
        transaction.set(recordRef(dateId), {
          ...mealRecord,
          createdAt: previous?.createdAt ?? serverTimestamp(),
          updatedAt: serverTimestamp(),
        });

        for (const { statsId, owner, ref, snapshot } of statsReads) {
          const added = mealRecord.meals
            .filter(({ userId }) => newStatsId(userId) === statsId)
            .map(({ amount }) => ({ date: dateId, amount }));
          const totals = replaceMealDetails(
            snapshot.data() as UserMealStats | undefined,
            dateIds,
            added
          );
          if (totals.mealCount > 0) {
            transaction.set(ref, { ...owner, ...totals, updatedAt: serverTimestamp() });
          } else {
            transaction.delete(ref);
          }
        }
      })
    );
  }

  /**
   * 取得使用者月度餐費統計
   */
  getUserMonthlyStats(
    userId: string,
    yearMonth: string
  ): Observable<UserMealStats | undefined> {
    const statsId = `${userId}_${yearMonth}`;
    const docRef = doc(this.firestore, 'userMealStats', statsId);
    return runInInjectionContext(this.injector, () =>
      docData(docRef, { idField: 'id' }) as Observable<
        UserMealStats | undefined
      >
    );
  }

  /**
   * 取得使用者年度餐費統計
   */
  getUserYearlyStats(
    userId: string,
    year: number
  ): Observable<UserMealStats[]> {
    const collectRef = collection(this.firestore, 'userMealStats');
    const yearPrefix = `${year}`;

    return collectionData(
      query(
        collectRef,
        where('userId', '==', userId),
        where('yearMonth', '>=', `${yearPrefix}-01`),
        where('yearMonth', '<=', `${yearPrefix}-12`),
        orderBy('yearMonth', 'asc')
      ),
      { idField: 'id' }
    ) as Observable<UserMealStats[]>;
  }

  /**
   * 格式化日期為 dateId (YYYY-MM-DD)
   */
  formatDateId(date: Date): string {
    return format(date, 'yyyy-MM-dd');
  }
}

export interface DailyMealRecord {
  id?: string;
  date: Timestamp | FieldValue;
  dayOfWeek: number;
  meals: MealEntry[];
  dailyTotal: number;
  userIds: string[];
  createdAt: Timestamp | FieldValue;
  updatedAt: Timestamp | FieldValue;
}

export interface MealEntry {
  userId: string;
  orderContent: string;
  amount: number;
}

export interface UserMealStats {
  id?: string;
  userId: string;
  yearMonth: string;
  totalAmount: number;
  mealCount: number;
  details: {
    date: string;
    amount: number;
  }[];
  updatedAt: Timestamp | FieldValue;
}

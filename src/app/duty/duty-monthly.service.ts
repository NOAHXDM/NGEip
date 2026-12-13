import { inject, Injectable } from '@angular/core';
import {
  collection,
  doc,
  Firestore,
  getDoc,
  getDocs,
  query,
  where,
} from '@angular/fire/firestore';
import { Functions, httpsCallable } from '@angular/fire/functions';

import { DutyDay, DutyMonth, DutySyncResult, DutySyncState } from './duty.models';

/** 前端等候同步結果的上限：Function 150 秒＋網路餘裕。 */
export const SYNC_CALL_TIMEOUT_MS = 165_000;

/**
 * 已同步班表的讀取與手動同步。只做一次性讀取（getDoc／getDocs），不建立 onSnapshot 監聽；
 * 本次瀏覽讀過的月份以月份為 key 快取，同步成功後清除該月重讀。
 */
@Injectable({ providedIn: 'root' })
export class DutyMonthlyService {
  private readonly firestore = inject(Firestore);
  private readonly functions = inject(Functions);
  private readonly monthCache = new Map<string, Promise<DutyMonth>>();

  /** Firebase 模組函式的 seam，供單元測試覆寫（與其他服務同策略）。 */
  readonly _fn = { collection, doc, getDoc, getDocs, query, where, httpsCallable };

  getMonth(month: string): Promise<DutyMonth> {
    const cached = this.monthCache.get(month);
    if (cached) return cached;
    const pending = this.loadMonth(month);
    this.monthCache.set(month, pending);
    // 讀取失敗不留在快取，重新載入時重試。
    pending.catch(() => this.monthCache.delete(month));
    return pending;
  }

  /** 今日值班面板：並行讀取當天日文件與當月同步狀態。 */
  async getDay(date: string): Promise<{ day: DutyDay | null; state: DutySyncState | null }> {
    const { doc, getDoc } = this._fn;
    const [daySnap, stateSnap] = await Promise.all([
      getDoc(doc(this.firestore, 'dutyRosterDays', date)),
      getDoc(doc(this.firestore, 'dutySyncState', date.slice(0, 7))),
    ]);
    return {
      day: daySnap.exists() ? ({ id: daySnap.id, ...daySnap.data() } as DutyDay) : null,
      state: stateSnap.exists() ? (stateSnap.data() as DutySyncState) : null,
    };
  }

  async sync(month: string): Promise<DutySyncResult> {
    const callable = this._fn.httpsCallable<{ month: string }, DutySyncResult>(
      this.functions, 'syncMonthlyDuty', { timeout: SYNC_CALL_TIMEOUT_MS },
    );
    const result = await callable({ month });
    this.invalidate(month);
    return result.data;
  }

  invalidate(month: string): void {
    this.monthCache.delete(month);
  }

  private async loadMonth(month: string): Promise<DutyMonth> {
    const { collection, doc, getDoc, getDocs, query, where } = this._fn;
    const [daysSnap, stateSnap] = await Promise.all([
      getDocs(query(collection(this.firestore, 'dutyRosterDays'), where('month', '==', month))),
      getDoc(doc(this.firestore, 'dutySyncState', month)),
    ]);
    const days = daysSnap.docs
      .map((d) => ({ id: d.id, ...d.data() }) as DutyDay)
      .sort((a, b) => a.id.localeCompare(b.id));
    return { month, days, state: stateSnap.exists() ? (stateSnap.data() as DutySyncState) : null };
  }
}

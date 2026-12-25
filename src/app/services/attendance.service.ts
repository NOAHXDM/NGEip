import { inject, Injectable } from '@angular/core';
import {
  DocumentReference,
  FieldValue,
  Firestore,
  Timestamp,
  addDoc,
  and,
  collection,
  collectionData,
  doc,
  getDocsFromServer,
  limit,
  or,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  where,
} from '@angular/fire/firestore';
import {
  from,
  map,
  Observable,
  of,
  ReplaySubject,
  share,
  switchMap,
  timer,
} from 'rxjs';

import { User } from './user.service';
import { canApproveAttendance } from '../utils/attendance-permission';
import { TimezoneService } from './timezone.service';
import { AttachmentService } from './attachment.service';
import { AttachmentMetadata } from '../attachments/attachment.models';
import { ClockService } from './clock.service';
import {
  DateRange,
  dayOf,
  isSameRange,
  monthOf,
  previousMonthOf,
  weekOf,
} from '../utils/date-range';
import { serverCollectionData } from '../utils/server-snapshots';

export const RELATIVE_RANGE_LISTENER_GRACE_MS = 5 * 60_000;

const LIMIT_TO_AVOID_SHARING_LISTENER_CACHE = 10_000;

@Injectable({
  providedIn: 'root',
})
export class AttendanceService {
  readonly firestore: Firestore = inject(Firestore);
  readonly timezoneService = inject(TimezoneService);
  private readonly attachmentService = inject(AttachmentService);
  private readonly clock = inject(ClockService);
  readonly typeList = Object.keys(AttendanceType)
    .filter((key) => isNaN(Number(key)))
    .map((key) => {
      return {
        text: ATTENDANCE_TYPE_LABELS[AttendanceType[key as keyof typeof AttendanceType]],
        value: AttendanceType[key as keyof typeof AttendanceType],
      } as SelectOption;
    });
  readonly reasonPriorityList = Object.keys(ReasonPriority)
    .filter((key) => isNaN(Number(key)))
    .map((key) => {
      return {
        text: REASON_PRIORITY_LABELS[ReasonPriority[key as keyof typeof ReasonPriority]],
        value: ReasonPriority[key as keyof typeof ReasonPriority],
      } as SelectOption;
    });
  readonly currentDay$ = this.searchWithin(dayOf);
  readonly currentWeek$ = this.searchWithin(weekOf);
  readonly currentMonth$ = this.searchWithin(monthOf);
  readonly previousMonth$ = this.searchWithin(previousMonthOf);

  create(formValue: any, actionBy: string, files: readonly File[] = []) {
    const data = {
      ...formValue,
      startDateTime: this.timezoneService.convertTimestampByClientTimezone(formValue.startDateTime),
      endDateTime: this.timezoneService.convertTimestampByClientTimezone(formValue.endDateTime),
    };

    return this.attachmentService.createRequest({
      kind: 'attendance', collectionName: 'attendanceLogs', data,
      actorUid: actionBy, files,
    });
  }

  update(
    formValue: any,
    originValue: any,
    actionBy: string,
    files: File[] = [],
    removedAttachmentIds: string[] = []
  ): Observable<any> {
    const data = {
      ...formValue,
      startDateTime: this.timezoneService.convertTimestampByClientTimezone(formValue.startDateTime),
      endDateTime: this.timezoneService.convertTimestampByClientTimezone(formValue.endDateTime),
    };
    const diff = this.diff(data, originValue);
    if (!diff && !files.length && !removedAttachmentIds.length) {
      return of(null);
    }
    // 只有附件異動時仍需進入 transaction；空 patch 只寫 attachments、updatedAt 與附件專屬 audit。
    return this.attachmentService.updateRequest({
      kind: 'attendance', collectionName: 'attendanceLogs', requestId: originValue.id,
      patch: diff ?? {}, ownerUid: originValue.userId, actorUid: actionBy,
      changes: {
        existingAttachmentIds: (originValue.attachments ?? []).map((attachment: AttachmentMetadata) => attachment.id),
        newFiles: files,
        removedAttachmentIds,
      },
    }).pipe(map(() => true));
  }

  updateStatus(
    data: AttendanceLog,
    status: 'pending' | 'approved' | 'rejected',
    actionBy: string
  ) {
    const diff = { status };
    const auditTrail: AttendanceLogAuditTrail = {
      action: '更新',
      actionBy: actionBy,
      actionDateTime: serverTimestamp(),
      content: this.maskCotent(diff),
    };

    return from(
      runTransaction(this.firestore, async (transaction) => {
        const attendanceLogDocRef = doc(this.firestore, 'attendanceLogs', data.id!);
        const currentSnapshot = await transaction.get(attendanceLogDocRef);
        if (!currentSnapshot.exists()) throw new Error('申請已不存在，請重新整理。');
        const current = { ...currentSnapshot.data(), id: data.id } as AttendanceLog;
        if (current.status !== data.status || current.type !== data.type || current.callout !== data.callout) {
          throw new Error('申請資料已變更，請重新整理後再審核。');
        }
        if (current.type === AttendanceType.Overtime && status === 'approved') {
          const actor = await transaction.get(doc(this.firestore, 'users', actionBy));
          const callout = current.callout
            ? await transaction.get(doc(this.firestore, 'users', current.callout)) : null;
          if (!canApproveAttendance(current, { ...actor.data(), uid: actionBy } as User,
            callout?.exists() ? [{ ...callout.data(), uid: current.callout } as User] : [])) {
            throw new Error('無法核准：請確認申請為待審、通報資料完整，且你是現任通報人或管理員。');
          }
        }
        const leaveTransactionHistory =
          this.shouldUpdateUserRemainingLeaveHours(current, status, actionBy);
        if (leaveTransactionHistory) {
          const userRef = doc(this.firestore, 'users', data.userId);
          const userSnapshot = await transaction.get(userRef);
          const { remainingLeaveHours } = userSnapshot.data() as User;
          if (remainingLeaveHours + leaveTransactionHistory.hours < 0) {
            throw new Error('特休時數不足');
          }

          const leaveTransactionHistoryCollectionRef = collection(
            userRef,
            'leaveTransactionHistory'
          );
          const newleaveTransactionHistoryDocRef = doc(
            leaveTransactionHistoryCollectionRef
          );

          transaction
            .update(userRef, {
              remainingLeaveHours:
                remainingLeaveHours + leaveTransactionHistory.hours,
              lastAttendanceLeaveAdjustmentId: data.id,
              lastAttendanceLeaveAdjustmentBy: actionBy,
            })
            .set(newleaveTransactionHistoryDocRef, leaveTransactionHistory);
        }

        const auditTrailRef = doc(
          collection(attendanceLogDocRef, 'auditTrail')
        );
        transaction
          .update(attendanceLogDocRef, diff)
          .set(auditTrailRef, auditTrail);
      })
    );
  }

  private shouldUpdateUserRemainingLeaveHours(
    data: AttendanceLog,
    status: 'pending' | 'approved' | 'rejected',
    actionBy: string
  ) {
    const deduct = data.status == 'pending' && status == 'approved';
    const add = data.status == 'approved' && status == 'pending';
    if (data.type == AttendanceType.AnnualLeave && (add || deduct)) {
      return {
        actionBy: actionBy,
        attendanceId: data.id,
        date: serverTimestamp(),
        hours: deduct ? 0 - data.hours : data.hours,
        reason: `來自出勤申請#${data.id}`,
        statusChange: `${data.status}->${status}`,
      };
    }

    return null;
  }

  search(startDateTime: Date, endDateTime: Date) {
    return serverCollectionData<AttendanceLog>(this.overlappingLogs(startDateTime, endDateTime));
  }

  searchFromServer(startDateTime: Date, endDateTime: Date) {
    const unsharedQuery = query(
      this.overlappingLogs(startDateTime, endDateTime),
      limit(LIMIT_TO_AVOID_SHARING_LISTENER_CACHE),
    );
    return from(getDocsFromServer(unsharedQuery)).pipe(
      map((snapshot) => snapshot.docs.map((log) => log.data())),
    );
  }

  private overlappingLogs(startDateTime: Date, endDateTime: Date) {
    const startTimestamp = this.timezoneService.convertTimestampByClientTimezone(startDateTime);
    const endTimestamp = this.timezoneService.convertTimestampByClientTimezone(endDateTime);

    const collectRef = collection(this.firestore, 'attendanceLogs');
    return query(
      collectRef,
      or(
        and(
          where('startDateTime', '>=', startTimestamp),
          where('startDateTime', '<', endTimestamp)
        ),
        and(
          where('endDateTime', '>=', startTimestamp),
          where('endDateTime', '<', endTimestamp)
        ),
        and(
          where('startDateTime', '<=', startTimestamp),
          where('endDateTime', '>=', endTimestamp)
        )
      ),
      orderBy('startDateTime', 'desc')
    );
  }

  private searchWithin(rangeOf: (now: Date) => DateRange) {
    return this.clock.select(rangeOf, isSameRange).pipe(
      switchMap(({ start, endExclusive }) => this.search(start, endExclusive)),
      share({
        connector: () => new ReplaySubject(1),
        resetOnRefCountZero: () => timer(RELATIVE_RANGE_LISTENER_GRACE_MS),
      }),
    );
  }

  getTimeFilter(startDateTime: Date, endDateTime: Date) {
    const startFilterTime = new Date(startDateTime);
    startFilterTime.setHours(0, 0, 0, 0);

    const endFilterTime = new Date(endDateTime);
    endFilterTime.setDate(endFilterTime.getDate() + 1);
    endFilterTime.setHours(0, 0, 0, 0);
    return this.search(startFilterTime, endFilterTime);
  }

  addAuditTrail(
    docRef: DocumentReference,
    auditTrail: AttendanceLogAuditTrail
  ) {
    return from(addDoc(collection(docRef, 'auditTrail'), auditTrail));
  }

  getAuditTrail(id: string) {
    const attendanceLogRef = doc(this.firestore, 'attendanceLogs', id);
    const auditTrailCollection = collection(attendanceLogRef, 'auditTrail');
    return collectionData(
      query(auditTrailCollection, orderBy('actionDateTime', 'desc')),
      { idField: 'id' }
    );
  }

  private diff(targetValue: any, originValue: any) {
    return diffAttendance(targetValue, originValue);
  }

  private maskCotent(diff: any) {
    const masked = { ...diff };
    if (masked.callout) {
      masked.callout = maskString(masked.callout);
    }
    if (masked.proxyUserId) {
      masked.proxyUserId = maskString(masked.proxyUserId);
    }
    if (masked.userId) {
      masked.userId = maskString(masked.userId);
    }

    return JSON.stringify(masked);

    function maskString(str: string) {
      return str.replace(
        /^(.{3})(.*)(.{3})$/,
        (_match, p1, p2, p3) => `${p1}${'*'.repeat(p2.length)}${p3}`
      );
    }
  }
}

/**
 * 計算表單與原始申請的差異。舊文件缺少的欄位（例如 010 前沒有 proxyUserId、
 * 歷史加班沒有 callout）在表單中是空值，不視為異動；否則純附件更新會夾帶
 * 空字串欄位，被 Rules 判定為內容編輯而要求補正通報人。
 */
export function diffAttendance(targetValue: any, originValue: any): Record<string, unknown> | null {
  const target = {
    ...targetValue,
    startDateTime: targetValue.startDateTime.valueOf(),
    endDateTime: targetValue.endDateTime.valueOf(),
  };
  const origin = {
    ...originValue,
    startDateTime: originValue.startDateTime.valueOf(),
    endDateTime: originValue.endDateTime.valueOf(),
  };

  const diff = {} as Record<string, unknown>;
  let changed = false;
  Object.keys(target).forEach((key) => {
    const missingInOrigin = !(key in origin) || origin[key] === undefined;
    if (missingInOrigin && (target[key] === '' || target[key] === null || target[key] === undefined)) {
      return;
    }
    if (target[key] != origin[key]) {
      diff[key] = key === 'startDateTime' || key === 'endDateTime' ? targetValue[key] : target[key];
      changed = true;
    }
  });

  return changed ? diff : null;
}

export interface AttendanceLog {
  auditTrail: AttendanceLogAuditTrail[];
  callout?: string; // 加班通報人；新增必填，歷史申請可能缺省
  endDateTime: Timestamp | FieldValue;
  hours: number;
  id?: string;
  proxyUserId?: string;
  reason: string;
  reasonPriority?: ReasonPriority;
  startDateTime: Timestamp | FieldValue;
  status: 'pending' | 'approved' | 'rejected';
  type: AttendanceType;
  userId: string;
  attachments?: AttachmentMetadata[];
}

export enum AttendanceType {
  SickLeave = 1, // 病假
  PersonalLeave = 2, // 事假
  Overtime = 3, // 加班
  AnnualLeave = 4, // 特休
  RemoteWork = 5, // 遠距工作
  MenstrualLeave = 6, // 生理假
  BereavementLeave = 7, // 喪假
  OfficialLeave = 8, // 公假
  MarriageLeave = 9, // 婚假
  MaternityLeave = 10, // 產假
  PaternityLeave = 11, // 陪產假
}

enum ReasonPriority {
  OnlineDisaster = 1, // 線上災難
  UnscheduledTask = 2, // 插件
  UrgentRoutine = 3, // 緊迫的例行
  Compensatory = 4, // 補時數
  Creative = 5, // 創意性質
}

/** 顯示名稱與既有 enum 數值分離，歷史資料不需轉換。 */
export const ATTENDANCE_TYPE_LABELS: Record<AttendanceType, string> = {
  [AttendanceType.SickLeave]: '病假',
  [AttendanceType.PersonalLeave]: '事假',
  [AttendanceType.Overtime]: '加班',
  [AttendanceType.AnnualLeave]: '特休',
  [AttendanceType.RemoteWork]: '遠距工作',
  [AttendanceType.MenstrualLeave]: '生理假',
  [AttendanceType.BereavementLeave]: '喪假',
  [AttendanceType.OfficialLeave]: '公假',
  [AttendanceType.MarriageLeave]: '婚假',
  [AttendanceType.MaternityLeave]: '產假',
  [AttendanceType.PaternityLeave]: '陪產假',
};

const REASON_PRIORITY_LABELS: Record<ReasonPriority, string> = {
  [ReasonPriority.OnlineDisaster]: '線上系統緊急事故',
  [ReasonPriority.UnscheduledTask]: '臨時交辦事項',
  [ReasonPriority.UrgentRoutine]: '緊急例行工作',
  [ReasonPriority.Compensatory]: '補足工時',
  [ReasonPriority.Creative]: '創新與改善工作',
};

interface AttendanceLogAuditTrail {
  /** 舊資料（英文）與新資料（中文）皆合法，顯示層統一用 getActionLabel() 轉換 */
  action: 'create' | 'update' | '建立' | '更新';
  actionBy: string;
  actionDateTime: Timestamp | FieldValue;
  content?: string;
  id?: string;
}

export interface SelectOption {
  text: string;
  value: number;
}

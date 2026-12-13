import { Timestamp } from '@angular/fire/firestore';

/** `dutyRosterDays[].infraPeople`：試算表姓名對 users 的同步快照。 */
export interface InfraPerson {
  name: string;
  uid?: string;
  jobTitle?: string;
  nickname?: string;
}

/** `other[].resolved`：nickname 為日曆原文；userNickname 為對到同仁當時的暱稱快照。 */
export interface ResolvedMember {
  nickname: string;
  uid?: string;
  name?: string;
  jobTitle?: string;
  userNickname?: string;
}

export interface OtherOnCall {
  source: string;
  title: string;
  members: string[];
  resolved: ResolvedMember[];
  htmlLink?: string;
  sourceEventId: string;
}

export interface DutyDay {
  /** 文件 ID：`YYYY-MM-DD`（Asia/Taipei）。 */
  id: string;
  date?: Timestamp;
  month: string;
  /** 放假日只看同步後的值：true 套放假日樣式；false／null 照一般日子。 */
  isDayOff: boolean | null;
  infraEarly: string[];
  infraMiddle: string[];
  infraOnCall: string[];
  infraPeople: InfraPerson[];
  infraDayDetail?: { name: string; code: string }[];
  other: OtherOnCall[];
}

export interface DutySyncAttempt {
  at?: Timestamp;
  actor?: string;
  ok: boolean;
  errorCode?: string;
  skipped?: string;
}

export interface DutySyncState {
  lastSyncedAt?: Timestamp;
  syncedBy?: string;
  added?: number;
  updated?: number;
  unmappedNicknames?: string[];
  warnings?: string[];
  lastAttempt?: DutySyncAttempt;
  holidayCalendarAvailable?: boolean;
  sourceSheet?: string;
  sourceCalendarId?: string;
}

export interface DutyMonth {
  month: string;
  days: DutyDay[];
  state: DutySyncState | null;
}

/** 手動同步 callable 的回傳（只含四個鍵）。 */
export interface DutySyncResult {
  added: number;
  updated: number;
  unmappedNicknames: string[];
  warnings: string[];
}

import { DutyDay, DutySyncState } from '../duty.models';

/** 範例姓名均為隨機產生。 */
export function dutyDay(overrides: Partial<DutyDay> = {}): DutyDay {
  return {
    id: '2026-12-11',
    month: '2026-12',
    isDayOff: false,
    infraEarly: ['林雅婷'],
    infraMiddle: ['王小明'],
    infraOnCall: ['王小明', '陳建宏'],
    infraPeople: [
      { name: '王小明', uid: 'u-ming', jobTitle: 'Infrastructure', nickname: 'Ming' },
      { name: '林雅婷', uid: 'u-tina', jobTitle: 'Infrastructure', nickname: 'Tina' },
      { name: '陳建宏', uid: 'u-chen', jobTitle: 'Infrastructure' },
    ],
    infraDayDetail: [
      { name: '林雅婷', code: '早' },
      { name: '王小明', code: '中' },
      { name: '吳家豪', code: '休' },
    ],
    other: [
      {
        source: 'DM',
        title: 'Kevin/33',
        members: ['Kevin', '33'],
        resolved: [
          { nickname: 'Kevin', uid: 'u-kevin', name: '郭凱文', jobTitle: 'Backend Developer', userNickname: 'Kevin' },
          { nickname: '33' },
        ],
        htmlLink: 'https://calendar.google.com/event?eid=1',
        sourceEventId: 'e1',
      },
      {
        source: 'DM',
        title: 'nova/星星',
        members: ['nova', '星星'],
        resolved: [
          { nickname: 'nova', uid: 'u-nova', name: '徐思婷', userNickname: 'Nova' },
          { nickname: '星星', uid: 'u-star', name: '李佩珊', jobTitle: 'Database Administrator', userNickname: '星星' },
        ],
        sourceEventId: 'e2',
      },
    ],
    ...overrides,
  };
}

export function syncedState(overrides: Partial<DutySyncState> = {}): DutySyncState {
  return {
    lastSyncedAt: fakeTimestamp(Date.parse('2026-12-10T16:05:00Z')),
    syncedBy: 'schedule',
    added: 31,
    updated: 0,
    unmappedNicknames: ['33'],
    warnings: [],
    holidayCalendarAvailable: true,
    sourceSheet: 'https://docs.google.com/spreadsheets/d/sid/edit',
    lastAttempt: { ok: true, actor: 'schedule' },
    ...overrides,
  };
}

/** 測試用 Timestamp：只需 toDate／toMillis。 */
export function fakeTimestamp(millis: number): any {
  return { toDate: () => new Date(millis), toMillis: () => millis };
}

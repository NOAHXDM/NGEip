import { SubsidyType } from '../services/subsidy.service';
import {
  changedFields,
  formatLeaveHours,
  ineligibleReasonLabel,
  limitDisplayName,
  limitRuleNote,
  notificationViewState,
} from './profile-view';

describe('個人資料顯示邏輯（v12）', () => {
  it('通知狀態依原分支順序判定', () => {
    expect(notificationViewState(false, 'granted', true)).toBe('unsupported');
    expect(notificationViewState(true, 'granted', true)).toBe('enabled');
    expect(notificationViewState(true, 'denied', false)).toBe('denied');
    expect(notificationViewState(true, 'granted', false)).toBe('paused');
    expect(notificationViewState(true, 'default', false)).toBe('default');
  });

  it('只列出實際變更的欄位', () => {
    const saved = { name: '陳怡君', phone: '0912', birthday: new Date(1992, 4, 20), remoteWorkRecommender: ['a', 'b'] };
    expect(changedFields({ ...saved }, saved, ['name', 'phone', 'birthday', 'remoteWorkRecommender'])).toEqual([]);
    expect(changedFields({ ...saved, phone: '0913' }, saved, ['name', 'phone'])).toEqual(['phone']);
  });

  it('日期依時間值、陣列不計順序、空值視為相同', () => {
    const saved = { birthday: new Date(1992, 4, 20), list: ['a', 'b'], telegram: null };
    const current = { birthday: new Date(1992, 4, 20), list: ['b', 'a'], telegram: '' };
    expect(changedFields(current, saved, ['birthday', 'list', 'telegram'])).toEqual([]);
    expect(changedFields({ ...current, birthday: new Date(1992, 4, 21) }, saved, ['birthday'])).toEqual(['birthday']);
  });

  it('特休異動帶正負號', () => {
    expect(formatLeaveHours(80)).toBe('+80');
    expect(formatLeaveHours('-8')).toBe('−8');
    expect(formatLeaveHours(0.5)).toBe('+0.5');
    expect(formatLeaveHours(0)).toBe('0');
    expect(formatLeaveHours('abc')).toBe('abc');
  });

  it('額度名稱、不符原因與規則以繁中顯示', () => {
    expect(limitDisplayName(SubsidyType.Laptop, 'Laptop')).toBe('個人筆電');
    expect(limitDisplayName(99 as SubsidyType, 'Other')).toBe('Other');
    expect(ineligibleReasonLabel('Requires 1 year')).toBe('需滿一年');
    expect(ineligibleReasonLabel('')).toBe('不符合資格');
    expect(limitRuleNote(SubsidyType.HealthCheck, 12000, 6000)).toBe('每滿一年累積 NT$ 6,000，上限 NT$ 12,000');
    expect(limitRuleNote(SubsidyType.Training, 24000, 0)).toBe('與 AI 工具共用每週年 NT$ 24,000，無個別上限');
  });
});

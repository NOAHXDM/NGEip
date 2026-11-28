import { AttendanceType } from '../services/attendance.service';
import {
  CALLOUT_UNSET,
  calloutButtonLabel,
  calloutOptions,
  calloutSummary,
  knownName,
  matchesCalloutFilter,
} from './attendance-callout-filter';

describe('attendance callout filter（v13 加班通報篩選）', () => {
  const names: Record<string, string> = { me: '陳怡君', lin: '林子安', wang: '王柏宇', gone: '吳欣怡' };
  const nameOf = (uid: string) => names[uid] ?? '';
  const overtime = (callout?: string) => ({ type: AttendanceType.Overtime, callout });

  it('未設定條件時全部通過', () => {
    expect(matchesCalloutFilter({ type: AttendanceType.AnnualLeave }, new Set())).toBeTrue();
    expect(matchesCalloutFilter(overtime(), new Set())).toBeTrue();
  });

  it('條件啟用時排除非加班申請，即使帶有 callout', () => {
    const set = new Set(['lin']);
    expect(matchesCalloutFilter({ type: AttendanceType.AnnualLeave, callout: 'lin' }, set)).toBeFalse();
  });

  it('多個通報人之間為 OR', () => {
    const set = new Set(['lin', 'wang']);
    expect(matchesCalloutFilter(overtime('lin'), set)).toBeTrue();
    expect(matchesCalloutFilter(overtime('wang'), set)).toBeTrue();
    expect(matchesCalloutFilter(overtime('me'), set)).toBeFalse();
  });

  it('「未填通報人」只對應缺少 callout 的加班，並可與具名通報人並用', () => {
    expect(matchesCalloutFilter(overtime(), new Set(['lin']))).toBeFalse();
    expect(matchesCalloutFilter(overtime(''), new Set([CALLOUT_UNSET]))).toBeTrue();
    expect(matchesCalloutFilter(overtime('lin'), new Set([CALLOUT_UNSET]))).toBeFalse();
    const both = new Set([CALLOUT_UNSET, 'lin']);
    expect(matchesCalloutFilter(overtime(), both)).toBeTrue();
    expect(matchesCalloutFilter(overtime('lin'), both)).toBeTrue();
  });

  it('類型以字串保存時仍視為加班', () => {
    expect(matchesCalloutFilter({ type: '3' as unknown as AttendanceType, callout: 'lin' }, new Set(['lin']))).toBeTrue();
  });

  it('觸發器標籤：全部／我／姓名／未填通報人／N 人', () => {
    expect(calloutButtonLabel([], 'me', nameOf)).toBe('全部');
    expect(calloutButtonLabel(['me'], 'me', nameOf)).toBe('我');
    expect(calloutButtonLabel(['lin'], 'me', nameOf)).toBe('林子安');
    expect(calloutButtonLabel([CALLOUT_UNSET], 'me', nameOf)).toBe('未填通報人');
    expect(calloutButtonLabel(['lin', 'wang'], 'me', nameOf)).toBe('2 人');
  });

  it('摘要以頓號列出，查無姓名時不顯示空字串', () => {
    expect(calloutSummary(['me', 'lin', CALLOUT_UNSET], 'me', nameOf)).toBe('我、林子安、未填通報人');
    expect(calloutSummary(['unknown'], 'me', nameOf)).toBe('未知同仁');
  });

  it('選項：自己置頂，已保存但已不在名單的通報人附在最後並標示', () => {
    const users = [
      { uid: 'lin', name: '林子安' },
      { uid: 'me', name: '陳怡君' },
      { uid: 'wang', name: '王柏宇' },
    ];
    const { me, others } = calloutOptions(users, 'me', ['gone', 'lin', CALLOUT_UNSET, 'me'], nameOf);
    expect(me).toEqual({ uid: 'me', name: '陳怡君' });
    expect(others).toEqual([
      { uid: 'lin', name: '林子安' },
      { uid: 'wang', name: '王柏宇' },
      { uid: 'gone', name: '吳欣怡', departed: true },
    ]);
  });

  it('UserNamePipe 的查無符號「-」轉為空字串', () => {
    expect(knownName('-')).toBe('');
    expect(knownName('林子安')).toBe('林子安');
  });

  it('目前使用者不在名單時不顯示「我」', () => {
    expect(calloutOptions([{ uid: 'lin', name: '林子安' }], undefined, [], nameOf).me).toBeNull();
  });
});

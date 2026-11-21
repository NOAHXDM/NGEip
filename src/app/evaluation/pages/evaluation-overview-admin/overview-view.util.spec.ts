import { UserAttributeSnapshot } from '../../models/evaluation.models';
import {
  anomalyLabels,
  attributeBarPercent,
  displayAttribute,
  displayTotal,
  hasAnomaly,
  scoreGroups,
  sortSnapshots,
} from './overview-view.util';

const snap = (overrides: Partial<UserAttributeSnapshot>): UserAttributeSnapshot =>
  ({
    userId: 'u',
    totalScore: 40,
    attributes: { EXE: 7, INS: 6, ADP: 7, COL: 8, STB: 5, INN: 7 },
    validEvaluatorCount: 5,
    ...overrides,
  }) as UserAttributeSnapshot;

describe('overview-view.util', () => {
  it('displayTotal／displayAttribute：原始分數缺漏時退回校正後分數', () => {
    const s = snap({ rawTotalScore: 42, rawAttributes: { EXE: 9 } as never });
    expect(displayTotal(s, 'zscore')).toBe(40);
    expect(displayTotal(s, 'raw')).toBe(42);
    expect(displayTotal(snap({}), 'raw')).toBe(40);
    expect(displayAttribute(s, 'EXE', 'raw')).toBe(9);
    // 原始屬性缺該欄時退回校正後屬性
    expect(displayAttribute(s, 'INS', 'raw')).toBe(6);
    expect(displayAttribute(snap({}), 'INS', 'raw')).toBe(6);
    expect(displayAttribute(snap({ attributes: undefined as never }), 'EXE', 'zscore')).toBe(0);
  });

  it('sortSnapshots：未開排名時依姓名；排名時依欄位與方向，同分依姓名', () => {
    const rows = [
      { name: '王柏宇', snapshot: snap({ totalScore: 40, attributes: { EXE: 9 } as never }) },
      { name: '林子安', snapshot: snap({ totalScore: 43 }) },
      { name: '李佳蓉', snapshot: snap({ totalScore: 40 }) },
    ];
    const names = (r: typeof rows) => r.map((x) => x.name);
    expect(names(sortSnapshots(rows, { ranking: false, field: 'totalScore', order: 'desc', mode: 'zscore' })))
      .toEqual([...names(rows)].sort((a, b) => a.localeCompare(b, 'zh-Hant')));
    expect(names(sortSnapshots(rows, { ranking: true, field: 'totalScore', order: 'desc', mode: 'zscore' }))[0])
      .toBe('林子安');
    const asc = sortSnapshots(rows, { ranking: true, field: 'totalScore', order: 'asc', mode: 'zscore' });
    expect(asc[2].name).toBe('林子安');
    expect(names(asc).slice(0, 2)).toEqual(['李佳蓉', '王柏宇'].sort((a, b) => a.localeCompare(b, 'zh-Hant')));
    expect(sortSnapshots(rows, { ranking: true, field: 'EXE', order: 'desc', mode: 'zscore' })[0].name).toBe('王柏宇');
    expect(rows[0].name).toBe('王柏宇'); // 不修改原陣列
  });

  it('anomalyLabels／hasAnomaly', () => {
    const none = { anomalyFlags: { reciprocalHighScore: false, outlierEvaluator: false } };
    const both = { anomalyFlags: { reciprocalHighScore: true, outlierEvaluator: true } };
    expect(anomalyLabels(none)).toEqual([]);
    expect(anomalyLabels(both)).toEqual(['互惠高分對', '離群評核者']);
    expect(hasAnomaly([none])).toBeFalse();
    expect(hasAnomaly([none, both])).toBeTrue();
    expect(hasAnomaly(undefined)).toBeFalse();
  });

  it('scoreGroups：分成兩組並標示缺題', () => {
    const scores = { q1: 8, q2: 7, q3: 7, q4: 7, q5: 8, q6: 8, q7: 7, q8: 8, q9: 7 };
    expect(scoreGroups(scores)).toEqual(['8／7／7／7／8', '8／7／8／7／—']);
    expect(scoreGroups(undefined)).toEqual(['—／—／—／—／—', '—／—／—／—／—']);
  });

  it('attributeBarPercent：0–10 對應 0–100%，超出截斷', () => {
    expect(attributeBarPercent(7.5)).toBe(75);
    expect(attributeBarPercent(-1)).toBe(0);
    expect(attributeBarPercent(12)).toBe(100);
    expect(attributeBarPercent(Number.NaN)).toBe(0);
  });
});

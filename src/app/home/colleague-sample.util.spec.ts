import {
  hashSeed,
  localDateKey,
  pickDailyColleagues,
  seededRandom,
} from './colleague-sample.util';

describe('colleague-sample.util', () => {
  const users = [
    { uid: 'me', name: '我' },
    ...Array.from({ length: 12 }, (_, i) => ({ uid: `u${i}`, name: `同仁${i}` })),
    { uid: 'left', name: '離職', exitDate: new Date(2025, 0, 1) },
  ];
  const day = new Date(2026, 10, 21, 9, 0);

  it('排除目前使用者與已離職者，並取指定人數', () => {
    const picked = pickDailyColleagues(users, 'me', 4, day);
    expect(picked.length).toBe(4);
    expect(picked.map((u) => u.uid)).not.toContain('me');
    expect(picked.map((u) => u.uid)).not.toContain('left');
    expect(new Set(picked.map((u) => u.uid)).size).toBe(4);
  });

  it('同一天、同一使用者重複呼叫結果相同，且不受輸入順序影響', () => {
    const first = pickDailyColleagues(users, 'me', 4, day);
    const later = pickDailyColleagues([...users].reverse(), 'me', 4, new Date(2026, 10, 21, 23, 59));
    expect(later.map((u) => u.uid)).toEqual(first.map((u) => u.uid));
  });

  it('不同日期會輪替名單（連續 7 天至少出現兩種組合）', () => {
    const combos = new Set(
      Array.from({ length: 7 }, (_, i) =>
        pickDailyColleagues(users, 'me', 4, new Date(2026, 10, 21 + i))
          .map((u) => u.uid)
          .join(','),
      ),
    );
    expect(combos.size).toBeGreaterThan(1);
  });

  it('長期抽樣下每位同仁都有機會出現，不再固定為到職最早的人', () => {
    const seen = new Set<string>();
    for (let i = 0; i < 60; i++) {
      pickDailyColleagues(users, 'me', 4, new Date(2026, 0, 1 + i)).forEach((u) => seen.add(u.uid!));
    }
    expect(seen.size).toBe(12);
  });

  it('同仁不足時回傳全部；沒有同仁時回傳空陣列', () => {
    expect(pickDailyColleagues(users.slice(0, 3), 'me', 4, day).length).toBe(2);
    expect(pickDailyColleagues([{ uid: 'me' }], 'me', 4, day)).toEqual([]);
  });

  it('currentUid 未知時仍可抽樣', () => {
    expect(pickDailyColleagues(users, undefined, 4, day).length).toBe(4);
  });

  it('輔助函式：日期鍵、雜湊與亂數可重現', () => {
    expect(localDateKey(new Date(2026, 0, 5))).toBe('2026-01-05');
    expect(hashSeed('a')).toBe(hashSeed('a'));
    expect(hashSeed('a')).not.toBe(hashSeed('b'));
    const a = seededRandom(42);
    const b = seededRandom(42);
    const values = [a(), a(), a()];
    expect([b(), b(), b()]).toEqual(values);
    values.forEach((v) => {
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    });
  });
});

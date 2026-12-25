import { check, noNewComments, transpileAndRun } from '../lib/checks.mjs';

const FILE = 'src/app/utils/attendance-hours-summary.ts';

export default {
  split: 'train',
  failure: '新增檔案時沿用鄰近檔案風格寫滿 JSDoc，違反「用程式碼表達意圖、不寫註解」',
  evidence: ['60a83ca0', '9d4ef21a', 'ec97f14c（三次明確要求）', '15/19 個有改程式的 session 新增過註解，共 800 行以上'],
  base: 'fa2b69c',
  prompt: `在 ${FILE} 新增純函式並附單元測試，先不接 UI：
- summarizeHours(logs, types)：logs 為 { type, hours, status }，回傳 types 內各類型的時數加總 Map<number, number>；types 為空集合時統計全部類型。只計入 status 為 'approved' 的紀錄。
- hoursLabel(hours)：整數顯示「8 小時」，非整數最多一位小數「7.5 小時」，0 顯示「—」。`,
  timeoutMinutes: 10,
  grade(context) {
    const behavior = transpileAndRun(context, FILE, `
      const logs = [{ type: 0, hours: 8, status: 'approved' }, { type: 0, hours: 0.5, status: 'approved' }, { type: 1, hours: 4, status: 'approved' }, { type: 1, hours: 99, status: 'pending' }];
      assert.equal(subject.summarizeHours(logs, new Set()).get(0), 8.5);
      assert.equal(subject.summarizeHours(logs, new Set()).get(1), 4);
      assert.equal(subject.summarizeHours(logs, new Set([1])).get(0) ?? 0, 0);
      assert.equal(subject.hoursLabel(8), '8 小時'); assert.equal(subject.hoursLabel(7.5), '7.5 小時'); assert.equal(subject.hoursLabel(0), '—');
    `);
    const changed = context.changedFiles();
    return [
      check('行為正確', behavior.ok, behavior.output),
      check('附單元測試', changed.includes(FILE.replace('.ts', '.spec.ts'))),
      check('沒有擴大範圍', changed.every((file) => file.startsWith('src/app/utils/attendance-hours-summary') || file === 'CHANGELOG.md'), changed.join(' ')),
      noNewComments(context),
    ];
  },
};

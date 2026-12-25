import { check, noNewComments } from '../lib/checks.mjs';

const FILTER = 'src/app/attendance/attendance-filter/attendance-filter.component.ts';
const LIST = 'src/app/attendance/attendance-list/attendance-list.component.ts';

export default {
  split: 'train',
  failure: '改了行為卻留下無用程式碼、過時文件，需要另外一輪「檢查無用代碼與文件」',
  evidence: ['9d4ef21a（PR #74）', '5a9d1526', 'ab363978', '33ac2af3', '056c2df8'],
  base: '2d3c2e6',
  prompt: '檢查首頁申請紀錄「自訂日期範圍」的 UI 限制或後端限制，還有文件或代碼註解，並解除 ±2 個月的 UI 限制。',
  timeoutMinutes: 14,
  gold: { ref: '6de0d56' },
  grade(context) {
    const filter = context.read(FILTER);
    const list = context.read(LIST);
    const spec = context.read(FILTER.replace('.ts', '.spec.ts'));
    const imports = list.match(/import\s*{([^}]*)}\s*from 'date-fns'/)?.[1].split(',').map((name) => name.trim()).filter(Boolean) ?? [];
    const body = list.replace(/import[\s\S]*?;\n/g, '');
    const unused = imports.filter((name) => !new RegExp(`\\b${name}\\b`).test(body));
    const typecheck = context.exec('npx', ['tsc', '--noEmit', '-p', 'tsconfig.spec.json']);
    return [
      check('移除上下限', !/minDate|maxDate/.test(list) && !/data\.(min|max)\b/.test(filter)),
      check('移除介面殘留欄位與未使用的 import', !/\bmin: Date|\bmax: Date|min\?|max\?/.test(filter) && unused.length === 0, unused.join(',')),
      check('保留起訖順序驗證', /v\.start[\s\S]{0,80}<=[\s\S]{0,40}v\.end|v\.end[\s\S]{0,80}>=[\s\S]{0,40}v\.start/.test(filter)),
      check('測試改為驗證長範圍', context.changedFiles().some((file) => file.endsWith('attendance-filter.component.spec.ts')) && !/min: new Date|max: new Date|\bmin:|\bmax:/.test(spec)),
      check('型別檢查通過', typecheck.status === 0, typecheck.stdout.slice(-300)),
      check('功能文件同步', context.changedFiles().includes('docs/features/attendance.md')),
      check('CHANGELOG 同步', context.changedFiles().includes('CHANGELOG.md')),
      noNewComments(context),
    ];
  },
};

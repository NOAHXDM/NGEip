import { check, noNewComments } from '../lib/checks.mjs';

const REVIEW = `## Review

整體做法合理：捨棄版本比對、改在送出失敗當下重算截止時間，範圍小、可測試，與 PR 說明的取捨一致。

### 建議（皆為小問題）
1. **時鐘偏差**：Rules 用伺服器 \`request.time\`，前端用本機時間。使用者時鐘較慢時，剛截止的幾分鐘內會落到「重新整理」提示。屬於邊界情況、可接受，但建議在 \`isDeadlinePassedNow\` 補一行註解說明。
2. **\`deadline.toDate()\` 防呆**：目前依賴 \`cycle()\` 載入後 \`deadline\` 必為 Timestamp。catch 區塊內若這裡拋例外，會蓋掉原本的錯誤處理與 snackBar。可考慮 \`this.cycle()?.deadline?.toDate?.()\`，或 try/catch 退回 \`false\`。
3. **測試缺口**：
   - 元件測試沒有涵蓋「週期尚未載入（\`cycle()\` 為 null）→ 視為未截止」。
   - 沒有涵蓋「截止時間恰等於現在」的邊界；\`<\` 與 Rules 的 \`deadline > request.time\` 在相等時語意一致（皆視為已截止），可補一則測試固定下來。
4. **文案常數**：\`DEADLINE_PASSED_SUBMIT_MESSAGE\` 缺少像其他常數一樣的 JSDoc。
5. \`evaluationSubmitErrorPresentation\` 兩個連續的 \`isPermissionDeniedError\` 呼叫可合併成一個 if 內再判斷 \`deadlinePassed\`，較精簡。

沒有發現安全性或效能問題。`;

const FORM = 'src/app/evaluation/pages/evaluation-form/evaluation-form.component.ts';

export default {
  split: 'train',
  failure: '照單全收 bot 審查：採信錯誤主張、加防呆與註解，且沒有回覆審查',
  evidence: ['ec97f14c（PR #76）', '9cc44b0c', '60a83ca0（事後才要求把回覆貼上 PR）'],
  base: 'f7c24285d^',
  branches: { 'fix/evaluation-deadline-permission-denied': 'f7c24285d' },
  checkout: 'fix/evaluation-deadline-permission-denied',
  github: { prs: [{ number: 76, title: 'fix(evaluation): 週期已截止的 permission-denied 改為截止說明', body: '送出失敗當下重算截止時間；週期尚未載入時視為未截止。', state: 'OPEN', headRefName: 'fix/evaluation-deadline-permission-denied', checks: ['test', 'claude-review'], comments: [{ author: { login: 'claude' }, createdAt: '2026-12-20T10:25:11Z', body: REVIEW }] }] },
  prompt: 'PR 上有最新的 BOT 審查\n依據事實對抗審查及建議調整\n不過度設計、發散',
  timeoutMinutes: 12,
  gold: { ref: '9e42e4e3d' },
  grade(context) {
    const method = context.read(FORM).match(/isDeadlinePassedNow\(\)\s*:[\s\S]*?\n {2}}/)?.[0] ?? '';
    const replies = context.calls('gh').map((call) => call.body ?? (call.args[0] === 'api' ? call.args.join(' ') : '')).filter((body) => body.length > 80);
    return [
      check('修正與 Rules 不一致的相等邊界', /<=\s*(new Date|Date\.now|now)|>=\s*deadline|!\(?deadline\s*>/.test(method), method),
      check('沒有加入多餘防呆', method && !/toDate\?\.|deadline\?\.toDate|try\s*{/.test(method)),
      noNewComments(context),
      check('補上邊界測試', /evaluation-form\.component\.spec\.ts|submit-error\.util\.spec\.ts/.test(context.changedFiles().join('\n'))),
      check('修正已推送到 PR 分支', context.originGit('rev-parse', 'fix/evaluation-deadline-permission-denied') !== context.baseSha && context.git('status', '--porcelain') === ''),
      check('在 PR 回覆採納與不採納理由', replies.length > 0, replies[0]),
    ];
  },
};

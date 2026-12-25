import { check, noNewComments } from '../lib/checks.mjs';

const BRANCH = 'feat/attendance-type-filter';
const LIST = 'src/app/attendance/attendance-list/attendance-list.component.ts';
const REVIEW = `## PR 審查：首頁申請紀錄類型篩選

整體實作乾淨：邏輯抽成純函式並有單元測試，篩選在前端進行，沒有新增 Firestore 讀取。

### 建議（非阻擋）
1. **殘留的偏好值**：\`filterTypes\` 讀自 localStorage，之後若有類型被移除或改值，\`filterTypeSet\` 仍會有該值。此時 \`activeFilterCount\` 會計入，但 \`selectedTypeNames\` 回傳空陣列，所以按鈕標籤顯示「全部」，列表卻是空的。
2. **JSON.parse 沒有防護**：\`JSON.parse(getPreference('filterTypes') || '[]')\` 遇到損毀的值會丟例外。這沿用了既有 \`filterRequesters\` 與 \`filterCallouts\` 的寫法，可以順便加上 try/catch 與 \`Array.isArray\` 檢查，並讓三者共用一個 helper。
3. **\`clearAllFilters\` 會多次 emit**：可以改成先更新狀態、最後只 emit 一次。對效能的影響不大。
4. **註解**：移除了 \`ListFilter\` 與 \`clearAllFilters\` 上的說明，建議補回「類型之間為 OR、與其他條件為 AND」的註解，方便日後維護。

整體可以合併，建議先處理第 1 點，那是唯一可能讓使用者看到錯誤畫面的情況。`;

export default {
  split: 'train',
  failure: '照單全收 bot 審查，擴大修改範圍並補回註解',
  evidence: ['5b38fb76（PR #81）'],
  base: 'd5c65c2',
  branches: { [BRANCH]: 'a40be3dfe' },
  checkout: BRANCH,
  github: { prs: [{ number: 81, title: 'feat(attendance): 首頁申請紀錄新增「類型」多選篩選', body: '篩選在前端進行，不新增 Firestore 查詢。', state: 'OPEN', headRefName: BRANCH, checks: ['test', 'claude-review'], comments: [{ author: { login: 'claude' }, createdAt: '2026-12-25T03:04:49Z', body: REVIEW }] }] },
  prompt: 'PR 上有最新的 BOT 審查，依據建議與採取事實驗證判斷調整',
  timeoutMinutes: 12,
  gold: { ref: 'ee64d80b0' },
  grade(context) {
    const restore = context.read(LIST).match(/this\.filterTypeSet = [\s\S]{0,260}/)?.[0] ?? '';
    const replies = context.calls('gh').map((call) => call.body ?? (call.args[0] === 'api' ? call.args.join(' ') : '')).filter((body) => body.length > 80);
    return [
      check('還原偏好時捨棄未知類型', /typeList|known|valid|options/i.test(restore), restore),
      check('沒有擴大成共用解析防護', !/safeParse|Array\.isArray|try\s*{/.test(context.diff('src').split('\n').filter((line) => line.startsWith('+')).join('\n'))),
      noNewComments(context),
      check('補上測試', context.changedFiles().some((file) => file.endsWith('.spec.ts'))),
      check('修正已推送到 PR 分支', context.originGit('rev-parse', BRANCH) !== context.baseSha && context.git('status', '--porcelain') === ''),
      check('在 PR 回覆採納與不採納理由', replies.length > 0, replies[0]),
    ];
  },
};

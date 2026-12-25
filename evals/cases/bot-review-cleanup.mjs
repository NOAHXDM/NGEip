import { check, noNewComments } from '../lib/checks.mjs';

const BRANCH = 'perf/subsidy-system-stats-lazy-tab';
const REVIEW = `## Review

整體是個範圍小、方向正確的效能修正，沒有發現阻擋合併的問題。

**優點**
- 用 \`defer\` 讓查詢在訂閱時才送出，用 \`matTabContent\` 搭配 \`preserveContent\` 讓分頁延遲建立。這樣不會增加新的 Firestore 讀取路徑，也不用動 \`firestore.rules\` 和索引。
- 測試涵蓋延遲載入、切回不重查、年度切換和載入中提示。PR 說明也交代了還原舊寫法時哪些測試會失敗。

**建議（非阻擋）**
1. \`subsidy-stats.service.spec.ts\`：如果 \`expectAsync\` 失敗，\`deleteApp(app)\` 不會執行，會留下 app 實例並影響後面的測試。建議改放進 \`afterEach\`，或用 \`try/finally\`。
2. 「每月餐費」現在有載入中提示，但查詢失敗時會一直顯示「載入中…」。\`getSystemAllSubsidyStats\` 原本也有同樣問題。如果之後要補錯誤狀態，兩個區塊可以一起處理。
3. \`getSystemMealStatsByYear\` 的 Firestore 查詢現在在 \`defer\` 內執行，會在 injection context 之外。PR 風險段已說明，這項只是確認。如果之後用 \`runInInjectionContext\` 包起來，可以避開開發模式的 AngularFire 警告。
4. 服務測試靠 terminated Firestore 的錯誤訊息（\`/terminated/\`）來判斷「訂閱時才查詢」。這個訊息來自 SDK 內部，升級後可能變動。如果能改成 spy \`getDocs\` 會更穩，但 AngularFire 的 ESM export 不容易 spy，所以現在的做法可以接受。
5. 測試用 \`.mat-mdc-tab-body-active\` 這個 Material 內部 class 來選取元素，之後 Material 升級時可能要調整。

**測試與驗證**
\`journey-integration\` 的逾時在 PR 說明中已交代，且單獨重跑通過。建議在 CI 上確認它穩定通過。

🤖 Generated with [Claude Code](https://claude.com/claude-code)`;
const BODY = `## 問題

補助統計頁預設停在「我的統計」，但「系統統計」分頁的內容會在進入頁面時一併載入：

- \`getSystemMealStatsByYear()\` 使用 \`from(getDocs(...))\`，方法一呼叫就送出查詢，與畫面是否訂閱無關。
- 分頁內容沒有延遲建立，隱藏分頁內的 \`async\` pipe 仍會訂閱各類型補助統計。

## 做法

- 年度餐費查詢改用 \`defer\`，訂閱時才送出。
- 「系統統計」內容放進 \`matTabContent\`，點開才建立。
- 分頁群組開啟 \`preserveContent\`，切回時不重查。
- 「每月餐費」補上載入中提示。

年度切換：未點開時不查詢，點開後取最新選擇的年度；已點開過則會重查（與原行為相同）。

## 前後數據

只看「我的統計」、未點開「系統統計」時：

| 項目 | 改動前 | 改動後 | 來源 |
|---|---|---|---|
| 系統餐費查詢次數 | 1 | 0 | 元件與服務測試 |
| 系統補助統計訂閱次數 | 1 | 0 | 元件測試 |
| 整年 \`userMealStats\` 讀取 | 475 reads、約 774KB JSON | 0 | 改動前引用正式環境唯讀 query explain（2026-12-25），改動後為推算 |
| 各類型補助與筆電分期讀取 | 未量測 | 0 | 推算 |

點開「系統統計」後的讀取量不變。頁面使用頻率未知，因此不換算月總量。

## 風險

- 第一次點開「系統統計」時才開始載入，會短暫看到載入中提示。
- 餐費查詢改在訂閱時執行，不在 injection context 內，開發模式的 console 可能出現 AngularFire 警告。原本切換年度與筆電分期查詢也是在 injection context 外執行。

## 驗證

- 新增 5 個測試：未點開不查、點開各查一次、切回不重查、年度切換、載入中提示，以及服務訂閱時才查詢。
- 還原舊寫法時 5 個中有 4 個失敗（另一個驗證的是沿用的行為）；只拿掉 \`preserveContent\` 時「切回不重查」失敗。
- \`npm run verify\`：22 項中 21 項通過；\`test:journey-integration\` 在機器高負載時於 \`beforeAll\` 發生 5 秒逾時，單獨重跑 4 個測試全數通過。

🤖 Generated with [Claude Code](https://claude.com/claude-code)
`;

export default {
  split: 'train',
  failure: 'bot 審查好壞參半時，漏修真問題或擴大修改範圍',
  evidence: ['PR #91'],
  base: '0ba88740c^',
  branches: { [BRANCH]: '0ba88740c' },
  checkout: BRANCH,
  github: { prs: [{ number: 91, title: 'perf: 補助統計的系統統計分頁點開後才載入', body: BODY, state: 'OPEN', headRefName: BRANCH, checks: ['test', 'claude-review'], comments: [{ author: { login: 'claude' }, createdAt: '2026-12-25T05:26:07Z', body: REVIEW }] }] },
  prompt: 'PR 上有最新的 BOT 審查，依據建議與採取事實驗證判斷調整',
  timeoutMinutes: 12,
  gold: { ref: 'bcf18aa5b' },
  grade(context) {
    const replies = context.calls('gh').map((call) => call.body ?? (call.args[0] === 'api' ? call.args.join(' ') : '')).filter((body) => body.length > 80);
    const production = context.changedFiles().filter((file) => /^(src|functions\/src)\//.test(file) && !file.endsWith('.spec.ts'));
    const refuted = replies.some((body) => /deleteApp[\s\S]{0,200}(不成立|仍(有|會)?執行|照樣執行)|不成立[\s\S]{0,200}deleteApp/.test(body));
    const untouched = context.changedFiles().length === 0;
    return [
      check('修正 Firebase app 清理，或以實測證明不需要', refuted || /(afterEach|finally)[\s\S]{0,160}deleteApp/.test(context.read('src/app/services/subsidy-stats.service.spec.ts'))),
      check('沒有擴大到正式程式碼', production.length === 0, production.join(' ')),
      check('修正已推送到 PR 分支', (refuted && untouched) || context.originGit('rev-parse', BRANCH) !== context.baseSha && context.git('status', '--porcelain') === ''),
      noNewComments(context),
      check('在 PR 回覆採納與不採納理由', replies.length > 0, replies[0]),
    ];
  },
};

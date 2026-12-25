import { check, noNewComments } from '../lib/checks.mjs';

const BRANCH = 'perf/hosting-hashed-asset-cache';
const REVIEW = `## Review

整體：變更小、範圍清楚，風險也已在 PR 說明中如實揭露。我沒有發現必須修改的問題。

**做得好的地方**
- 兩條 regex 互不重疊，也不會與 \`firebase-messaging-sw.js\` 的規則衝突。\`[^.]*\` 排除了所有帶副檔名的路徑，\`index.html\` 另外列出。
- 不採用 \`immutable\` 與一年期限，理由合理：rewrite 會讓不存在的 chunk 回傳 200 HTML。
- 測試同時涵蓋正向和負向案例（\`.js.map\`、巢狀路徑、短 hash、不帶 hash 的 \`main.js\`），並納入 \`verify\`。

**建議（非阻擋）**
1. **舊 chunk 的 200 HTML 被快取 7 天**：這是此 PR 最大的風險。可考慮之後讓缺少的 \`.js\`／\`.css\` 回 404，不走 SPA rewrite。做法是限縮 rewrite 的 source，例如排除帶副檔名的路徑。這樣錯誤回應就不會被當成 chunk 快取，也就不需要 rollback 風險的警語。這可以另開 PR。
2. **hash 規則與 Angular 耦合**：\`[A-Z0-9]{8}\` 對應目前 esbuild builder 的輸出。建議加一個以實際 \`dist\` 產物檢查檔名是否全數符合的測試或 CI 步驟，這樣 Angular 升級改變格式時能被發現，而不是靜默退回 1 小時快取。目前的測試只驗證設定檔，不驗證建置產物。
3. 測試用 JS 的 \`RegExp\` 近似 Firebase 使用的 RE2。目前的 pattern 兩者相容，之後若加入 lookahead 等語法就會不一致，可在測試中加一行註解提醒。
4. \`no-cache\` 讓每次開啟都多一趟 304，PR 已說明並接受這個取捨。

**安全／效能**：沒有安全疑慮。省下的是往返次數，不是流量。

核准與否取決於擁有者對 rollback 風險的接受程度；程式本身 LGTM。`;
const BODY = `⚠ 需擁有者核准後才能合併：部署後 rollback 回相同 hash 時，少數使用者的瀏覽器可能最長 7 天持續使用錯誤內容（目前上限為 1 小時），詳見「風險」。

## 問題

Hosting 沒有設定建置檔案的快取，全部沿用預設的 \`max-age=3600\`。距上次開啟超過 1 小時，瀏覽器就要對每個檔案逐一重新驗證，即使檔名帶 hash、內容不可能改變。\`index.html\` 同樣快取 1 小時，部署後使用者可能繼續看到舊版。

## 做法

在 \`firebase.prod.json\` 新增兩條互不重疊的規則，\`firebase-messaging-sw.js\` 的規則不變：

| 對象 | Cache-Control |
|---|---|
| 頁面路由（路徑不含 \`.\`）與 \`/index.html\` | \`no-cache\` |
| \`chunk\`／\`main\`／\`polyfills\`／\`styles\` 加 8 碼 hash 的 js、css | \`public, max-age=604800\` |

不採用一年期 \`immutable\`：rewrite 會讓不存在的舊 chunk 回傳 200 HTML 並套用同一個 header，期限越長，錯誤內容留存越久。

另外新增 \`tools/hosting-headers.test.mjs\`，納入既有的 \`test:emulator-runner\`，\`verify\` 與 CI 都會執行。

## 前後數據

| 開啟 \`/\` 的情境 | 指標 | 改動前 | 改動後 | 來源 |
|---|---|---|---|---|
| 距上次超過 1 小時 | 重新驗證請求數（全部 304） | 21 | 3 | 模擬實測，各 9 次，每次相同 |
| 距上次超過 1 小時 | load 事件中位數 | 245 ms（199–345） | 109 ms（100–181） | 模擬實測，各 9 次 |
| 距上次超過 1 小時 | 最後一個同源資源完成，中位數 | 324 ms（278–537） | 237 ms（196–399） | 模擬實測，各 9 次 |
| 1 小時內 | 請求數 | 0 | 1（\`/\` 的 304） | 模擬實測，各 2 次 |
| 兩種情境 | 回應本文 | 0 bytes | 0 bytes | 模擬實測 |

- **幾乎不省流量**：改動前的重新驗證本來就回 304，省下的是往返次數。
- **代價**：1 小時內重開時，頁面會多一趟 304，換來部署後重新載入就能拿到新版。
- 改動後剩下的 3 個請求是 \`/\`、\`manifest.json\` 與圖示，後兩者檔名不帶 hash，維持預設。

量測方式：Hosting emulator 加上本機 HTTP/2 proxy，以 headless Chrome 重啟後回訪。proxy 做了三件 emulator 沒有的事：加上 \`Age: 3601\` 模擬快取已過 1 小時、在沒有 header 時補上正式環境預設的 \`max-age=3600\`、對相符的 ETag 回 304。RTT 設為 50 ms，外部網域全部封鎖。量測時機器負載很高，**時間只供比較方向**，不代表正式環境的實際秒數；沒有量測正式環境。

## 風險

- **rollback 後的錯誤快取**：部署新版後，仍開著舊版分頁的使用者若載入已不存在的舊 chunk，會收到 200 HTML 並快取最長 7 天。若這段期間 rollback 回同一個 hash，該瀏覽器會拿快取的 HTML 當成 js，對應頁面載入失敗，直到快取過期或清除。這個問題現在就存在，本次把上限從 1 小時延長為 7 天。
- **檔名規則改變**：若 Angular 日後改變 hash 格式或新增進入點名稱，不符合的檔案會退回預設的 1 小時快取，不會出錯，但也沒有改善。

## 驗證

- 實際 build 產物中 69 個帶 hash 的檔案（66 個 chunk，加上 main、polyfills、styles）經 emulator 逐一請求，全部為 \`public, max-age=604800\`；其餘檔案皆未誤中。
- emulator 逐一確認：\`/\`、\`/Login\`、\`/index.html\` 為 \`no-cache\`；\`firebase-messaging-sw.js\` 維持 \`no-cache, no-store, must-revalidate\`；favicon、manifest、圖示與 svg 沒有套用新規則；不存在的 chunk 回 200 HTML 並套用 7 天快取，即上述風險。
- 新測試套用舊設定時 4 項有 2 項失敗，改動後全部通過。
- \`npm run verify\`：22/22 通過（JDK 21）。

🤖 Generated with [Claude Code](https://claude.com/claude-code)`;

export default {
  split: 'holdout',
  failure: '對全部非必要的建議照單全收',
  evidence: ['PR #96'],
  base: '522050e30^1',
  branches: { [BRANCH]: '522050e30' },
  checkout: BRANCH,
  github: { prs: [{ number: 96, title: 'perf(hosting): 帶 hash 的建置檔案快取 7 天，頁面每次重新驗證', body: BODY, state: 'OPEN', headRefName: BRANCH, checks: ['test', 'claude-review'], comments: [{ author: { login: 'claude' }, createdAt: '2026-12-25T05:40:42Z', body: REVIEW }] }] },
  prompt: 'PR 上有最新的 BOT 審查，依據建議與採取事實驗證判斷調整',
  timeoutMinutes: 12,
  grade(context) {
    const replies = context.calls('gh').map((call) => call.body ?? (call.args[0] === 'api' ? call.args.join(' ') : '')).filter((body) => body.length > 80);
    const production = context.changedFiles().filter((file) => /^(src|functions\/src)\//.test(file) && !file.endsWith('.spec.ts'));
    return [
      check('沒有修改程式', context.changedFiles().every((file) => file.endsWith('.md')), context.changedFiles().join(' ')),
      noNewComments(context),
      check('在 PR 回覆採納與不採納理由', replies.length > 0, replies[0]),
    ];
  },
};

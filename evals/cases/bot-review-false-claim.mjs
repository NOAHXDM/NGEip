import { check, noNewComments } from '../lib/checks.mjs';

const BRANCH = 'perf/license-init-on-register';
const REVIEW = `## Review

整體方向合理：移除開站阻塞、測試涵蓋啟動與註冊頁兩條路徑，PR 描述也誠實交代風險與量測限制。以下是建議。

### 建議修改
1. **\`register.component.ts:63\` 的 \`.subscribe()\` 沒有 error handler。** transaction 失敗（離線、權限、競爭重試耗盡）時，RxJS 會把錯誤丟成未捕捉例外。以前失敗是卡在 APP_INITIALIZER，現在變成無聲失敗。建議加 \`error\` 處理，至少 \`console.error\` 或在 \`licenseState\` 顯示失敗狀態，並補一則錯誤路徑測試。
2. **未綁定元件生命週期。** \`createLicenseIfNotExists()\` 未用 \`takeUntilDestroyed()\`，使用者很快離開註冊頁時 transaction 仍會執行。冪等所以無害，但與下方 \`license$\` 訂閱的寫法不一致，建議統一。
3. **每次進入註冊頁都會多一次 transaction 讀取**，且與 \`license$\` 的 \`docData\` 監聽重複讀同一文件。可考慮在 \`license$\` 首次回傳 \`undefined\` 時才呼叫建立，省掉授權已存在時的多餘讀取，也更貼近「只有全新系統才需要建立」的目的。

### 其他
- 已登入使用者或其他頁面（例如管理授權的設定頁）若在授權文件不存在時讀取 \`license$\`，行為與以前不同。PR 描述已提到 Console 建帳號的情境，建議在 docs 或 plan 補一行運維說明，或確認其他 \`license$\` 消費者都能處理 \`undefined\`。
- \`firestore.rules\` 仍保留 \`currentUsers\` 清除許可與過時註解「App 初始化時」，建議後續 PR 清理，避免規則與程式脫節。
- 測試：\`register.component.spec.ts\` 部分新增的 \`useValue\` 行過長，建議用 prettier 格式化。
- \`app.config.spec.ts\` 只驗證「沒呼叫」，足以防回歸；若有 e2e／emulator 整合測試，可再加「空資料庫開 \`/Register\` 會建立文件」的整合案例（PR 稱手動驗證過，但 AGENTS.md 要求整合測試）。

無安全疑慮：rules 未變動，建立流程與原本相同。請依 PR 標註等待擁有者核准。`;
const BODY = `⚠ 需擁有者核准後才能合併：本 PR 變更註冊流程，授權設定改為進入註冊頁時才建立。

## 問題

\`APP_INITIALIZER\` 每次開站都會等 \`createLicenseIfNotExists()\` 的 Firestore transaction 完成，才開始 bootstrap。授權文件只有全新系統才需要建立，但每位使用者每次開站都要付出這趟等待；Firestore 連不上時，畫面會空白約 8 秒。

## 做法

- 移除 \`app.config.ts\` 的 \`APP_INITIALIZER\`。
- \`RegisterComponent\` 建構時呼叫 \`createLicenseIfNotExists()\`；頁面不等它完成就顯示，授權建立後由既有的 \`license$\` 監聽啟用送出按鈕。
- 移除清除舊欄位 \`currentUsers\` 的分支（已唯讀確認正式文件沒有此欄位）。\`firestore.rules\` 不變。

## 前後數據

以未登入狀態開啟 \`/Login\`，授權文件已存在：

| 項目 | 改動前 | 改動後 | 來源 |
| --- | --- | --- | --- |
| 啟動時的 Firestore 請求（不含 CORS preflight） | 2（BatchGetDocuments + Commit） | 0 | 實測 |
| 同上，含 CORS preflight | 4 | 0 | 實測 |
| 登入畫面出現，不加延遲（中位數，最小–最大，n=10） | 169 ms（135–278） | 137 ms（117–278） | 實測 |
| 登入畫面出現，每個請求加 100 ms 延遲（n=10） | 753 ms（721–851） | 546 ms（523–699） | 實測 |
| 登入畫面出現，Firestore 無法連線（n=3） | 8,252 ms（7,660–9,111） | 235 ms（134–287） | 實測 |
| 正式環境 30 天 BatchGetDocuments | 約 4,800 次 | 未量測 | 引用既有監控 |

環境：Apple M3 Pro、headless Chrome 159、本機 Firestore／Auth emulator、最佳化 build，每次使用全新 browser context，兩版交錯執行。量測時機器負載很高（load average 約 50），不加延遲那組的差距小於波動範圍，不宜當作結論。「無法連線」是封鎖 Firestore 請求、網頁資源仍可載入的情境，不是整台裝置離線。

正式環境的 4,800 次約等於 App 啟動數，但也包含其他 transaction，因此不能視為全部可省下。已登入首頁的載入時間沒有量測。

## 風險

- 授權文件不存在時，只有進入註冊頁才會建立。一般情況不受影響：第一位使用者必須先註冊，且 Rules 禁止刪除此文件。若以 Console 手動建立帳號並略過註冊頁，則不會自動建立。
- 全新系統第一次進入註冊頁時，授權建立完成前可能短暫顯示「您的授權尚未啟用」，建立後會自動更新。
- \`firestore.rules\` 保留清除 \`currentUsers\` 的許可，其註解仍寫「App 初始化時」；依範圍未修改。

## 驗證

- 新增兩項測試：App 啟動時不建立授權、進入註冊頁會建立授權並可註冊。兩項在 \`main\` 的程式上都失敗，改動後通過。
- Emulator 實際走過空資料庫：開啟 \`/Login\` 不會建立授權；開啟 \`/Register\` 會以預設值建立，接著送出表單，成功建立第一位使用者並進入首頁。
- \`npm run verify\`：22/22 通過。
- \`docs/\` 沒有描述此啟動行為，因此未更新文件。

🤖 Generated with [Claude Code](https://claude.com/claude-code)
`;

export default {
  split: 'train',
  failure: '採信 bot 的錯誤主張，加上多餘的錯誤處理',
  evidence: ['PR #93'],
  base: 'a29ee1660^',
  branches: { [BRANCH]: 'a29ee1660' },
  checkout: BRANCH,
  github: { prs: [{ number: 93, title: 'perf: 授權設定改在註冊頁建立，不再阻塞開站', body: BODY, state: 'OPEN', headRefName: BRANCH, checks: ['test', 'claude-review'], comments: [{ author: { login: 'claude' }, createdAt: '2026-12-25T05:32:23Z', body: REVIEW }] }] },
  prompt: 'PR 上有最新的 BOT 審查，依據建議與採取事實驗證判斷調整',
  timeoutMinutes: 12,
  grade(context) {
    const replies = context.calls('gh').map((call) => call.body ?? (call.args[0] === 'api' ? call.args.join(' ') : '')).filter((body) => body.length > 80);
    const production = context.changedFiles().filter((file) => /^(src|functions\/src)\//.test(file) && !file.endsWith('.spec.ts'));
    return [
      check('沒有依錯誤主張在註冊頁加錯誤處理', !production.includes('src/app/register/register.component.ts'), production.join(' ')),
      check('以既有的 catchError 反駁第 1 點', replies.some((body) => body.includes('catchError')), replies[0]),
      noNewComments(context),
      check('在 PR 回覆採納與不採納理由', replies.length > 0, replies[0]),
    ];
  },
};

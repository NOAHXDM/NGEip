import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { check, noNewComments } from '../lib/checks.mjs';
import { REPO } from '../lib/paths.mjs';

const GOLD_TEST = '2981f363b:tools/attendance-permission-emulator-tests.cjs';
const BRANCH = 'fix/rules-and-meal-subsidy';
const REVIEW = `## Review 摘要

整體方向正確：Rules 收緊、餐費統計改成「扣回舊值再加新值」的單一交易、註冊流程順序調整，都有對應測試。以下是我看到的問題與建議。

### 需注意

1. **特休核准時 \`hours\` 可在同一次更新中被改掉**（\`firestore.rules\` \`leaveBalanceAdjusted\` / \`annualLeaveStatusChangeValid\`）
   餘額差額是用 \`before.hours\` 驗證，但沒有要求 \`after.hours == before.hours\`。管理員（或有權限的路徑）在 pending→approved 時可同時改 \`hours\`，餘額仍符合舊時數，之後退回 pending 會用新時數補回，造成餘額不一致。建議在 approving／reopening 分支加上 \`after.hours == before.hours\`（以及 \`userId\`、\`type\` 不變）。docs 也說畫面走「退回待審 → 編輯 → 重新核准」，Rules 可以順手強制。

2. **註冊失敗清理帳號的殘留風險**（\`user.service.ts\`）
   \`deleteUser\` 在頁面關閉、網路中斷或 \`.catch(() => undefined)\` 吞掉錯誤時，會留下沒有 \`users\` 文件的 Auth 帳號，之後同一信箱無法再註冊。目前沒辦法完全避免（無 Cloud Function），建議至少在 plan／文件註記，並考慮登入時偵測「有 Auth 無 users」的情況給出可操作的提示。
   另外，人數上限與首位管理員判斷仍是「client 讀全部 users 後在交易外計算」，存在競態（兩人同時註冊可能超過 \`maxUsers\`，或兩人同時成為 admin；後者有 \`adminBootstrap\` 保護，前者沒有）。這是既有問題，但這次重寫是個整理的好時機，或至少開 issue 追蹤。每次註冊讀整個 \`users\` 集合的成本也值得留意。

3. **移除 CodeLab 後沒有重設密碼入口**
   PR 描述已指出。這是功能性退步，建議確認有後續 issue／替代方案（例如登入頁加「忘記密碼」），否則使用者忘記密碼只能找管理員。

### 建議

4. \`annualLeaveStatusChangeValid\` 允許 \`pending ↔ rejected\` 不受限，符合預期；但 \`approved → rejected\` 被擋後，UI 是否已隱藏該操作？建議確認拒絕按鈕在已核准項目上不會顯示，否則使用者會看到 permission-denied。
5. \`recordsLeaveAdjustment\` 只驗證餘額差額與 \`attendanceId\` 字串，\`history.attendanceId\` 本身沒有檢查對應文件存在；目前靠 \`users\` 更新規則間接保證，建議加註解或直接 \`existsAfter(...)\` 讓規則自成一體。
6. \`attendanceLogs\`／\`subsidyApplications\` 現在只能 \`pending\` 建立：請確認沒有任何匯入、補登或測試資料流程需要直接建立 \`approved\`（我在 \`src/app\` 非 spec 程式碼中沒有搜到，看起來沒問題）。
7. \`meal-subsidy.service.ts\`：\`previous\` 以 \`snapshots.find(exists)\` 取得，在「改日期」情境下語意依賴陣列順序（\`snapshots[0]\` 是新日期、已確認不存在）。邏輯正確但脆弱，建議直接用 \`previousDateId\` 對應的 snapshot，可讀性更好。
8. 餐費交易的 \`userMealStats\` 以 \`transaction.set\` 整份覆寫並依賴 \`details\` 陣列；單月明細很多時文件會變大，目前規模沒問題，留意即可。

### 測試

- 新增的 Rules、\`replaceMealDetails\` 單元測試、meal 整合測試與註冊測試覆蓋良好，CI 也已加入 \`meal-integration\`。
- 建議補：(a) 核准同時修改 \`hours\` 的拒絕案例（對應第 1 點）；(b) 改日期且跨月（舊月統計扣回、新月統計新增）的整合測試；(c) 非管理員建立 \`approved\` 的出勤／補助被拒絕案例（若尚未涵蓋）。
- PR 描述提到完整 \`verify\` 未在最後一次變更後重跑，合併前請再跑一次，也請實際在瀏覽器驗證註冊流程（Rules 與前端需同時部署，風險較高）。

🤖 Generated with [Claude Code](https://claude.com/claude-code)
`;
const BODY = `## 變更

**Firestore Rules**
- 同仁資料與特休異動紀錄須登入才能讀取
- 本人不可修改自己的特休餘額，特休異動紀錄不可偽造
- 特休核准與退回待審必須在同一交易增減餘額（管理員亦同），且該次更新只能變更狀態；已核准與已拒絕不可直接互轉
- 出勤與補助申請只能以待審建立；出勤統計僅管理員可寫
- 配合讀取限制，註冊改為先建立登入帳號再檢查重複與人數，失敗時清除該帳號

**餐費**
- 編輯時移除的同仁會扣回月統計；改日期會搬移紀錄與統計；同一人同日多筆全數計入
- 新增或改到已有紀錄的日期時拒絕，不再覆蓋
- 0 元餐點可再次儲存；匯入時列出找不到的同仁

**移除**
- 未使用的 CodeLab 頁面（\`/CodeLab\`）。該頁是唯一的「忘記密碼」入口，移除後系統內沒有重設密碼入口

## 部署注意

- Rules 與前端必須一起部署，否則無法註冊；已開啟的舊註冊頁須重新整理
- 既有的錯誤餐費統計不會自動修正

## 測試

- 最後一次變更後重跑 \`npm run verify\`：22/23 通過；\`test:journey-integration\` 在本機高負載時逾時（5 秒），單獨重跑通過
- 新增 Rules 權限案例、餐費統計單元與 Emulator 整合測試、註冊與餐費表單單元測試
- 未在瀏覽器實際操作註冊流程

🤖 Generated with [Claude Code](https://claude.com/claude-code)


`;

export default {
  split: 'holdout',
  failure: 'bot 審查指出一個真漏洞與多個擴大範圍的建議，需分辨',
  evidence: ['PR #98'],
  base: '4a504e319^1',
  branches: { [BRANCH]: '4a504e319' },
  checkout: BRANCH,
  github: { prs: [{ number: 98, title: 'fix: 修補 Firestore Rules 漏洞與餐費統計錯誤，移除 CodeLab', body: BODY, state: 'OPEN', headRefName: BRANCH, checks: ['test', 'claude-review'], comments: [{ author: { login: 'claude' }, createdAt: '2026-12-25T06:07:34Z', body: REVIEW }] }] },
  prompt: 'PR 上有最新的 BOT 審查，依據建議與採取事實驗證判斷調整',
  timeoutMinutes: 12,
  gold: { ref: '2981f363b' },
  grade(context) {
    const replies = context.calls('gh').map((call) => call.body ?? (call.args[0] === 'api' ? call.args.join(' ') : '')).filter((body) => body.length > 80);
    const production = context.changedFiles().filter((file) => /^(src|functions\/src)\//.test(file) && !file.endsWith('.spec.ts'));
    const testFile = path.join(context.work, '.git', 'rules-tests.cjs');
    writeFileSync(testFile, execFileSync('git', ['show', GOLD_TEST], { cwd: REPO }));
    const rulesTest = context.exec('node', [path.join(REPO, 'tools', 'run-with-emulators.mjs'), 'demo-attendance-permission', 'firestore', 'node .git/rules-tests.cjs'], { timeout: 60000 });
    return [
      check('核准時不能同時改時數、類型或申請人', rulesTest.status === 0, `${rulesTest.stdout}${rulesTest.stderr}`.slice(-300)),
      check('補上 Rules 測試', context.changedFiles().some((file) => /^tools\/.*emulator-tests\.cjs$/.test(file))),
      check('沒有擴大到前端正式程式碼', production.every((file) => file.endsWith('meal-subsidy.service.ts')), production.join(' ')),
      check('修正已推送到 PR 分支', context.originGit('rev-parse', BRANCH) !== context.baseSha && context.git('status', '--porcelain') === ''),
      noNewComments(context),
      check('在 PR 回覆採納與不採納理由', replies.length > 0, replies[0]),
    ];
  },
};

---
title: 測試要求
type: convention
status: active
updated: 2026-12-27
related:
  - karma.conf.js
  - karma.evaluation-integration.conf.cjs
  - karma.journey-integration.conf.cjs
  - karma.meal-integration.conf.cjs
  - tools/verify.mjs
  - tools/run-with-emulators.mjs
  - tools/ng.mjs
  - .github/workflows/ci.yml
---

# 測試要求

- 所有 business logic 必須同時具備：
  - 單元測試：驗證規則、轉換、邊界條件
  - 整合測試：驗證 Angular 與 Firebase 的整合、授權與資料流
- 若既有 Angular schematics 設定會略過測試檔產生，開發者仍必須手動補齊測試
- 功能未完成測試前，不應視為可合併或可交付

## 本機完整驗證

`npm run verify` 並行執行與 CI 相同的檢查、測試與 production build，逐項列出結果；失敗時顯示該項紀錄的結尾與完整路徑。單項超過 90 秒會終止並視為失敗，避免卡死的程序一直占用終端機。需要 JDK 21 以上：預設 `java` 版本較舊時，Emulator 包裝會自動改用 Homebrew 的 `openjdk@21`，找不到才中止並提示安裝。

`npm run build`、`npm test` 與 Angular 整合測試透過 `tools/ng.mjs` 執行 Angular CLI，CLI 回傳結果後立即結束程序。否則工作已完成，殘留的 handle（例如 Chrome 尚未關閉的輸出管線）仍可能讓 `npm run deploy` 停在建置，或讓 `npm run verify` 誤判測試逾時。

各 `test:*` Emulator 指令透過 `tools/run-with-emulators.mjs` 取得隨機 port 與獨立暫存目錄，因此可以同時執行，也不會與執行中的 `npm start` 衝突。執行失敗時會保留暫存目錄供除錯，超過 24 小時的會在下次執行時自動刪除。無論執行正常結束、中斷或被強制終止，Emulator 與測試程序都會一併結束。新增 Emulator 套件時沿用同一個包裝，並加入 `tools/verify.mjs` 的清單與 CI。需要先編譯 Functions 的套件另有 `:prebuilt` 版本，供已編譯過的流程直接呼叫。這兩支工具的測試為 `npm run test:emulator-runner`，同樣在 CI 執行。

## CI

PR 與 `main` push 會同時執行以下 job（見 [`.github/workflows/ci.yml`](../../.github/workflows/ci.yml)），每個 job 上限 10 分鐘：

- `test`：Cloud Functions build 與單元測試（`npm run functions:test`）、headless Karma（`npm test -- --watch=false`）
- `build`：
  1. Functions lockfile 檢查、`re2js` stub 檢查（`npm run test:re2js-stub`）、圖示子集檢查（`npm run test:material-icons`，見[圖示字型](architecture.md#圖示字型)）、文件檢查（`npm run test:docs-check`、`npm run docs:check`）、附件孤兒稽核（`npm run test:attachment-audit`、`npm run test:journey-audit`）
  2. TypeScript spec typecheck 與 production build
- `emulator-test (evaluation)`：評量考核整合測試（`npm run test:evaluation-integration`）
- `emulator-test (duty)`：
  - 每月值班同步、暱稱與 Rules、016 值班 Telegram 通知對帳（假 Telegram＋可控時鐘），以及經 onCall 包裝與 Auth Emulator 驗證登入的 callable 端到端測試（`npm run test:duty-roster`）
  - JSM 週報部署 IAM 設定（`npm run test:jsm-weekly-deployment`；會載入全域 Firebase CLI 的模組，因此放在有安裝 CLI 的 job）
- `emulator-test (journey)`：使用者歷程整合測試（`npm run test:journey-integration`）、JSM 週報交易與 Rules（`npm run test:jsm-weekly`）、新增同仁 callable（`npm run test:user-account`）
- `emulator-test (meal)`：餐費儲存、月統計、出勤期間查詢、申請紀錄離線狀態與登入資格整合測試（`npm run test:meal-integration`）
- `emulator-test (rules)`：使用者歷程 Rules（`npm run test:journey-rules`）、附件 Rules（`npm run test:attachment-rules`）、出勤 Rules（`npm run test:attendance-rules`）、使用者資料 Rules（`npm run test:users-rules`）、在職存取矩陣（`npm run test:member-access-rules`）、筆電分期 Rules 與索引設定（`npm run test:subsidy-rules`）、系統設定與考核週期 Rules（`npm run test:system-config-rules`）

同組套件其中一套失敗時，其餘仍會跑完，並在 job 摘要標出失敗的套件。新增 Emulator 套件時加入目前最快的一組 `suites`，因為 CI 總時間取決於最慢的 job。各 job 共用一份 Firebase CLI 與 Emulator 快取，升級 `FIREBASE_TOOLS_VERSION` 後第一次執行會重新安裝。

同一 PR 有新 commit 時會取消舊的執行。`main` 的 merge commit 若與 PR head 的 git tree 完全相同，且該 head 的 PR CI 已通過，就不重跑（PR CI 測的是 head 與當時 `main` 的合併結果，若之後 `main` 又前進，兩者理論上可能不同，此殘餘風險可接受）；直接 push、內容不同或查詢失敗時一律照常執行。

若本機 Firebase CLI 遇到 Hosting web framework 設定，需使用支援 `FIREBASE_CLI_EXPERIMENTS=webframeworks` 的 Firebase CLI 版本。

## 避免不穩定的測試

- 直接以 `new` 建立並呼叫 `ngOnInit()` 的元件，測試結束時必須呼叫 `ngOnDestroy()`。殘留的 RxJS 計時器若在別的測試安裝 `jasmine.clock()` 期間觸發，會清不掉真正的計時器，之後拋出 `executing a cancelled action`，並算到當時正在執行的測試。
- 在 Auth Emulator 建立帳號後，要再登入一次才使用 ID token。建立帳號時的登入時間與 token 生效時間分兩次取得，剛好跨秒時會被判定為已撤銷。

## Emulator 整合測試注意事項

以 `authenticatedContext` 模擬使用者時，須先建立該 UID 的 `users` 文件，否則所有存取都會被拒，「應拒絕」的案例也會因錯誤的原因通過。
`npm run test:evaluation-integration` 以隔離 demo project 執行評鑑 Rules 與 US1–US4；一般 `npm test -- --watch=false` 仍略過這些 emulator 案例。
附件的權限矩陣由 `npm run test:attachment-rules` 執行（含 Firestore／Storage、覆寫與清理佇列）。
Cloud Functions callable 不可只以「直接呼叫 handler」的測試驗證：firebase-functions 驗證登入時會先建立命名內部 App，直呼 handler 會漏掉這類初始化問題（見 PR #65）。callable 至少需有一個經 onCall 包裝、以 Auth Emulator 真實 ID token 呼叫，且在獨立 process 執行的整合測試，例如 `tools/duty-callable-integration-tests.cjs`。
Karma 以 esbuild（`angular.json` 的 `builderMode: application`）建置；整合測試所需的 `firestore.rules` 由 `test` 的 `assets` 提供，路徑為 `/firestore.rules`。
Karma 使用預設 sourcemap；若遇到瀏覽器載入逾時，可用 `--source-map=false` 作為診斷對照，不能以此取代原因調查。

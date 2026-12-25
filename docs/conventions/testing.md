---
title: 測試要求
type: convention
status: active
updated: 2026-12-25
related:
  - karma.conf.js
  - karma.evaluation-integration.conf.cjs
  - karma.journey-integration.conf.cjs
  - .github/workflows/ci.yml
---

# 測試要求

- 所有 business logic 必須同時具備：
  - 單元測試：驗證規則、轉換、邊界條件
  - 整合測試：驗證 Angular 與 Firebase 的整合、授權與資料流
- 若既有 Angular schematics 設定會略過測試檔產生，開發者仍必須手動補齊測試
- 功能未完成測試前，不應視為可合併或可交付

## CI

PR 與 `main` push 會依序執行（見 [`.github/workflows/ci.yml`](../../.github/workflows/ci.yml)）：

1. 文件檢查（`npm run test:docs-check`、`npm run docs:check`）
2. TypeScript spec typecheck
3. Cloud Functions build 與單元測試（`npm run functions:test`）
4. JSM 週報部署 IAM 設定（`npm run test:jsm-weekly-deployment`）
5. headless Karma（`npm test -- --watch=false`）與 production build
6. 附件孤兒稽核（`npm run test:attachment-audit`）
7. 所有 Emulator 套件（`npm run test:emulators`），共用一次 Emulator 啟動與一次 Functions 編譯：
   - 每月值班同步、暱稱與 Rules、016 值班 Telegram 通知對帳（假 Telegram＋可控時鐘），以及經 onCall 包裝與 Auth Emulator 驗證登入的 callable 端到端測試
   - JSM 週報交易與 Rules
   - 使用者歷程 Rules 與整合測試、附件 Rules、使用者註冊 Rules、出勤 Rules
   - 評量考核整合測試

只改到單一範圍時，本機執行對應的單一指令即可（例如 `npm run test:duty-roster`、`npm run test:attendance-rules`）；要跑兩個以上時改用 `npm run test:emulators`。
新增 Emulator 套件時加入 `package.json` 的 `emulators:node-suites` 或 `emulators:karma-suites`。Storage Rules 會跨服務查詢 Firestore，且只查 Emulator 啟動時的專案，因此 Storage 套件必須使用 `GCLOUD_PROJECT` 作為 project ID，並會在開始前清空該專案的資料；各套件必須自行準備資料，不可依賴執行順序。

若本機 Firebase CLI 遇到 Hosting web framework 設定，需使用支援 `FIREBASE_CLI_EXPERIMENTS=webframeworks` 的 Firebase CLI 版本。

## Emulator 整合測試注意事項

`npm run test:evaluation-integration` 以隔離 demo project 執行評鑑 Rules 與 US1–US4；一般 `npm test -- --watch=false` 仍略過這些 emulator 案例。
附件的兩份 Karma rules spec 保留為契約參考，實際權限矩陣由 `npm run test:attachment-rules` 執行（含 Firestore／Storage、覆寫與清理佇列）。
Cloud Functions callable 不可只以「直接呼叫 handler」的測試驗證：firebase-functions 驗證登入時會先建立命名內部 App，直呼 handler 會漏掉這類初始化問題（見 PR #65）。callable 至少需有一個經 onCall 包裝、以 Auth Emulator 真實 ID token 呼叫，且在獨立 process 執行的整合測試，例如 `tools/duty-callable-integration-tests.cjs`。
Karma 使用預設 sourcemap；若遇到瀏覽器載入逾時，可用 `--source-map=false` 作為診斷對照，不能以此取代原因調查。

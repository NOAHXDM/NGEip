---
title: 測試要求
type: convention
status: active
updated: 2026-12-12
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

PR CI 會執行 TypeScript spec typecheck、Cloud Functions TypeScript build 與單元測試、JSM 週報部署 IAM 設定測試與 Firestore Emulator 整合測試、headless Karma、production build、journey rules 與 journey integration 測試；若本機 Firebase CLI 遇到 Hosting web framework 設定，需使用支援 `FIREBASE_CLI_EXPERIMENTS=webframeworks` 的 Firebase CLI 版本。

## Emulator 整合測試注意事項

新增 `npm run test:evaluation-integration`，以隔離 demo project 執行評鑑 Rules 與 US1–US4；一般 `npm test -- --watch=false` 仍略過這些 emulator 案例。
附件的兩份 Karma rules spec 保留為契約參考，實際權限矩陣由 `npm run test:attachment-rules` 執行（含 Firestore／Storage、覆寫與清理佇列）。
Karma 使用預設 sourcemap；若遇到瀏覽器載入逾時，可用 `--source-map=false` 作為診斷對照，不能以此取代原因調查。
升級驗證紀錄與發布前人工檢查見 [驗證紀錄](../decisions/0001-angularfire-21/validation.md)。

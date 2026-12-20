---
title: 正式部署檢查清單
type: runbook
status: active
updated: 2026-12-19
related:
  - firebase.prod.json
  - firestore.rules
  - firestore.indexes.json
  - storage.rules
  - storage.cors.json
  - functions/package-lock.json
  - tools/functions-lockfile.mjs
---

# 正式部署檢查清單

正式前端預設部署至 Firebase Hosting，伺服器端流程部署至 Cloud Functions for Firebase 2nd gen。部署前至少需確認：

1. Firebase Authentication 與 Firestore 設定已完成
2. Firestore Security Rules 與索引已同步更新
3. 正式環境設定檔（例如 `firebase.prod.json`）已配置完成
4. 測試通過，且未引入違反憲章的新依賴或新後端服務
5. `storage.cors.json` 已套用至正式 bucket；Firebase deploy 不會自動更新 bucket CORS
6. Functions 已通過 TypeScript 建置與 Emulator 測試，且 region 維持 `asia-east1` 或已記錄偏離理由
7. `npm run functions:lock:check` 通過：`functions/package-lock.json` 與根目錄 `package-lock.json` 鎖定相同版本

```bash
npm run deploy     # 建置並部署至 Firebase（使用 firebase.prod.json）
```

個別 Function 的部署步驟見各功能 runbook：[每月值班](duty-roster.md)、[JSM 週報](jsm-weekly-report.md)、[Jira Google Docs 描述同步](jsm-google-doc-description.md)。

## Functions 依賴鎖定

`functions` 是根目錄的 npm workspace，本機與 CI 的依賴版本由根目錄 `package-lock.json` 決定。部署時 Firebase CLI 只上傳 `functions/` 目錄，Cloud Build 依其中的 `functions/package-lock.json` 執行 `npm ci`；缺少這個檔案時會在建置當下重新解析版本範圍，可能裝到未經測試的新版。

- `functions/package-lock.json` 由 `npm run functions:lock` 從根目錄 `package-lock.json` 產生，不手動編輯。
- 升級或新增 Functions 依賴後，在根目錄執行 `npm install`，再執行 `npm run functions:lock`，兩份 lockfile 一起提交。
- CI 與 `firebase.prod.json` 的 Functions `predeploy` 都會執行一致性檢查，不一致時 CI 失敗、部署中止。檢查比對各套件的版本、來源與雜湊，以及 functions 直接依賴的版本範圍。

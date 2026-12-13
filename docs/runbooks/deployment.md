---
title: 正式部署檢查清單
type: runbook
status: active
updated: 2026-12-12
related:
  - firebase.prod.json
  - firestore.rules
  - firestore.indexes.json
  - storage.rules
  - storage.cors.json
---

# 正式部署檢查清單

正式前端預設部署至 Firebase Hosting，伺服器端流程部署至 Cloud Functions for Firebase 2nd gen。部署前至少需確認：

1. Firebase Authentication 與 Firestore 設定已完成
2. Firestore Security Rules 與索引已同步更新
3. 正式環境設定檔（例如 `firebase.prod.json`）已配置完成
4. 測試通過，且未引入違反憲章的新依賴或新後端服務
5. `storage.cors.json` 已套用至正式 bucket；Firebase deploy 不會自動更新 bucket CORS
6. Functions 已通過 TypeScript 建置與 Emulator 測試，且 region 維持 `asia-east1` 或已記錄偏離理由

```bash
npm run deploy     # 建置並部署至 Firebase（使用 firebase.prod.json）
```

個別 Function 的部署步驟見各功能 runbook：[每月值班](duty-roster.md)、[JSM 週報](jsm-weekly-report.md)、[Jira Google Docs 描述同步](jsm-google-doc-description.md)。

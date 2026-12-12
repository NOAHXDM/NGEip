---
title: Jira Google Docs 描述同步
type: feature
id: "011"
status: shipped
updated: 2026-12-12
related:
  - functions/src/jsm-google-doc-description/
---

# Jira Google Docs 描述同步

- Jira Automation 從包含 `#descriptionFromDocID` 的留言擷取 Google Docs URL，呼叫 `getGoogleDocPlainText`，再將 Function 回傳內容更新至工單描述。
- Function 只讀 Google Docs 並同步回傳結果；Jira Automation 是唯一的 Jira 寫入者。Function 不保存 Jira API credential、不呼叫 Jira REST API，也不寫入 Firestore。
- 正式 Function 使用 Cloud Functions for Firebase 2nd gen，部署於 `asia-east1`；Webhook 共用密鑰保存於 Secret Manager 的 `JIRA_DOC_WEBHOOK_TOKEN`，Google Docs 則由專用 runtime service account 以 `documents.readonly` scope 讀取。
- 回傳格式與原 n8n simple-output 行為相容，只擷取第一個 Google Docs tab 的頂層段落純文字並保留換行。
- 此版本刻意維持純文字範圍，不轉換字型、粗體、顏色、超連結、圖片、表格或多分頁內容；需要上述格式時須另立契約與規格。

## 相關文件

- [011 規格](../specs/011-jsm-google-doc-description/spec.md)
- [Jira Automation 契約](../specs/011-jsm-google-doc-description/contracts/jira-automation.md)
- [部署](../runbooks/jsm-google-doc-description.md)

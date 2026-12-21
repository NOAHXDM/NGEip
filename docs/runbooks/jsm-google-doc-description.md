---
title: Jira Google Docs 描述同步部署
type: runbook
id: "011"
status: active
updated: 2026-12-12
related:
  - functions/src/jsm-google-doc-description/
---

# Jira Google Docs 描述同步部署

只部署這支 Function：

```bash
firebase deploy \
  --config firebase.prod.json \
  --project=noahxdm-eip \
  --only functions:getGoogleDocPlainText
```

完整的 Jira request、response 與 hidden header 設定請參考 [`specs/011-jsm-google-doc-description/contracts/jira-automation.md`](../specs/011-jsm-google-doc-description/contracts/jira-automation.md)；實際 token 不得寫入 Git、rule description 或 audit log。

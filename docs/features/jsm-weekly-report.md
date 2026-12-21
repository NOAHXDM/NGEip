---
title: JSM 每週報表
type: feature
id: "013"
status: shipped
updated: 2026-12-12
related:
  - functions/src/jsm-weekly-report/
  - tools/import-jsm-calendar.cjs
---

# JSM 每週報表

- `sendJsmWeeklyReport` 為預設停用的私有 HTTP Function；一般部署不建立排程。管理者在同一 GCP 專案手動建立每日 17:30（Asia/Taipei）的 Cloud Scheduler 與 Email 告警。
- 排程觸發時間接受台北 17:30:00（含）至 17:35:00（不含）的偏移，修正數秒延遲造成的 `INVALID_SCHEDULE_TIME`；報表截止仍固定當日 17:30:00，時間不得在未來，且投遞距觸發時間須未滿 24 小時。
- 依政府行事曆選出當週最後工作日，查詢目前為 Done 且本期完成的 DMIT 標準工單，產生單欄 Excel 傳送 Telegram；零筆只通知，不保存 Excel 至 Storage。
- 非最後工作日正常回傳 HTTP 200 與 `skipped`。一般 Run now 仍受上述時間範圍限制，不能取代 `retry` 補跑。
- 排程與人工補跑共用 IAM 入口，透過 Firestore 維護期間、防重送與送達不明的人工確認。
- `JSM_WEEKLY_INVOKER_SERVICE_ACCOUNT` 明確指定呼叫帳號，後續部署會維持該服務層級授權；未設定則預設 private。各部署電腦／CI 均須提供，不能只在 Console 手動加入 Run Invoker。
- Jira 採個人帳號的有範圍 API 權杖，使用 Basic（帳號 Email + token）；設定、scopes、日曆匯入與補跑操作見 [手動部署文件](../runbooks/jsm-weekly-report.md)。

## 相關文件

- [013 規格](../specs/013-jsm-weekly-report/spec.md)
- [手動部署與操作（含更新既有 Function 的 IAM 步驟）](../runbooks/jsm-weekly-report.md)

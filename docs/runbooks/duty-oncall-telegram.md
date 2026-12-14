---
title: 值班 On-call Telegram 通知部署與操作
type: runbook
id: "016"
status: active
updated: 2026-12-15
related:
  - functions/src/duty-notify/
  - functions/src/shared/telegram.ts
  - functions/assets/fonts/
  - firestore.rules
---

# 值班 On-call Telegram 通知部署與操作

016 的設計見 [plan.md](../specs/016-duty-oncall-telegram-notice/plan.md)；需求見 [spec.md](../specs/016-duty-oncall-telegram-notice/spec.md)。本文件只列實際操作步驟。函式預設停用（`DUTY_NOTIFY_ENABLED=false`），本文件不代表正式部署已完成。

## 前置（一次性）

1. 確認 JSM 週報使用的 bot 已在通知群組內（與 [JSM 週報](jsm-weekly-report.md) 同一個群組）。
2. 把既有 Secret 的讀取權授予值班 runtime service account（[每月值班 runbook](duty-roster.md#前置一次性) 建立的 `duty-roster-sync@<projectId>.iam.gserviceaccount.com`）：

   ```bash
   for s in JSM_WEEKLY_TELEGRAM_TOKEN JSM_WEEKLY_TELEGRAM_CHAT_ID; do
     gcloud secrets add-iam-policy-binding "$s" --project <projectId> \
       --member="serviceAccount:duty-roster-sync@<projectId>.iam.gserviceaccount.com" \
       --role="roles/secretmanager.secretAccessor"
   done
   ```

   Firebase 部署時也會嘗試綁定，部署者需有 Secret 的 IAM 管理權限。
3. 在 `functions/.env.<projectId>`（gitignored）寫入下列兩行（逗號分隔、trim 後完全比對）。`DUTY_NOTIFY_JOB_TITLES` 即使用預設值也要寫，否則部署時 CLI 會停下來詢問並自行附加到檔尾；檔案最後一行須有換行，否則附加內容會接在前一行後面，讓 `DUTY_NOTIFY_ENABLED` 讀到錯誤值：

   ```text
   DUTY_NOTIFY_ENABLED=false
   DUTY_NOTIFY_JOB_TITLES=Quality Assurance,Project Manager
   ```

## 共用 Secret 的影響

- 輪替 bot token 或更換群組時，JSM 週報與本功能會一起改變。
- 要停用本功能時只把 `DUTY_NOTIFY_ENABLED` 改回 `false` 並重新部署，不輪替 token。
- 日後要分開群組，再新增 `DUTY_NOTIFY_*` Secret 並改綁，不需改程式結構。

## 部署順序

```bash
npm run functions:build
# 1. Rules：dutyNotifyState 拒絕前端讀寫
firebase deploy --config firebase.prod.json --only firestore:rules
# 2. 月底前 7 日預同步（015 排程只改判斷）
firebase deploy --config firebase.prod.json --only functions:syncMonthlyDutyDaily
# 3. 通知函式（先以 DUTY_NOTIFY_ENABLED=false 部署）
firebase deploy --config firebase.prod.json --only functions:notifyDutyOnCallDaily
```

前端迷你月曆可獨立部署（`npm run deploy` 或只部署 Hosting）。

部署後確認：

- 部署包含 `functions/assets/fonts/`（`firebase.prod.json` 的 functions `ignore` 不得排除 `assets`）。
- Cloud Scheduler job `firebase-schedule-notifyDutyOnCallDaily-asia-east1` 為每天 09:00（Asia/Taipei），以 `duty-roster-sync@` OIDC 呼叫。
- 不必等隔天：停用狀態下可手動執行 job（不會發送），log 出現「值班通知未啟用」且 HTTP 200，表示排程、OIDC 與執行帳號正常：

  ```bash
  gcloud scheduler jobs run firebase-schedule-notifyDutyOnCallDaily-asia-east1 --location asia-east1 --project <projectId>
  ```

## 開啟通知

開啟後的**下一次 09:00** 會送出當月首次通知（今天以前的日子淡化）；開啟前先確認群組預期收到。若在月底最後一天開啟，同一次執行會先送下月、再送當月。

```bash
# functions/.env.<projectId>
DUTY_NOTIFY_ENABLED=true
firebase deploy --config firebase.prod.json --only functions:notifyDutyOnCallDaily
```

不需手動建立 `dutyNotifyState` 文件。

## 錯誤代碼

每次未送成都寫在 `dutyNotifyState/{YYYY-MM}.lastAttempt.errorCode`，並以 ERROR 等級寫 log（`jsonPayload.component="duty-notify"`）。任何失敗都等隔天 09:00 自動再試，不在當天重試；通知月份結束後不再發送。

| 代碼 | 類別 | 意義與處理 |
| --- | --- | --- |
| `SOURCE_NOT_READY` | 來源 | 下月工作表或日曆尚未建立；補齊後隔天自動送出 |
| `SOURCE_EMPTY`、`SHEET_*`、`CALENDAR_*`、`SYNC_FAILED` | 來源 | 同步失敗，原因見[每月值班 runbook](duty-roster.md) 的錯誤代碼 |
| `SYNC_BUSY` | 來源 | 同一月份有其他同步正在進行（例如管理員手動同步）；隔天再試 |
| `INCOMPLETE_MONTH` | 來源 | 該月日文件缺漏；確認同步結果後隔天再試 |
| `UNRESOLVED_EMPTY` | 來源 | 整月名單為空且有無法判斷職能的人員；`lastAttempt.unlistedCount` 為人數，請在 `/Duty` 的「未對應」「未設定職能」篩選補齊暱稱或職稱 |
| `TELEGRAM_REJECTED` | Telegram | Telegram 明確拒收（bot 不在群組、chat ID 錯誤等）；修正後隔天送出 |
| `TELEGRAM_TIMEOUT` | Telegram | 逾時，**可能已送達**；隔天會再送，群組可能收到兩則相同班表 |
| `TELEGRAM_SERVER` | Telegram | 5xx 或回應無法判讀，可能已送達；同上 |
| `TELEGRAM_CONFIG` | 設定 | token 或 chat ID 格式錯誤，檢查 Secret |
| `RENDER_FAILED` | 圖片 | 字型檔缺漏或 SVG 繪製失敗；確認部署包含 `functions/assets/fonts/` |
| `LAYOUT_LIMIT` | 圖片 | 展開完整名單後仍超出 Telegram 圖片限制，不送殘缺名單；需減少單日人數或縮短名稱 |
| `NOTICE_FAILED` | 其他 | 讀寫 Firestore 等非預期錯誤；查看同時間的 log |

可能重複發送的情況（設計上接受，不加鎖或發送前標記；見 [plan](../specs/016-duty-oncall-telegram-notice/plan.md#設計原則對帳不用狀態機)）：

- Telegram 逾時或 5xx 但實際已送達，隔天再送一次。
- 發送成功但寫入 `dutyNotifyState` 失敗（log 為 `NOTICE_FAILED`），隔天依沒有 `sentAt` 再送首次通知。
- Cloud Scheduler 偶發重複觸發，兩次執行重疊。

`lastAttempt.unlistedCount`（未對應或未設定職稱而未列入的人數）不出現在群組訊息，只供管理員補齊。

## 告警

沿用 JSM 週報的 Email notification channel，作法同 [JSM 週報 runbook](jsm-weekly-report.md#email-告警與驗證)，另建 log-based alert：

```text
resource.type="cloud_run_revision"
resource.labels.service_name="notifydutyoncalldaily"
severity>=ERROR
jsonPayload.component="duty-notify"
```

另設 Scheduler job 失敗告警，涵蓋 OIDC、函式未啟動與執行逾時：

```text
resource.type="cloud_scheduler_job"
resource.labels.job_id="firebase-schedule-notifyDutyOnCallDaily-asia-east1"
resource.labels.location="asia-east1"
severity>=ERROR
```

`service_name` 是 Cloud Run 服務的短名稱（`notifydutyoncalldaily`），不是 `projects/.../services/...` 完整路徑；寫成完整路徑的 filter 永遠不會比對到。依 Logs Explorer 中實際紀錄核對。`notReady` 也記 ERROR：月底下月來源尚未建立時會收到告警，屬預期提醒。

## IAM 核對

- `notifyDutyOnCallDaily` 的 Cloud Run 服務不得有 `allUsers`／`allAuthenticatedUsers` invoker；只有 Scheduler 使用的 `duty-roster-sync@` 可呼叫：

  ```bash
  gcloud run services get-iam-policy notifydutyoncalldaily --region asia-east1 --project <projectId>
  ```

- 以未授權身分（例如個人帳號的 identity token）呼叫服務 URL 應回 403。
- runtime service account 沿用 015 的 Firestore 讀寫與試算表、DM 日曆唯讀分享，另需兩個 Telegram Secret 的讀取權。

## 驗收（隔離測試專案）

在隔離測試專案使用虛構名單、專用測試 bot 與群組，綁定該專案獨立 Secret（參數名稱相同），驗證首次與更新通知。不得變更正式 JSM Secret 或寫入正式 `dutyNotifyState`；驗收截圖附在 PR。

1. 設 `DUTY_NOTIFY_ENABLED=true` 部署，從 Cloud Scheduler 手動執行 job：群組收到當月首次通知（今天以前淡化），說明文字只有標題。
2. 修改今天以後某天的 QA／PM，手動同步後再執行 job：收到「【更新】」通知，該日描框並列在「異動」。
3. 不改資料再執行 job：不發送，`lastAttempt.result` 為 `noChange`。
4. 把 bot 移出群組後執行 job：`lastAttempt.errorCode` 為 `TELEGRAM_REJECTED`，收到 Email 告警。

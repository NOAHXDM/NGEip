---
title: 每月值班部署與操作
type: runbook
status: active
updated: 2026-12-27
related:
  - functions/src/duty-roster/
  - tools/duty-nickname-reconcile.cjs
  - firestore.rules
---

# 每月值班部署與操作

015 的設計與部署階段定義見 [plan.md](../specs/015-monthly-duty-roster/plan.md#部署與人工處理)；功能說明見[每月值班](../features/ops-duty.md)。本文件只列實際操作步驟。

## 前置（一次性）

1. runtime service account `duty-roster-sync@<projectId>.iam.gserviceaccount.com`：`noahxdm-eip` 已於來源驗證時建立，當時只授予 `roles/logging.logWriter`，正式部署前需補上 `roles/datastore.user`（同步與暱稱 callable 都要讀寫 Firestore）。部署者需對該帳號有 `roles/iam.serviceAccountUser`。不建立金鑰、不使用 Secret Manager。`createUserAccount` 也使用這個帳號，另需[建立 Auth 帳號的自訂角色](user-accounts.md#部署前)。
2. 啟用 Calendar API、Sheets API 與 Cloud Scheduler API。每日排程不需另外的服務帳號：`syncMonthlyDutyDaily` 與手動同步共用同一個 runtime service account，Firebase 部署時會建立 Cloud Scheduler job（`firebase-schedule-syncMonthlyDutyDaily-asia-east1`）並自動設定呼叫權限；部署者需有建立 Scheduler job 的權限（例如 `roles/cloudscheduler.admin`，專案 Owner／Editor 已包含）。
3. DM 日曆擁有者把日曆分享給該帳號（「查看所有活動詳細資料」）。試算表目前靠「知道連結的人可檢視」授權，建議擁有者另以檢視者個別分享給該帳號。
4. 值班與暱稱 callable 只接受本專案 Hosting 預設網域（`<projectId>.web.app`、`<projectId>.firebaseapp.com`）的瀏覽器呼叫；日後新增自訂網域時，須先把網域加入 `functions/src/duty-roster/http.ts` 的 `dutyCallableOrigins` 並重新部署函式。
5. 在 `functions/.env.<projectId>`（gitignored，不可提交）設定 `SHEET_ID` 與 `DM_CALENDAR_ID`。

## 第一階段：暱稱

前端基本資料與進階資料已改經 callable 儲存，因此 callable 必須先於新版 Hosting 上線。

```bash
npm run functions:build
# 1. 部署暱稱 callable
firebase deploy --config firebase.prod.json --only functions:updateUserProfile,functions:updateUserAdvancedProfile,functions:deleteUserProfile
# 2. 盤點既有暱稱（預設只回報）；無衝突與格式不符後再加 --apply 建立保留
gcloud auth application-default login
node tools/duty-nickname-reconcile.cjs --project <projectId>
node tools/duty-nickname-reconcile.cjs --project <projectId> --apply
# 3. 套用 Rules（users 不可直接改暱稱、claims 禁止用戶端存取）
firebase deploy --config firebase.prod.json --only firestore:rules
```

盤點回報 `conflicts`（兩位在職同仁暱稱相同）或 `invalid`（格式不符）時結束碼為 2，需先由管理員修正其中一方暱稱再重跑。Rules 上線後若用戶端仍是舊版，直接寫入 users 的暱稱會被拒，請提醒使用者重新整理。

## 第二階段：月班表

```bash
firebase deploy --config firebase.prod.json --only functions:syncMonthlyDuty,functions:syncMonthlyDutyDaily
```

1. 讀回 Scheduler job 設定，確認 `schedule: 5 0 * * *`、`timeZone: Asia/Taipei`、`retryCount: 2`、`minBackoffDuration: 420s`。
2. 管理員在 `/Duty` 手動同步當月一次（首次為整月新增），記錄耗時並核對 31 份日班表、`dutySyncState` 成功欄位與鎖已刪除。
3. 核對摘要的「未對應」清單為空；不為空時請本人或管理員補上暱稱後重新同步。
4. 確認後部署 Hosting（`npm run deploy` 或只部署 hosting）。

## 錯誤代碼與處理

| 代碼 | 意義 | 處理 |
| --- | --- | --- |
| `SHEET_NOT_SHARED` | 試算表 403 | 請擁有者以檢視者分享給 runtime service account 後重跑 |
| `CALENDAR_NOT_SHARED` | 日曆 403／404 | 請日曆擁有者分享給 runtime service account |
| `SHEET_FORMAT_INVALID` | 標頭 C 欄不是 `oncall` | 修正試算表版面 |
| `SOURCE_EMPTY` | 找不到當月工作表（名稱須為 `YYYY/M_班表`）、試算表無日期或日曆無事件 | 補齊來源後重跑；既有資料不會被覆蓋。排程預同步下月時視為「尚未建立」略過 |
| `CALENDAR_TOO_MANY_PAGES` | 單月日曆事件超過 10 頁 | 檢查日曆是否有異常大量事件 |
| `*_TIMEOUT`／`*_UNAVAILABLE` | 來源逾時或暫時錯誤 | 稍後重試；持續發生時查看 Functions log |
| 部署時出現「duty-roster: 無法取得有效的專案 ID」 | Firebase CLI 分析原始碼時沒有提供 `GCLOUD_PROJECT`／`FIREBASE_CONFIG`，函式拒絕以無效的執行帳號部署 | 確認以 `--config firebase.prod.json` 部署且已選定專案（`firebase use`）；不要改回 `duty-roster-sync@` 簡寫 |
| `SYNC_IN_PROGRESS` | 同月份已有同步執行中（6 分鐘租約） | 等待完成後再試 |

## 回滾

- 第二階段：還原 Hosting 至前一版；必要時在 Cloud Scheduler 暫停 `syncMonthlyDutyDaily` 的 job。暱稱與管理流程繼續運作。
- 第一階段：保留 claims、Rules 與 callable，停止開放暱稱填寫入口。

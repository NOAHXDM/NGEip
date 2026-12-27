---
title: 帳號管理與在職存取部署
type: runbook
status: active
updated: 2026-12-27
related:
  - functions/src/user-account/
  - firestore.rules
  - storage.rules
---

# 帳號管理與在職存取部署

設計見 [018 plan.md](../specs/018-admin-created-accounts/plan.md)。

## 部署前

1. 確認所有在職同仁與管理員都有 `users/{uid}` 文件，文件 ID 等於 Auth UID；`exitDate` 為未設定、`null`、空字串或 Timestamp。其他型別會被視為沒有資格。
2. 確認 `systemConfig/license` 存在，且 `maxUsers` 為整數。
3. 在 Firebase Console 的 Authentication 設定確認已停用使用者自行註冊、已啟用電子郵件列舉防護與電子郵件／密碼登入。
4. 授予執行帳號建立 Auth 帳號的權限。沿用[每月值班](duty-roster.md)的 `duty-roster-sync` 帳號，只多三項權限，不使用含修改權限的 `roles/firebaseauth.admin`：

```bash
gcloud iam roles create accountCreator --project <projectId> \
  --title "Account Creator" --stage GA \
  --permissions firebaseauth.users.create,firebaseauth.users.get,firebaseauth.users.delete

gcloud projects add-iam-policy-binding <projectId> \
  --member "serviceAccount:duty-roster-sync@<projectId>.iam.gserviceaccount.com" \
  --role "projects/<projectId>/roles/accountCreator" --condition None
```

## 部署順序

新前端可搭配舊 Rules；舊前端遇到新 Rules 時無法註冊，也不會說明失去資格的原因，因此 Rules 最後部署。首次上線不要直接執行 `npm run deploy`，它會同時部署前端與 Rules。

```bash
npm run functions:build
firebase deploy --config firebase.prod.json --only functions:createUserAccount,functions:updateUserProfile,functions:updateUserAdvancedProfile,functions:deleteUserProfile,functions:syncMonthlyDuty
npm run build
firebase deploy --config firebase.prod.json --only hosting
firebase deploy --config firebase.prod.json --only firestore:rules,storage
```

首次部署使用跨服務讀取的 Storage Rules 時，Firebase CLI 可能要求授權 Storage 讀取 Firestore，須同意。

部署 Rules 前，先以管理員在新前端新增一位測試同仁，確認收到信件並能設定密碼後登入。

部署 Rules 後確認：

1. 一般同仁可以讀取首頁、上傳與刪除申請附件、更換頭像。
2. 管理員可以審核特休，以及上傳、讀取與刪除歷程附件。
3. 將測試同仁的離職日設為過去，該帳號會被登出且無法再登入使用。

Storage 每次評估最多讀兩份 Firestore 文件的限制只在正式環境生效，第 1、2 項不可省略。

## 退回

依相反順序：先退 Rules，再退 Hosting，最後才退 Functions。

1. 確認 `systemConfig/adminBootstrap` 已存在；不存在時先在 Console 建立，`adminUid` 填既有管理員的 UID，避免舊 Rules 重新開放首位管理員註冊。
2. 從前一個 tag 取出 `firestore.rules`、`storage.rules` 重新部署。
3. 在 Firebase Console 將 Hosting 還原至前一版。
4. 只在 Functions 本身有問題時，從前一個 tag 重新部署四個既有 callable，並刪除 `createUserAccount`。

退回期間仍須維持停用自行註冊。已建立的帳號與同仁資料不需回復。

## 全新環境的第一位管理員

前端不能建立第一位管理員，須在 Firebase Console 手動建立：

1. Authentication 新增使用者，填寫電子郵件與密碼，複製 UID。
2. Firestore 建立 `users/{UID}`：

| 欄位 | 型別 | 值 |
| --- | --- | --- |
| `name` | string | 姓名 |
| `email` | string | 與 Auth 相同，小寫 |
| `role` | string | `admin` |
| `startDate` | timestamp | 到職日 |
| `remainingLeaveHours` | number | `0` |
| `remoteWorkEligibility` | string | `N/A` |
| `remoteWorkRecommender` | array | 空陣列 |

3. Firestore 建立 `systemConfig/license`：

| 欄位 | 型別 | 值 |
| --- | --- | --- |
| `maxUsers` | number | 在職人數上限 |
| `initialSettlementYear` | number | 開始結算的年份 |
| `timeFilterRange` | boolean | `false` |
| `overtimePriorityReplacedByLeave` | array | 空陣列 |
| `lastUpdated` | timestamp | 目前時間 |

之後以這位管理員登入，在同仁頁新增其他人。

本機開發沒有可用的 `firestore-backup` 時，在 Emulator UI（`http://localhost:4000`）以相同步驟建立。使用「新增同仁」前先執行 `npm run functions:build`。Auth Emulator 不會真的寄信，設定密碼的連結顯示在 `npm start` 的終端機。

## 問題處理

| 狀況 | 處理 |
| --- | --- |
| 新增同仁顯示電子郵件已被使用，但同仁清單沒有這個人 | 在 Authentication 找到該帳號，確認沒有對應的 `users` 文件且不再使用後刪除，再重新新增 |
| 新增同仁顯示系統錯誤 | 查看 `createUserAccount` 的 log；出現 `insufficient-permission` 時檢查上方 IAM 設定 |
| 已建立但沒收到信 | 在登入頁使用「忘記密碼」重寄，並檢查垃圾郵件 |
| 在職同仁登入後被登出 | 檢查 `users/{uid}` 是否存在，以及 `exitDate` 的型別與時間 |

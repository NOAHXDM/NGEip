---
title: 管理員建立帳號與在職存取實作計畫
type: plan
id: "018"
status: active
updated: 2026-12-27
related:
  - firestore.rules
  - storage.rules
  - functions/src/user-account/
  - src/app/services/user.service.ts
  - tools/member-access-rules-emulator-tests.cjs
  - tools/user-account-emulator-tests.cjs
supersedes: []
---

# 管理員建立帳號與在職存取實作計畫

需求見 [spec.md](spec.md)，部署步驟見[帳號管理與在職存取部署](../../runbooks/user-accounts.md)。

## 在職判斷

`users/{uid}` 存在，且 `exitDate` 為未設定、`null`、`''` 或晚於現在。四處各有一份實作，由測試以相同案例維持一致：

| 位置 | 函式 |
| --- | --- |
| `firestore.rules`、`storage.rules` | `isActiveMember()` |
| `functions/src/duty-roster/model.ts` | `isActiveMember()` |
| `src/app/services/user.service.ts` | `isActiveMember()` |

不使用 custom claims：claims 要等 ID token 更新才生效，還要另外維護同步。

## Firestore Rules

- 原本只檢查登入或只比對 UID 的條件都加上 `isActiveMember()`；`isAdmin()` 也要求在職。
- `users/{uid}` 允許本人 `get`，讓前端判斷資格；`list` 需在職。前端不能建立 `users` 或 `systemConfig/license`，本人也不能改 `exitDate`。
- 每次請求多讀一份 `users/{uid}`，重複引用同一份文件不重計次數。特休審核等批次流程以 Emulator 驗證未超過單次 10 份、批次 20 份的[上限](https://firebase.google.com/docs/firestore/security/rules-conditions#access_call_limits)。

## Storage Rules

正式環境[每次評估最多讀兩份 Firestore 文件](https://firebase.google.com/docs/storage/security/rules-conditions#enhance_with_firestore)，Emulator 不會擋。各分支讀取的文件如下（U＝`users/{uid}`、S＝upload session、Q＝cleanup queue）：

| 路徑 | 操作 | 文件 | 份數 |
| --- | --- | --- | --- |
| 頭像 | 讀取、上傳、刪除 | U | 1 |
| 申請附件、歷程附件 | 讀取 | U | 1 |
| 申請附件、歷程附件 | 上傳 | S＋U | 2 |
| 申請附件 | 管理員刪除他人檔案 | U | 1 |
| 申請附件、歷程附件 | 建立者依 session 刪除 | S＋U | 2 |
| 申請附件、歷程附件 | 建立者依 queue 刪除 | S＋Q | 2 |
| 歷程附件 | 其他管理員依 queue 刪除 | S＋Q＋U | 3 |

- 最後一列在本次之前就是三份，前端沒有這個操作：queue 只由建立者處理。
- 申請附件依 queue 刪除原本要先讀 U 判斷管理員而成為三份，改為先比對擁有者後降為兩份。
- queue 分支不檢查在職，否則會超過兩份。queue 只能由在職者在移除附件的同一批次建立，離職後殘留的 queue 只能刪除申請已不再引用、原本就排定刪除的檔案；殘留的 session 則不能再上傳、讀取或刪除。

## 建立帳號

`createUserAccount`（2nd gen、`asia-east1`）與每月值班 callable 共用執行帳號、CORS、錯誤轉換與授權。`service.ts` 為業務邏輯，`http.ts` 為 trigger adapter。

1. 驗證輸入只含 `name`、`email`，並正規化。
2. 以唯讀交易檢查呼叫者、人數上限與重複的電子郵件。
3. 以伺服器產生的 UID 建立 Auth 帳號。Auth 本身保證電子郵件唯一。
4. 在交易內重做第 2 步的檢查並建立 `users/{uid}`，因此同時送出也不會超過上限。
5. 第 3 步起任何失敗，都清除該 UID 的帳號與文件。只使用自己產生的 UID，不會碰到既有帳號。

清除本身也失敗時，可能留下沒有同仁資料的 Auth 帳號。它不能存取任何資料，但會讓同一電子郵件無法再新增，須到 Console 刪除；不為此新增重試佇列。

## 前端

- `UserService` 以登入狀態與本人文件推導 `access$`；`currentUser$`、`list$` 隨帳號切換重新訂閱，登出或權限被拒時不會中斷。離線且沒有快取時不判定為無資格。
- `AppComponent` 是唯一處理無資格帳號的地方：登出、顯示原因、回登入頁。路由守衛只負責導向。
- 寄信由前端呼叫 `sendPasswordResetEmail`，與「忘記密碼」共用。

## 讀取成本

[Firestore 計費](https://firebase.google.com/docs/firestore/pricing)對規則引用的文件每次請求只收一次讀取，不論引用幾次。

| 操作 | 增加的讀取 |
| --- | --- |
| 原本只檢查登入的查詢、單筆讀取或寫入 | 1 |
| 原本就會檢查管理員的操作 | 0 |
| 本人讀取自己的 `users` 文件 | 0 |

即時監聽在建立、結果更新、離線後重新連線時各會重新評估一次規則。以上依官方文件估算，Emulator 不提供計費數據，未經正式環境實測。

## 測試

- `test:member-access-rules`：各類帳號對所有集合與 Storage 的讀寫，以及批次流程的讀取上限。
- `test:user-account`：以 Auth Emulator 的真實 ID token 驗證授權、輸入、重複電子郵件、名額、並發與失敗清除。
- `test:duty-roster`：既有 callable 拒絕離職者。
- `test:meal-integration`：`src/app/login/testing/` 以 Auth 與 Firestore Emulator 驗證無資格帳號登出、使用中離職與切換帳號。

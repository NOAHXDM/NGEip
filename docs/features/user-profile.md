---
title: 個人資料
type: feature
status: shipped
updated: 2026-12-13
related:
  - src/app/user-profile/
  - src/app/user-list/
  - src/app/user-detail/
  - src/app/utils/remote-work-recommendation.ts
---

# 個人資料

## 個人資料版面

- `/MyProfile` 左側為頭像與更換入口，右側為頁籤：「基本資料」、「進階資料」（僅管理員）、「特休」、「補助額度」、「通知」。
- 管理員從同仁詳情按「編輯資料」開啟同一元件的「編輯同仁資料」Dialog：沒有「通知」頁籤，另有「職場屬性報告」頁籤。
- 表單未修改時停用「儲存變更」，修改欄位標示「已修改」，「取消變更」還原至最後儲存值；版面細節見 [DESIGN.md](../../DESIGN.md)。

## Telegram 聯絡資訊

- Telegram 使用者名稱為選填欄位，接受 5–32 位英文字母、數字或底線；輸入開頭 `@` 時會在儲存前自動移除，Firestore 僅保存正規化後的 username。
- 欄位位於「基本資料」的生日下方。
- 有合法 Telegram username 的在職同仁，會在同仁詳情的電話下方顯示「Telegram：聯繫 {姓名}」連結；離職同仁不顯示聯絡資訊。介面不顯示 username 文字。
- 點擊連結另開 `https://t.me/{username}`。今日值班面板與 `/Duty` 的人員 chip 也使用同一 username（見[每月值班](ops-duty.md)）。

## 值班暱稱

- 「基本資料」Telegram 欄位下方可選填「暱稱」，用來對應值班試算表與 DM 日曆上的名稱；1–20 個字，只能是文字或數字（不含空白與符號）。
- 暱稱在在職同仁間唯一，比對時不分大小寫並做全形／半形正規化；重複時欄位顯示「暱稱已由 X 使用」。清空即釋放。
- 暱稱由本人或管理員經 Cloud Function 儲存（基本資料整體改經 `updateUserProfile`），使用者不能直接改寫 Firestore 的暱稱欄位。
- 管理員設定離職日時自動釋放暱稱；清除離職日（復職）時重新保留，若暱稱已被他人使用則整筆不儲存並提示先修改暱稱。進階資料改經 `updateUserAdvancedProfile` 儲存。

## 遠距工作推薦

- 「基本資料」的「遠距工作」群組可設定遠距工作資格（WFH4.5／WFH2／N/A）與推薦人；推薦人選單排除本人與已離職同仁，已儲存的離職推薦人保留並標示「（已離職）」。
- 推薦關係只存在受推薦者文件的 `remoteWorkRecommender`；「我推薦的同仁」由已載入的同仁清單依 UID 反查，不另開 Firestore 查詢。
- 個人資料顯示唯讀的「我推薦的同仁」名單，可點擊開啟同仁詳情；管理員編輯同仁資料時顯示「{姓名}推薦的同仁」。
- 同仁清單（`/Users`）有「遠距工作」欄，顯示資格與推薦人並標示「（我）」「（已離職）」；可依資格排序（WFH4.5 → WFH2 → N/A），並可依推薦人多選篩選（含「我」與「未設定推薦人」）。

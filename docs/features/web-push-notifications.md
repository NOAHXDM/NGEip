---
title: 瀏覽器推播通知
type: feature
id: "008"
status: shipped
updated: 2026-12-12
related:
  - src/app/notifications/
  - src/firebase-config.json
---

# 瀏覽器推播通知

- 使用者可在個人資料最後一個「通知設定」Tab 管理此瀏覽器的通知偏好；管理者不能代為開啟，也不提供無法保證送達的裝置狀態檢視。
- FCM Token 僅由 Firebase SDK 在瀏覽器端管理，不顯示、不寫入 Firestore，也不與使用者帳號綁定。
- 通知偏好與登入狀態分離：登出不會停用通知；使用者明確停用後，背景生命週期不得自動重新訂閱。
- 發送範圍限定為 Firebase Console 的非敏感全體廣播；個人化、交易型通知、分群或送達追蹤必須另立規格與安全設計。
- iOS／iPadOS 16.4+ 需先透過 Safari 加入主畫面，再從主畫面圖示開啟網站；Android 可透過 Chrome 安裝應用程式或加入主畫面。
- Firebase Web App 設定集中於 `src/firebase-config.json`；`npm run build` 會在建置前依 lockfile 的 Firebase SDK 版本產生 `public/firebase-messaging-sw.js`。

## 相關規格

- [008 瀏覽器推播通知](../specs/008-web-push-notifications/spec.md)

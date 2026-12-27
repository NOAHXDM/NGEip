---
title: 架構約束
type: convention
status: active
updated: 2026-12-27
related:
  - firestore.rules
  - storage.rules
  - functions/src/
  - tools/material-icons-subset.py
  - tools/material-icons.mjs
---

# 架構約束

不可違反的技術原則見 [AGENTS.md](../../AGENTS.md)；本文件記錄細部約束。

## 驗證與使用者資料

- 所有使用者驗證皆使用 Firebase Authentication
- 使用者主檔儲存在 Firestore 的 `users` 集合
- 每位使用者資料必須以 Firebase UID 作為文件主鍵或可唯一映射的鍵值
- `users` 集合是使用者狀態的唯一資料來源。資料存取以「有 `users` 文件且 `exitDate` 未設定、為空或在未來」為準，Rules、Storage Rules、Functions 與前端必須一致；同仁清單、暱稱與人數上限則以未設定 `exitDate` 者為在職
- 帳號只能由在職管理員經 `createUserAccount` 建立，前端不能建立 `users` 文件
- `systemConfig/license` 僅儲存 `maxUsers` 等系統設定，不儲存目前在職人數
- 系統設定畫面與新增同仁的人數上限檢查皆由 `users` 集合即時計算目前在職人數

## 資料儲存

- 系統資料統一使用 Cloud Firestore
- 不可使用 Firebase Realtime Database
- 私有申請附件儲存在 `request-attachments/{kind}/{requestId}/{sessionId}/{attachmentId}`，正式 metadata 隨 attendance/subsidy parent 文件保存。
- 附件上傳、替換與清理須透過 upload session／cleanup queue 維持 reference；不得產生無 parent、session 或 queue 的實體檔。
- 新增資料模型時，必須在 `plan.md` 說明：
  - 集合與文件結構
  - 查詢路徑與索引需求
  - 預估讀寫熱點與成本控制策略

## 安全規則

- 所有前端資料存取都必須通過 `firestore.rules`
- 新增集合、權限或敏感欄位時，必須同步更新安全規則與測試
- 不得以「先開放再補規則」作為正式流程
- 存取條件使用 `isActiveMember()` 或 `isAdmin()`，不可只檢查是否登入
- Storage Rules 每次評估最多讀兩份 Firestore 文件，Emulator 不會擋；修改時須逐一計算各分支（見 [018 plan.md](../specs/018-admin-created-accounts/plan.md#storage-rules)）
- Cloud Functions 使用 Admin SDK 時必須在函式內驗證 Auth、角色、輸入 schema 與資源所有權

## Cloud Functions

- 新增伺服器端流程優先使用 Cloud Functions for Firebase 2nd gen。
- 正式環境預設部署至 `asia-east1`，與 `noahxdm-eip` default Firestore 的實際 location 一致。
- Firestore 事件觸發不保證順序且可能重複投遞，所有處理器都必須可冪等重試。
- 外部 API 憑證使用 Secret Manager，不得放入儲存庫、前端 environment 或 Firestore。

## 前端與套件

- 前端以 Angular 21 儲存庫結構為準
- 所有 Firebase 互動必須使用官方 Firebase JavaScript SDK
- 任何新套件都必須以「無法由 Angular、原生 Web API 或既有依賴解決」為前提
- 「今天／本週／本月」等相對日期不可在元件或服務建立時以 `new Date()` 固定；一律由 `ClockService.select()` 推導，區間未改變時不得重新查詢 Firestore。出勤、補助、餐費的區間採瀏覽器本地時區（`date-range.ts`），值班採 Asia/Taipei（`taipeiDate`）

## 圖示字型

畫面圖示使用自架的 Material Icons 子集 `public/fonts/material-icons-<內容 hash>.woff2`，由 `src/index.html` 預載。只收錄原始碼出現的圖示；未收錄的圖示會顯示成英文字。

- 新增或更換圖示後執行 `uv run tools/material-icons-subset.py`（需要 [uv](https://docs.astral.sh/uv/) 與網路）。腳本從 Google Fonts 下載完整字型、收錄 `src/` 中所有與圖示同名的單字、重新產生子集並更新 `src/index.html` 的檔名；將變更一併提交。
- `npm run test:material-icons`（納入 `npm run verify` 與 CI，不需網路）從樣板與 TypeScript 收集圖示名稱，缺漏或無法判定來源時失敗。
- 圖示名稱必須是完整的字串常值，不可拼接。以變數、屬性、函式或參數提供時，名稱須以 `icon` 或 `icons` 結尾，例如 `statusIcon()`、`{ icon: 'school' }`。
- 不可從 Firestore 等外部資料決定圖示名稱；檢查無法涵蓋執行期資料。
- 字型來自 Google 的 Material Icons（Apache-2.0），經子集化修改；授權全文見 [`LICENSE-material-icons.txt`](../../public/fonts/LICENSE-material-icons.txt)。

## 遺留注意事項

- Cloudinary 已全面移植至 Firebase Storage（使用者頭像）並完成清理：移除 widget script、`cloudinary`/`dotenv` 依賴、系統設定的 Cloudinary 欄位與舊清理工具。頭像改存確定性路徑 `avatars/{uid}/avatar.webp`，孤兒檔清理見 `tools/storage-orphan-audit.js`。詳見 [`specs/003-cloudinary-to-storage/plan.md`](../specs/003-cloudinary-to-storage/plan.md)。
- `angular.json` 目前仍可見 `skipTests` 的歷史設定；此設定不會凌駕專案憲章，所有新功能仍必須補齊測試。

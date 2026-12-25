# AGENTS.md

此檔案是所有代理人（Claude Code、Codex 等）在此儲存庫工作的**唯一規範來源**。
`CLAUDE.md` 僅匯入本檔，請勿在其他地方另寫一份規範。

## 文件查詢入口

- 查任何文件前，先讀 [`docs/README.md`](docs/README.md)（文件總索引），依索引找對應文件。
- 文件撰寫、命名、存放位置與 frontmatter 規範見 [`docs/conventions/documentation.md`](docs/conventions/documentation.md)。
- 同一件事只寫在一個地方；其他文件只放連結，不複製內容。
- 新增、搬移或刪除文件後執行 `npm run docs:check`（CI 會檢查 frontmatter、相對連結與索引涵蓋）。

## 語言與治理

- 所有對話、spec、plan 與使用者文件 MUST 使用繁體中文（zh-TW）。
- `spec.md` 只記錄產品需求、使用者情境與驗收標準。
- `plan.md` 只記錄技術實作、架構決策、Firebase 設計、索引、安全規則與測試策略。

## 專案概述

NGEip 是一套以 Angular 21 與 Firebase 為基礎的企業資訊入口網站（EIP），
處理使用者管理、出勤、請假、補助與系統設定等流程。

## 不可違反的技術原則

1. **後端功能 exclusively 使用 Firebase**：僅可使用 Firebase Authentication、Cloud Firestore、Firebase Storage、Firebase Hosting、Firebase Cloud Messaging、Cloud Functions for Firebase。
2. **驗證唯一來源**：所有使用者驗證皆使用 Firebase Authentication；使用者資料儲存在 Firestore，並以 Firebase UID 作為 key。
3. **資料儲存唯一來源**：系統資料只能使用 Cloud Firestore，不可使用 Realtime Database。
4. **存取邊界必須同步維護**：前端資料存取必須受 `firestore.rules` 驗證；Cloud Functions 使用 Admin SDK 時必須在伺服器端顯式授權。
5. **前端互動限制**：所有 Firebase 操作必須使用官方 Firebase JavaScript SDK；外部套件應維持最少。
6. **效能與成本優先**：避免不必要讀取、重複監聽與大型查詢；設計時需考量索引與成本。
7. **測試是交付門檻**：所有 business logic 必須具備單元測試與整合測試。

## 開發指令

### 本地開發

```bash
npm start
npm run build
npm run watch
npm test -- --watch=false
npm run verify
```

- 代理人執行測試時一律加上 `--watch=false`，否則程序會停在監聽模式並持續佔用記憶體；只改到單一範圍時先用 `--include='src/app/<功能>/**/*.spec.ts'`，提交前執行 `npm run verify`，一次並行跑完所有檢查、測試與建置，不要逐項序列執行。
- Emulator 測試直接執行對應的 `npm run test:*`，包裝工具會自動選用 JDK 21，不需要先設定 `JAVA_HOME`。
- 沒有 `firebase.json`：本機用 `firebase.local.json`，正式環境用 `firebase.prod.json`。
- 建置、測試與部署在前景執行並設定 `timeout`（`npm run build` 約 10 秒，設 60 秒），不要丟到背景空等，也不要在工作還沒結束時就結束回合。輸出已顯示完成但程序沒有退出時，終止它、繼續後續步驟，並在回報中說明。

### 部署

```bash
npm run deploy
firebase login
```

## 寫程式與設計的準則

- **不寫註解**：不新增任何程式碼註解，包含 JSDoc、測試、HTML、SCSS 與設定檔；鄰近檔案有註解也不沿用。用命名與結構表達意圖，取捨寫在 commit 或 PR。修改處既有的註解若已失效就刪除。
- **選最簡單的做法**：優先由既有資料推導結果，寧可接受並寫明少見情況的小代價，也不為它新增集合、狀態列舉、鎖、租約、重試佇列或人工核對流程。規格與計畫同樣適用，篇幅只寫到足以實作。
- **只改被要求的範圍**：不順手重構或加防護；但行為改變時，同步更新相關測試、功能文件、規格與 `CHANGELOG.md` 的 `[Unreleased]`，並移除因此不再使用的程式碼。

## 實作注意事項

### Firebase 使用方式

- Authentication：僅使用 Firebase Authentication（email/password 或核准的 OAuth）
- Firestore：資料模型優先平坦化，文件與查詢設計需兼顧索引與成本
- Storage：檔案與媒體應使用 Firebase Storage
- Hosting：前端預設部署至 Firebase Hosting
- Cloud Messaging：僅用於通知投遞；瀏覽器通知需由使用者明確同意。若保存 Token、綁定帳號或傳送個人化／交易型內容，必須先於 plan.md 完成生命週期、權限與安全設計。
- Cloud Functions：優先使用 2nd gen 與官方 `firebase-functions` / `firebase-admin` SDK；正式環境預設區域為與 default Firestore 一致的 `asia-east1`。
- Functions 授權：Admin SDK 不受 Security Rules 約束，函式內必須驗證 Auth、角色、輸入 schema 與資源所有權；事件 trigger 必須可冪等重試。
- Functions 密鑰：外部 API 憑證僅可放在 Secret Manager 並綁定至必要函式，不得寫入 Git、前端 environment 或 Firestore。

### Angular 結構

- 以 Angular 21 單一應用程式結構為準
- 功能頁面、元件、服務與守衛應清楚分層
- Firebase 存取請集中於可測試的服務層，避免在元件中散落查詢邏輯

### 安全與測試

- 任何新增集合、欄位權限或角色流程，都要同步更新 `firestore.rules`
- 單元測試需驗證商業規則、資料轉換與邊界條件
- 整合測試需驗證 Angular 與 Firebase 的資料流、授權與錯誤處理
- Cloud Functions 商業邏輯需與 trigger adapter 分離，並使用 Functions Emulator 或等價受控整合測試驗證觸發、授權、重試與失敗路徑
- 若產生器未自動建立測試檔，仍需手動補齊

## 遺留項目提醒

- 不得引入 Cloudinary 或其他第三方後端。`tools/storage-orphan-audit.js` 註解中的 Cloudinary 字串不是功能依賴。
- `angular.json` 的 `skipTests` 為歷史設定，不代表可略過測試要求。

## Git 工作流程

- 合併 PR 時使用 merge commit，讓分支歷史接回 `main`；除非明確要求，不使用 squash merge。
- 合併屬於收尾的一部分：確認 PR 已合併後，直接刪除該 PR 的遠端與本機分支，切回 `main` 並拉到最新，不必再詢問。
- 處理 PR 審查意見（含 bot）時，逐點對照程式碼查證。由這個 PR 造成、查證屬實的錯誤（使用者看到錯誤結果、權限漏洞、前端與 Rules 或規格不一致、測試會互相影響），即使少見，幾行能解決就直接修並補測試。其他一律不改，只在回覆說明：不成立的主張、要求補註解、PR 之前就存在的問題、減少讀取之類的優化，以及需要新增畫面、狀態或分支的改善。改完後執行相關測試，commit 並推送到同一個 PR 分支，再於 PR 留言逐點說明採納與不採納的理由。

### 發版

使用者說的 mirror version 是 minor 版號。未指定版號時，只有修正用 patch，有新功能用 minor。

1. 在最新的 `main` 上，以 `git log --first-parent <上一個 tag>..HEAD` 列出所有 PR；CHANGELOG 新版段落須涵蓋每一個，包含 CI、測試與工具類，並逐一附上 `#編號`。
2. 更新 `package.json` 與 `package-lock.json`（`npm version <版號> --no-git-tag-version`）、`README.md` 的目前版本，以及受影響的文件。
3. 執行 `npm run verify`，commit 後推送 `main`，再建立並推送 `v<版號>` tag。
4. 使用者要求部署時，在 tag 推送後執行一次 `npm run deploy`。

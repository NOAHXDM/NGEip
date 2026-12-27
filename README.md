# NGEip

[![Contributors](https://img.shields.io/github/contributors/NOAHXDM/NGEip.svg?style=for-the-badge)](https://github.com/NOAHXDM/NGEip/graphs/contributors)
[![Forks](https://img.shields.io/github/forks/NOAHXDM/NGEip.svg?style=for-the-badge)](https://github.com/NOAHXDM/NGEip/network/members)
[![Stargazers](https://img.shields.io/github/stars/NOAHXDM/NGEip.svg?style=for-the-badge)](https://github.com/NOAHXDM/NGEip/stargazers)
[![Issues](https://img.shields.io/github/issues/NOAHXDM/NGEip.svg?style=for-the-badge)](https://github.com/NOAHXDM/NGEip/issues)
[![License](https://img.shields.io/github/license/NOAHXDM/NGEip.svg?style=for-the-badge)](LICENSE.txt)
[![Version](https://img.shields.io/github/package-json/v/NOAHXDM/NGEip?style=for-the-badge)](package.json)
[![Last Commit](https://img.shields.io/github/last-commit/NOAHXDM/NGEip?style=for-the-badge)](https://github.com/NOAHXDM/NGEip/commits/main)
[![Ask DeepWiki](https://deepwiki.com/badge.svg)](https://deepwiki.com/NOAHXDM/NGEip)

NGEip 是一套以 **Angular 21 + Firebase** 為核心的企業資訊入口網站（EIP）。
本專案後端能力統一使用
Firebase Authentication、Cloud Firestore、Firebase Storage、Firebase Hosting 與 Cloud Functions for Firebase。
Firebase Cloud Messaging 則負責經使用者同意後的非敏感瀏覽器推播。

目前版本：**4.12.0**

## 專案定位

- 服務企業內部的人員資料、出勤、請假、補助與系統設定流程
- 以 Firebase 為唯一後端平台，集中管理驗證、資料存取、檔案儲存、推播與部署
- 以繁體中文（zh-TW）作為規格、計畫與使用者文件的主要語言

開發與代理人規範（技術原則、Firebase 使用方式、測試要求）以 [AGENTS.md](AGENTS.md) 為唯一來源。

## 主要功能

| 功能 | 說明 |
| --- | --- |
| 帳號、登入與角色管理 | 由管理員[新增同仁](docs/features/user-profile.md#帳號)，僅在職同仁可存取資料 |
| [出勤申請與審核](docs/features/attendance.md) | 申請類型、加班原因、審核權限、代理人代改、加班通報人核准 |
| 請假規則、餘額與異動管理 | 特休餘額隨審核原子扣除／補回（見[出勤申請與審核](docs/features/attendance.md)） |
| [補助](docs/features/subsidy.md) | Training + AI Tool 共用額度池、筆電補助分期追蹤 |
| [申請附件](docs/features/request-attachments.md) | Attendance 與 subsidy 多檔附件、畫面內預覽、異動稽核與孤兒檔治理 |
| [使用者歷程時間軸](docs/features/user-journey-timeline.md) | 合併補助申請與 Admin 事件，依業務日期分頁呈現 |
| [評量考核系統](docs/features/peer-evaluation.md) | 匿名互評、隨機快選指派、Z-score 校正、屬性雷達圖與職業原型 |
| [每月值班／On-call](docs/features/ops-duty.md) | 首頁今日值班面板與 `/Duty` 月班表（試算表與 DM 日曆每日同步） |
| [個人資料](docs/features/user-profile.md) | 個人資料頁籤、Telegram 聯絡資訊、遠距工作資格與推薦關係 |
| [瀏覽器推播通知](docs/features/web-push-notifications.md) | 使用者自行允許或停用，含 iOS／Android 加入主畫面教學 |
| [Jira Google Docs 描述同步](docs/features/jsm-google-doc-description.md) | Cloud Function 將留言指定文件的純文字寫入工單描述 |
| [JSM 每週報表](docs/features/jsm-weekly-report.md) | 依政府行事曆於最後工作日產生已完成工單 Excel 並傳送 Telegram |
| 系統設定 | 人數上限等系統參數；在職人數由 `users` 集合即時計算（見[架構約束](docs/conventions/architecture.md)） |

## 技術堆疊

- **Frontend**：Angular 21、TypeScript、Angular Material、Bootstrap 5
- **Backend Platform**：Firebase Authentication、Cloud Firestore、Firebase Storage、Firebase Hosting、Firebase Cloud Messaging、Cloud Functions for Firebase 2nd gen
- **Testing**：Karma、Jasmine、Firebase Emulator Suite
- **Utilities**：date-fns

> 外部套件必須維持最少；若新增依賴，需先在 `plan.md` 說明必要性與替代方案。

## 快速開始

### 先決條件

- Node.js 22（與 Cloud Functions runtime 及 CI 一致）
- npm 10+
- Angular CLI 21+
- Firebase CLI：`npm install -g firebase-tools`
- 可存取的 Firebase 專案與對應設定檔

### 安裝

```bash
git clone https://github.com/NOAHXDM/NGEip.git
cd NGEip
npm install
```

### 本地開發

```bash
npm start
```

目前開發流程會啟動既有的 Firebase Emulator 設定，至少包含：

- Firebase Auth Emulator：`http://localhost:9099`
- Firestore Emulator：`http://localhost:8080`
- Storage Emulator：`http://localhost:9199`
- Functions Emulator：`http://localhost:5001`

第一次使用需先建立管理員，見[全新環境的第一位管理員](docs/runbooks/user-accounts.md#全新環境的第一位管理員)。

常用指令：

```bash
npm run build      # 正式環境建置至 dist/angular-eip
npm run functions:build  # 編譯 Cloud Functions TypeScript
npm run functions:test   # 執行 Cloud Functions 單元與 HTTP 契約測試
npm run watch      # 開發模式建置並監聽變更
npm run generate:messaging-sw  # 依共用 Firebase 設定產生 Messaging Service Worker
npm test           # 執行單元測試
npm run test:attendance-rules       # 執行 attendance 審核／特休 Firestore Rules 矩陣
npm run test:attachment-rules       # 執行附件 Firestore／Storage Rules 矩陣
npm run test:journey-rules          # 執行使用者歷程 Firestore／Storage Rules 矩陣
npm run test:journey-integration    # 執行使用者歷程 Angular + Firestore Emulator 整合測試
npm run test:member-access-rules    # 執行在職存取 Firestore／Storage Rules 矩陣
npm run test:user-account           # 執行新增同仁 callable 整合測試
npm run test:attachment-audit       # 執行附件孤兒分類測試
npm run audit:request-attachments   # 正式資料 dry-run（需 Admin SDK 憑證）
npm run deploy     # 建置並部署至 Firebase（使用 firebase.prod.json）
```

CI 範圍與 Emulator 整合測試注意事項見[測試要求](docs/conventions/testing.md)。

## 文件

所有文件的索引見 [docs/README.md](docs/README.md)，常用入口：

- [架構約束](docs/conventions/architecture.md)、[測試要求](docs/conventions/testing.md)、[文件撰寫規範](docs/conventions/documentation.md)
- [正式部署檢查清單](docs/runbooks/deployment.md)
- [功能規格](docs/README.md#功能規格)、[設計稿](docs/README.md#產品與設計)
- [版本紀錄](CHANGELOG.md)

## 授權

本專案採用 MIT License，詳見 `LICENSE.txt`。

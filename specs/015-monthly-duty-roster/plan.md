# 每月值班／On-call 實作計畫

## 實作對應

### 前端：月視圖頁面（`/Duty`）

- 新增 `src/app/duty/` 模組，沿用既有 lazy-load 路由寫法掛在 `app.routes.ts` 的 Layout children 內（`authGuard` 已在父層），不另開 layout。
- 元件分工：
  - `duty-monthly.component`：月份切換（Asia/Taipei 當月為預設）、職能篩選（select 下拉單選，不支援多選）、同步狀態列、同步按鈕（僅管理員可見，依 `UserService.isAdmin$`）。月曆格以職能分組列出 on-call，不標示資料來源名稱；未對應暱稱歸入「未對應」群組。篩選選項由當月資料動態產生：該月 on-call 人員的 distinct `jobTitle`（例如 Infrastructure、Backend Developer、Database Administrator、Frontend Developer），另加「未對應暱稱」；DM 不是篩選選項。選某職能時，月曆格與當日詳情只顯示該 `jobTitle` 的人員；Infrastructure 的職能即其 `jobTitle`（試算表 9 人的職稱皆為 Infrastructure），DM 人員的職能取自 `resolved.jobTitle`，未對應者歸入「未對應暱稱」。
  - 月曆格子元件（桌面）／逐日清單（手機，`<768px` 改清單呈現，沿用 DESIGN.md 的手機資料卡做法）。
  - 當日詳情：Infrastructure 早／中／On-call＋休／假／例會，DM 顯示 3 組原標題名單，對應後依每人的 `jobTitle` 分組，未對應者列在未對應群組。
- 資料讀取：新 `DutyMonthlyService` 以 AngularFire 查詢 `dutyRosterDays`（`where('month', '==', 'YYYY-MM')`），另讀 `dutySyncState/{YYYY-MM}` 顯示同步狀態；頁面不直接讀試算表或日曆。
- 入口：首頁 `OpsDutyPanelComponent` 的「開啟班表」旁加「查看月班表」連結（或手機 `MoreSheetComponent` 內加一項，二選一，實作時依版面決定）；桌面導覽不新增主連結。
- 月曆格子的國定假日標示直接讀 `dutyRosterDays.isNationalHoliday`（`true` 顯示「國定假日」，`false`／`null` 不顯示）；前端不直接讀 `jsmWeeklyReportCalendars`。

### 前端：今日值班面板改讀 Firestore

- `OpsDutyPanelComponent` 改由新的 `DutyMonthlyService.getDay(todayId)` 讀取 `dutyRosterDays/{今天 YYYY-MM-DD}`（Asia/Taipei 日期），`shifts()` 的計算邏輯不變（來源欄位仍是早／中／On-call 三組人名），Telegram 對照、收合行為、讀屏標籤維持現狀。
- 前端不再直接抓試算表：刪除 `DutyRosterService` 的 gviz JSONP 載入（`loadToday`／`loadSheet`）與對應 spec；試算表解析邏輯改在 Function 端實作（純函式，見下），前後端不共用程式碼。
- 無資料狀態：文件不存在、或 infra 與 other 皆空時，面板進入 `noData` 狀態，顯示「尚未同步」；管理員看到「同步」按鈕（依 `isAdmin$`），呼叫 `syncMonthlyDuty` 同步當月，成功後重新讀取當天文件，失敗顯示錯誤與重試；非管理員只顯示「尚未同步，請聯繫管理員同步」。
- 同步成功但當天仍無資料時顯示「今日無班表資料」。
- 面板頁尾改為「資料來源：Firestore・上次同步時間」（讀 `dutySyncState/{當月}`），並附月視圖 `/Duty` 連結；原始試算表連結改放月視圖頁面。
- 既有 `DutyRosterService` 的 gviz 載入隨面板改讀 Firestore 而刪除（見「今日值班面板改讀 Firestore」）；試算表月解析邏輯改在 Function 端實作，前後端不共用程式碼。

### 暱稱欄位（`users.nickname`）

- `User` interface 加 `nickname?: string`（`src/app/services/user.service.ts`）。
- 基本資料表單（`profileForm`）加暱稱欄位，比照 `telegramUsername` 的選填寫法；`updateUser` 的寫入 payload 加上正規化後的暱稱（去頭尾空白）。
- 驗證（前端，與 Telegram 欄位同層級處理）：
  - 1–20 字，禁含 `/` 與空白字元（前後空白先 trim，欄位內空白不允許）。
  - 唯一性：存檔前對 `UserService.list$` 已載入的同仁清單檢查，以 `trim().toLowerCase()` 比對，排除本人；重複時阻擋並提示重複對象姓名。
  - 唯一性只由存檔流程保證；Firestore 無唯一約束，Rules 不檢查跨文件重複（見 Firestore 邊界）。
- `ADVANCED_KEYS`／`updateUserAdvanced` 不動暱稱（基本資料已涵蓋，管理員代填走同一張基本資料表單的他人編輯模式）。
- Rules 不改：本人本就可改 `role`／`email` 以外欄位，暱稱直接適用；管理員路徑亦同。

### 後端：同步 Cloud Function

- 新增 callable Function `syncMonthlyDuty`（2nd gen，`asia-east1`，沿用 `functions/src/index.ts` 匯出方式），參數 `{ month: "YYYY-MM" }`，Function 內驗證：
  - 呼叫者已登入且 `users/{uid}.role == 'admin'`，否則拒絕。
  - `month` 格式 `YYYY-MM`，且不得為未來超過一個月（避免誤同步空月洗掉資料的爭議；實作時以此為上限）。
- 讀取來源（Function 端，憑證放 Secret Manager，不進 repo 與前端）：
  - 試算表：先用現有 gviz 讀法抓 `{年}/{月}_班表`（已驗證 VM 抓得到）；Function egress 是否同樣抓得到尚未驗證，若遇 429／失敗，改走 Sheets API＋service account（見「風險與備案」）。
  - 日曆：Calendar API `events.list`，`calendarId` 為 DM 日曆，`timeMin`／`timeMax` 為該月 Asia/Taipei 的起訖，`singleEvents: true`（展開重複事件）。授權用 service account，須先把日曆分享給該帳號（待 WILSON 確認）。
- 解析（純函式，可單元測試）：
  - 試算表：沿用現有邏輯擴成整月——標頭列取人名、日期列取早／中／休／假／例會與 C、D 欄 On-call；日期列以外的彙總列（A 欄無日期者）略過。
  - 日曆：事件標題以 `/` 切成暱稱陣列（預期 2 個；非 2 個時整筆記入 `errors[]` 並跳過該事件，不擋整月）；事件不是全天事件（WILSON 已確認，只是登記 on-call），日期以 `start.dateTime` 換算 Asia/Taipei 日期歸屬，若只有 `start.date`（防禦性）則用該日期；跨日事件按台北日期展開到每一天。
  - 國定假日：Function 以 Admin SDK 讀取 `jsmWeeklyReportCalendars/{年}`，`days["YYYY-MM-DD"]` 為 `false`（放假）時該日 `isNationalHoliday: true`，為 `true`（上班日）時為 `false`；文件缺失或該日無值時為 `null`，同步仍成功，並在同步狀態註記 `holidayCalendarAvailable: false`。前端不直接讀該集合（其 Rules 為讀寫皆 `false`）。
  - 暱稱對應：Function 讀取 `users` 全量一次，建立 `nickname.trim().toLowerCase() -> { uid, name, jobTitle }` 對照表；對不到的保留暱稱原文，寫入同步結果的未對應清單。
- 寫入（單月原子性）：
  - 先兩個來源都抓成功、解析成功，才寫入；任一來源失敗即整月不寫，`dutySyncState` 寫入失敗紀錄，舊資料保留。
  - 以 `dutyRosterDays/{YYYY-MM-DD}` 為 doc id 做 batch upsert（31 天一個 batch 寫得完，500 筆上限內）；來源已無的日期／事件，對應文件刪除（只刪該月範圍）。
  - 同步結果寫 `dutySyncState/{YYYY-MM}`：`lastSyncedAt`（serverTimestamp）、`syncedBy`（uid）、新增／更新／刪除筆數、未對應暱稱清單、`errors[]`。
  - 重跑冪等：同一來源內容重跑不產生重複文件；`resolved` 快照寫入當次解析結果。

## Firestore 資料模型

```
dutyRosterDays/{YYYY-MM-DD}
  date: Timestamp              // 當天 00:00 Asia/Taipei
  month: string                // "2026-12"
  isNationalHoliday: boolean | null  // 依 jsmWeeklyReportCalendars；缺失為 null
  infraEarly: string[]         // EIP 姓名
  infraMiddle: string[]
  infraOnCall: string[]        // EIP 姓名（試算表 C、D 欄）
  infraDayDetail?: { name: string; code: string }[]  // 含休／假／例會的完整當日名單（當日詳情用）
  other: {
    source: string             // 日曆來源名稱，如 "DM"，僅供溯源，不作篩選
    title: string              // 事件標題原文，如 "Kevin/33"
    members: string[]          // 切出的暱稱，如 ["Kevin", "33"]
    resolved: { nickname: string; uid?: string; name?: string; jobTitle?: string }[]
      // 每位人員的職能即 jobTitle；篩選與分組皆以此為準，未對應者 jobTitle 為空
    sourceEventId: string
  }[]

dutySyncState/{YYYY-MM}
  lastSyncedAt: Timestamp
  syncedBy: string             // uid
  added: number
  updated: number
  removed: number
  unmappedNicknames: string[]
  errors: string[]
  holidayCalendarAvailable: boolean  // 該年 jsmWeeklyReportCalendars 是否讀得到
  sourceSheet: string           // 試算表連結
  sourceCalendarId: string
```

- 查詢路徑：頁面以 `where('month', '==', 'YYYY-MM')` 查 `dutyRosterDays`，單欄位查詢不需複合索引；同步 Function 以 doc id 直接寫入。
- 讀寫成本：每月最多 31 筆日文件＋1 筆狀態；同步一次讀 `users` 全量（人數級別，現為數十人）＋寫 32 筆以內；頁面每月讀 32 筆以內。手動同步頻率低，無熱點問題。
- 不新增 `dutyNicknameAliases` 集合（暱稱已放 `users.nickname`，見 spec.md）。

## Firestore 邊界

- 新增規則（`firestore.rules`）：
  - `match /dutyRosterDays/{dayId}`：`allow read: if isSignedIn(); allow write: if false;`
  - `match /dutySyncState/{monthId}`：同上。
  - 寫入只由 Cloud Function 以 Admin SDK 執行，前端、Rules 皆不可寫。
- `users` 規則不改（暱稱沿用既有本人可改非敏感欄位的授權）。
- Rules 測試：沿用既有 emulator 測試寫法新增 duty 集合矩陣（未登入讀取拒絕、已登入讀取允許、任何前端寫入拒絕、管理員前端寫入亦拒絕）。

## 風險與備案

| 風險 | 備案 |
| --- | --- |
| Function egress 抓 gviz 也遇 429（VM 已遇過 Calendar ICS 429） | 改走 Sheets API＋service account 讀試算表；Function 先以 gviz 實作、部署後以 2026/12 實測，失敗再切換 |
| 日曆未分享給 service account | 同步回傳明確錯誤「日曆未授權」，不寫入；待 WILSON 分享後重跑；不改公開。日曆由專案作者創建，分享由作者端操作即可 |
| `jsmWeeklyReportCalendars` 該年文件尚未匯入 | 國定假日標示為未知（`isNationalHoliday: null`），同步仍成功；不因此失敗 |
| 上線後首次同步前，今日值班面板無資料 | 部署檢查清單加一項：管理員先同步當月一次；未同步前所有人看到面板「尚未同步」狀態是預期行為 |
| 事件非全天（有 `dateTime`） | 以 Asia/Taipei 日期歸屬；跨日事件按天展開；解析函式單元測試覆蓋全天／定時／跨日三種 |
| 標題不是兩人（缺 `/`、三人） | 該事件記入 `errors[]` 並跳過，不擋整月同步 |
| 暱稱重複（兩人同暱稱） | 存檔流程已擋；若歷史資料已有重複，同步時取 `users` 第一筆並記入 `errors[]`，由管理員人工處理 |
| 暱稱改名後舊月顯示舊名 | 設計如此（快照）；要更新需再同步該月 |

## 驗證

- 前端單元測試：試算表月解析（含彙總列略過、休／假／例會代碼）、日曆標題解析（兩人／非兩人／空白）、暱稱正規化與對應（大小寫、`winson`／`Winson`）、暱稱表單驗證（禁 `/`、重複檢查）、月份切換與職能篩選（依 `jobTitle` 過濾、DM 不作篩選選項、未對應暱稱群組）、今日值班面板改讀 Firestore（有資料／無資料／管理員同步按鈕／非管理員提示）。
- Function 單元測試：`syncMonthlyDuty` 解析與 batch 組裝、來源失敗不寫入、重跑冪等、未對應暱稱清單、定時事件以 Asia/Taipei 日期歸屬（例如 UTC 日期與台北日期不同日的事件）、國定假日寫入（放假／上班日／文件缺失）。
- 整合測試：Angular＋Firestore Emulator——頁面讀取已同步月資料、未同步月空狀態、非管理員看不到同步按鈕；Rules 矩陣見上。
- 驗證指令（沿用專案慣例）：`tsc` 雙 config、單元測試全量、Rules 測試、production build；Function 另跑 `npm run functions:test` 與 `functions:build`。
- 上線前人工驗證：以 2026/12 實跑一次同步，比對試算表 31 天與日曆 93 事件筆數、19 個暱稱的對應結果；截圖證據不進版本庫（沿用 v10 驗證做法）。

## 部署與人工處理

- 順序：Firestore Rules → Cloud Function（含 Secret Manager 憑證與日曆分享）→ 前端。Rules 與 Function 未部署前，前端頁面只會顯示「尚未同步」。
- 上線當天管理員先同步當月一次（可直接用今日值班面板的「同步」按鈕），否則面板與月視圖皆為「尚未同步」；這是預期行為，不是故障。
- 憑證：Calendar service account 與（備案用）Sheets service account 的金鑰放 Secret Manager，不進 repo、前端 environment 或 Firestore；日曆分享由 WILSON 在 Google 日曆端操作。
- 上線前人工處理：補齊 12 月 19 個暱稱的對應（本人自填或管理員代填）；同步後核對未對應清單為空。
- 不自動回填歷史：舊月資料只在管理員同步該月後才出現；不同步的月份維持「尚未同步」。

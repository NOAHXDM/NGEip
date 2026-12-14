---
title: "每月值班／On-call 實作計畫"
type: plan
id: "015"
status: active
updated: 2026-12-14
---

# 每月值班／On-call 實作計畫

## 資料來源與存取

- 試算表 ID：`<SHEET_ID>`（與現有 `DutyRosterService` 同一來源）；工作表 `{年}/{月}_班表`。結構：標頭列 C、D 欄為 `oncall`，G 欄起為人名；日期列 A 欄為日期，C、D 欄為當天 On-call，G 欄起為班別代碼。同步 Function 以 Sheets API 讀取（選定理由見「來源驗證結果」）；現行前端的 gviz JSONP 讀法隨本功能移除。
- DM 日曆 ID：`<DM_CALENDAR_ID>`。Embed 導向登入、公開 ICS 在 VM 為 429／瀏覽器為 404，無法免登入讀取；因此必須由 Cloud Function 以 Calendar API 讀取，日曆分享給 runtime service account（見「憑證」）。
- 同步 Function 透過 `defineString("SHEET_ID")` 與 `defineString("DM_CALENDAR_ID")` 讀取部署環境提供的值。範例設定僅留占位符。
- Google Calendar 與 Sheets 僅提供唯讀來源；授權、同步與儲存由 Firebase 負責。Function 沿用 011 `google-doc-reader.ts` 的 ADC 與既有 `google-auth-library`，以其 client 呼叫 Sheets 與 Calendar REST API。無須新增 googleapis 或其他後端套件。
- 事件以 `start.dateTime` 換算 Asia/Taipei 日期歸屬，不假設 `start.date` 全天。

視覺實作沿用 DESIGN.md 與 `.impeccable/design.json` 的 Material 3 色彩、間距與元件尺寸，桌機與手機以同目錄設計稿驗收。

## 實作對應

### 前端：月視圖頁面（`/Duty`）

- 新增 `src/app/duty/` 模組，沿用既有 lazy-load 路由寫法掛在 `app.routes.ts` 的 Layout children 內（`authGuard` 已在父層），不另開 layout。
- 元件分工：
  - `duty-monthly.component`：月份切換（Asia/Taipei 當月為預設）、職能篩選（沿用 attendance-list 的 tonal 膠囊觸發器＋`mat-menu`，選單項目為 `mat-checkbox`，點擊時 `stopPropagation` 讓選單保持開啟；不用原生 `<select multiple>`，手機操作差）、同步狀態列、同步按鈕（僅管理員可見，依 `UserService.isAdmin$`）。
  - 分組規則（純函式 `groupByJobTitle(day)`）：Infrastructure 人員的職能取自 `infraPeople[].jobTitle`（同步時的快照，不在前端假設「試算表的人都是 Infrastructure」）；DM 人員取自 `resolved[].jobTitle`；有 `uid` 無 `jobTitle` → 「未設定職能」；無 `uid` → 「未對應」。不標示資料來源名稱。
  - 篩選狀態為 `selectedJobTitles: ReadonlySet<string>`（signal），空集合＝全部職能。純函式 `toggleFilter(current, key)` 處理互斥：`key === 'all'` 回傳空集合；否則切換該 key，結果為空時即回到全部。觸發器文字由 `filterTriggerLabel(set)` 產生（0 項「職能 · 全部」、1 項職能名稱、2 項以上「職能 · N 項」）。
  - 篩選規則（純函式 `filterGroups(groups, selected)`，多選取聯集）：選項為當月出現過的 distinct `jobTitle`，加上「未設定職能」（當月有才出現）與「未對應」（即「未對應」群組，選項文字與群組標籤相同）；DM 不是選項。月曆格、桌機詳情、手機清單與詳情共用這兩個函式。
  - 人員顯示（純函式 `personLabel(person)`，回傳 `{ primary, badge? }`，月曆格、詳情、手機清單與首頁面板共用）：有 `uid` 且有 `nickname` → `primary` 為暱稱、`badge` 為 `name`；有 `uid` 無暱稱 → 只有 `name`；試算表對不到 → 只有試算表姓名；DM 未對應 → 原暱稱、無 badge。DM 已對應者以 `userNickname`（同仁目前暱稱的快照）為準，避免同一人在不同天因日曆大小寫不同而顯示不一（`nova`／`Nova`）。badge 為 10–11px、`--app-secondary` 文字、淡底圓角，不另佔一行；頭像字取 `primary` 第一個字；chip `aria-label` 為「以 Telegram 聯繫 {primary}（{badge}）」。
  - 月曆格子元件（桌面）／逐日清單（手機，`<768px` 改清單呈現，沿用 DESIGN.md 的手機資料卡做法）。
  - 當日詳情：Infrastructure 早／中／On-call＋休／假（例會不對應同仁），DM 顯示 3 組原標題名單，對應後依每人的 `jobTitle` 分組，未對應者列在未對應群組。詳情先按成員篩選、以命中人次計數，再依 sourceEventId 列出命中事件的原標題各一次；有 htmlLink 時標題可開啟事件。手機詳情與桌機同內容。
  - 狀態機：`loading`／`notSynced`／`syncing`／`syncFailed`（保留舊資料）／`partial`（`warnings[]` 或 `holidayCalendarAvailable: false`）／`readError`；各狀態的文案、版式與無障礙要求見 spec「月視圖頁面」與 `design.html`。
- Callable 接線（目前前端沒有任何 Functions 呼叫）：`app.config.ts` 加 `provideFunctions(() => getFunctions(getApp(), 'asia-east1'))`，本地環境比照 Firestore emulator 設定 `connectFunctionsEmulator`；`DutyMonthlyService.sync(month)` 以 `httpsCallable(..., { timeout: 165_000 })` 呼叫 `syncMonthlyDuty`，錯誤碼（`permission-denied`、`failed-precondition` 同步進行中、`unavailable` 來源失敗）映射成中文訊息，比照 #55 的 `hasOwn` 查表寫法；未列出的錯誤碼顯示泛用訊息並帶錯誤碼。Function 以 `HttpsError(code, message, { reason })` 回傳。前端收到的 `FunctionsError.code` 帶 `functions/` 前綴（如 `functions/permission-denied`），`reason` 從 `error.details.reason` 取；對照前先去掉前綴，依 `reason` 優先、`code` 其次（下表 code 為去前綴後的值；單元測試以帶前綴的錯誤物件驗證）：

  | Function `code` / `details.reason` | 前端訊息 |
  | --- | --- |
  | `unauthenticated` | 登入已過期，請重新登入 |
  | `permission-denied` | 只有管理員可以同步 |
  | `invalid-argument` / `INVALID_MONTH` | 只能同步 2020 年 1 月至下個月 |
  | `aborted` / `SYNC_SUPERSEDED` | 另一個同步程序已接手，請稍後重新整理查看結果。 |
  | `failed-precondition` / `SYNC_IN_PROGRESS` | 同步進行中，請稍後再試 |
  | `failed-precondition` / `CALENDAR_NOT_SHARED` | 無法讀取 on-call 日曆（日曆未授權） |
  | `unavailable` / `SHEET_UNAVAILABLE` | 無法讀取班表試算表，請稍後再試 |
  | `unavailable` / `CALENDAR_UNAVAILABLE` | 無法讀取 on-call 日曆，請稍後再試 |
  | `failed-precondition` / `SOURCE_EMPTY` | 來源沒有該月資料，未更新既有資料 |
  | `deadline-exceeded` | 等待同步結果逾時，請稍後重新整理確認結果 |
  | `internal`（其他） | 同步失敗（錯誤碼：…） |
- 資料讀取：新 `DutyMonthlyService` 以一次性 `getDocs` 查詢 `dutyRosterDays`（`where('month', '==', 'YYYY-MM')`），並行 `getDoc` 讀 `dutySyncState/{YYYY-MM}`；不使用 `onSnapshot`。切月時以月份為 key 在服務內快取本次瀏覽已讀過的月份，同步成功後清除該月快取重讀。頁面不直接讀試算表或日曆。
- 桌機與手機共用 `OpsDutyPanelComponent` 頁尾的月班表入口，規格見 [今日值班面板改讀同步資料](spec.md#今日值班面板改讀同步資料)。
- 月曆格子的放假日樣式只依 `dutyRosterDays.isDayOff`（`true` 套放假日樣式，`false`／`null` 不套；樣式見 spec 與 `design.html`），新增 `--app-dayoff-bg: #ffedea` 全域 token，並同步更新 `DESIGN.md` 與 `.impeccable/design.json`；`DESIGN.md` 的 token 說明寫明「是否放假只看同步後的 `isDayOff`，不要直接讀 `jsmWeeklyReportCalendars`（其 `days` 為 `true`＝上班日，語意相反）」。前端不直接讀 `jsmWeeklyReportCalendars`。前後月的填充格無資料時不套樣式。

### 前端：今日值班面板改讀 Firestore

- `OpsDutyPanelComponent` 改由新的 `DutyMonthlyService.getDay(todayId)` 以一次性 `getDoc`（不 `onSnapshot`）讀取 `dutyRosterDays/{今天 YYYY-MM-DD}`（Asia/Taipei 日期），`shifts()` 的計算邏輯不變（來源欄位仍是早／中／On-call 三組人名）；chip 顯示文字改經 `infraPeople` 以姓名查出 `nickname` 後套 `personLabel`（暱稱＋姓名 badge），Telegram 用快照 UID 對現行同仁帳號，無唯一 UID 或有效帳號就顯示純文字 chip；收合行為維持現狀，讀屏標籤改念「暱稱（姓名）」。
- 前端不再直接抓試算表：刪除 `DutyRosterService` 的 gviz JSONP 載入（`loadToday`／`loadSheet`）與對應 spec；試算表解析邏輯改在 Function 端實作（純函式，見下），前後端不共用程式碼。
- 並行讀取日文件與月份狀態。讀取錯誤顯示讀取失敗。無 `lastSyncedAt` 時，依最近嘗試失敗與否顯示 `syncFailed` 或 `notSynced`。有成功紀錄時，只看早／中／On-call 三列是否有人；皆空或缺日文件時顯示「今日無班表資料」，即使 other 有人亦同。最近嘗試失敗時保留上述內容並加失敗提示。
- 未同步或失敗時，管理員可同步／重試，其他人看提示。成功後清除該月快取並重讀日文件與月狀態；頁尾顯示上次成功時間與 /Duty 連結。

### 暱稱欄位（`users.nickname`）

- `User` interface 加 `nickname?: string`（`src/app/services/user.service.ts`）。
- 基本資料表單新增選填暱稱。涉及暱稱的基本資料儲存走 callable，同一交易更新暱稱與本次基本資料，驗證失敗時整筆保留。沿用本人／管理員權限與基本資料欄位白名單；在職狀態由既有進階表單的管理員權限控制。
- 驗證（前端，與 Telegram 欄位同層級處理；伺服器同步驗證格式，見 Firestore 邊界）：
  - 前端與 callable 都先 trim；非空值以 `/^[\p{L}\p{N}]{1,20}$/u` 驗證，以 Unicode code point 計數。
  - 在職者存檔前從 `UserService.list$` 篩出無 `exitDate` 且 UID 與編輯對象不同的人，用下述正規化鍵比對。管理員代填也排除被編輯者。伺服器以相同規則作最終判定。
- 前端、callable 與 resolve.ts 使用同一組測試向量。先驗證 trim 後顯示值符合上述字元規則，再以 `value.trim().normalize("NFKC").toLowerCase()` 產生比對鍵，並對結果再次執行相同的 1–20 字母／數字驗證，通過才用作文件 ID。顯示保留原大小寫與字形。Ａ／A 同鍵、３３／33 同鍵；İ 轉小寫後帶組合點、正規化後超長或含斜線的結果皆拒絕。日曆成員無有效鍵時保留原暱稱並列為未對應。
- 以 `dutyNicknameClaims/{normalizedNickname}` 私有文件記錄在職持有人 UID。Admin SDK 交易先讀人員、舊與新保留文件，確認新鍵無其他持有人後，一次更新人員與兩鍵。大小寫調整保留同一鍵；清空用 `deleteField()`，只釋放本人持有的鍵；競爭失敗回重複提示。保留文件僅用於寫入唯一性，同步仍從 users 解析。
- 有暱稱者離職／刪除時在同一交易釋放鍵，復職時重新取得，衝突時整筆拒絕，允許管理員改名或清空後復職。進階資料與刪除流程涉及這些變更時走管理員 callable，沿用原欄位權限。 管理員仍從原畫面操作；未來若新增匯入或批次編輯，亦須呼叫相同的後端交易，將離職日與暱稱歸屬一次提交。開放暱稱寫入前檢查既有資料，若已有在職暱稱先處理衝突並建立保留文件。

### 後端：同步 Cloud Function

- 新增 `functions/src/duty-roster/`，比照 `jsm-weekly-report` 拆成：`sheet.ts`（試算表解析純函式）、`calendar.ts`（日曆標題與日期歸屬純函式）、`resolve.ts`（暱稱／姓名對應純函式）、`store.ts`（Firestore 鎖與寫入）、`service.ts`（`runMonthlySync(month, actor)` 核心流程）、`http.ts`（兩個 trigger adapter）。
- Trigger adapter（皆 2nd gen、`asia-east1`，沿用 `functions/src/index.ts` 匯出）：
  - callable `syncMonthlyDuty`，參數 `{ month: "YYYY-MM" }`，Function 內驗證：呼叫者已登入且 `users/{uid}.role == 'admin'`（否則 `permission-denied`），與前端 `isAdmin$` 及 Rules `isAdmin()` 同一授權來源；本期定案沿用受 Rules 保護的 users.role，不切換 Auth custom claims；`month` 格式 `YYYY-MM`，範圍為 2020-01 至台北時間「下個月」（否則 `invalid-argument`）。
  - callable 設 `timeoutSeconds: 150`（單月工作預算 120 秒，另留 30 秒給啟動與回應；前端等候 165 秒）；回傳只含 `added`／`updated`／`unmappedNicknames`／`warnings`，不回傳 `users` 任何欄位。重複觸發由月級鎖擋下，手動同步頻率低，不另設冷卻時間。
  - App Check：專案目前沒有導入 App Check（前端與既有 Functions 皆未使用），本功能不單獨啟用 `enforceAppCheck`，避免為一支 callable 引入整套 App Check 設定與 debug token 流程；呼叫者已限管理員，濫用面為「管理員帳號被盜」，App Check 也無法防護。全站導入 App Check 另案評估。
  - 授權依賴：callable 授權讀 `users/{uid}.role`，其可信度依賴既有 Rules「本人更新自己的 `users` 文件時不可修改 `role`」（`firestore.rules` users update 規則的 `affectedKeys().hasAny(['role', 'email'])` 條件）；本功能 Rules 測試納入此回歸案例。
  - 排程 `syncMonthlyDutyDaily`：`onSchedule({ schedule: "5 0 * * *", timeZone: "Asia/Taipei", timeoutSeconds: 300, retryCount: 2, minBackoffSeconds: 420 })`（重試退避 7 分鐘，大於鎖租約 6 分鐘，前一次被中斷留下的鎖在重試前一定已過期），同步台北時間當月；若今天是當月最後一天，再同步下個月。兩個月份各自呼叫一次 `runMonthlySync`、各自取鎖，各有 120 秒預算，兩月共 240 秒，排程 300 秒時限內另留 60 秒調度餘裕；上線後於第一次月底，以排程執行紀錄核對連續兩月的實際耗時；`actor` 記為 `"schedule"`。
    - 當月同步失敗才讓 handler 丟錯觸發重試（同步本身冪等，重試安全）；下月同步失敗只記錄、不丟錯，不影響當月。
    - 下月預同步遇到「來源尚未建立」（找不到 `{年}/{月}_班表` 工作表，或日曆該月 0 個事件）時，視為 `SKIPPED_NOT_READY`：不寫任何 `dutyRosterDays`，下月 `dutySyncState` 只記 `lastAttempt: { ok: true, skipped: "SOURCE_NOT_READY" }`，頁面照常顯示「尚未同步」而不是失敗；隔月 1 日 00:05 會改以當月身分再同步。當月或手動同步遇到同樣情況仍依「空結果保護」視為失敗。
    - 排程取鎖遇到 `SYNC_IN_PROGRESS`（例如管理員正在手動同步）：視為成功、不丟錯、不重試，只寫 log，由正在跑的那次同步負責結果。兩個 trigger 都只呼叫 `runMonthlySync`，不各寫一份邏輯。
- 憑證（比照 011 `google-doc-reader.ts` 的 ADC 做法，不建立也不保存 service account 金鑰）：兩個 Function 以 `serviceAccount` 指定專用 runtime service account `duty-roster-sync@<project>.iam.gserviceaccount.com`，`new GoogleAuth({ scopes: [calendar.readonly, spreadsheets.readonly] })` 取得 token。專案啟用 Calendar API 與 Sheets API。本功能不需要 Secret Manager。
  - 試算表授權：2026-12-13 驗證時試算表為「知道連結的人可檢視」，runtime service account 未經個別分享即可用 Sheets API 讀取。本功能不放寬也不收緊該設定；若日後改為非公開，需由試算表擁有者以檢視者分享給 runtime service account，否則同步回報來源授權錯誤。建議擁有者方便時先個別分享，讓同步不依賴連結分享。
  - runtime service account 最小 IAM：`roles/datastore.user`（Firestore 讀寫）、`roles/logging.logWriter`；Calendar 與試算表分別透過日曆分享及試算表分享（或連結分享）授權，不需 IAM 角色。部署者需對該帳號有 `roles/iam.serviceAccountUser`；排程觸發的 `run.invoker` 由 Firebase 部署自動設定。
- 讀取來源（每個外呼都帶 `AbortSignal.timeout`，避免來源卡住吃滿函式逾時；任一外呼逾時即整月不寫、記 `errorCode` 並釋放鎖）：
  - 逾時預算：Sheets `values.get` 單次 15 秒；Calendar `events.list` 每頁 15 秒、最多 10 頁；每月從進入流程起（含取鎖、users 與假日讀取）共用 90 秒截止時間，每次外呼（含翻頁）取單次上限與剩餘時間的較小值。逾時或第 10 頁仍有下一頁時放棄整月，記錄失敗並釋放自己的鎖。每月保留 30 秒給交易、錯誤紀錄與回應，交易重試納入剩餘預算；程序遭硬逾時時由租約回收。
  - 試算表：以 `spreadsheets.values.get` 讀整張 `'{年}/{月}_班表'`（工作表名稱以單引號包住並跳脫單引號），`valueRenderOption=UNFORMATTED_VALUE`、`dateTimeRenderOption=SERIAL_NUMBER`；A 欄日期為序號，以 1899-12-30 為 0 換算 `YYYY-MM-DD`，非數字或不在該月的列略過。讀值前先以 `spreadsheets.get`（`fields=sheets.properties.title`）確認工作表是否存在：不存在才視為來源未就緒，排程記 `SKIPPED_NOT_READY`；`values.get` 的任何 400 一律視為來源錯誤，不吞成未就緒。
  - 日曆：Calendar API `events.list`，`calendarId` 為 DM 日曆，`timeMin`／`timeMax` 為該月 Asia/Taipei 的起訖，`singleEvents: true`（展開重複事件）。`maxResults: 250` 並依 `nextPageToken` 翻頁（不可只取第一頁）；`orderBy: "startTime"`。授權用上述 runtime service account，須先把日曆分享給該帳號（「查看所有活動詳細資料」權限）。
- 解析（純函式，可單元測試）：
  - 試算表：沿用現有邏輯擴成整月——標頭列取人名、日期列取早／中／休／假／例會與 C、D 欄 On-call；日期列以外的彙總列（A 欄無日期者）略過。
  - 日曆：事件標題以半形 `/` 切成暱稱陣列，各段去頭尾空白後須為 1–2 個非空暱稱（`Kevin`、`Kevin/33`）；超過 2 個或有空白段（`A/B/C`、`Kevin/`、空標題）時記入 `warnings[]` 並跳過該事件，不擋整月。全形 `／` 不視為分隔符，整段當作一個暱稱，交由暱稱對應處理（通常列為未對應）；事件不是全天事件（日曆擁有者已確認，只是登記 on-call），日期一律以 `start.dateTime` 換算 Asia/Taipei 日期歸屬（共用 `jsm-weekly-report/calendar.ts` 的 `localDate` 寫法），若只有 `start.date`（防禦性）則用該日期；跨午夜事件只歸屬開始日，不展開到隔天（展開會讓每天變成 6 組）。只收開始日落在該月的事件；`status: "cancelled"` 的事件略過。
  - 放假日：Function 以 Admin SDK 讀取 `jsmWeeklyReportCalendars/{年}`。該集合 `days` 的語意是「是否為上班日」（`parseGovernmentCalendar` 以 `是否放假 === "0"` 寫入 `true`），政府資料把週六日也標為放假，所以 `false` 同時涵蓋週末與國定假日，`true` 含週六補班。`isDayOff = days[date] === false`；文件缺失或該日無值時為 `null`，同步仍成功，並在同步狀態註記 `holidayCalendarAvailable: false`。前端不直接讀該集合（其 Rules 為讀寫皆 `false`）。
  - 對應（`resolve.ts`）：Function 以 `select("name", "nickname", "jobTitle", "exitDate")` 讀取 `users` 一次（人數為數十人，一次讀完不分頁、不設門檻；超過千人時再改分頁），只取在職者（無 `exitDate`，明確過濾）。
    - 暱稱：只收 `typeof nickname === "string"` 且 trim 後非空者，建立 `normalizedNickname -> { uid, name, jobTitle, nickname: nickname.trim() }`；同一 key 對到 2 人以上時，該 key 從對照表移除（兩人都不對應），並寫入 `warnings[]`（內容含暱稱、衝突雙方的 `uid` 與姓名，供管理員追查與修正）。非字串的 `nickname` 略過並寫入 `warnings[]`，不讓整月失敗。
    - 試算表姓名：以 `name.trim()` 完全比對建立 `infraPeople[]`（對到者存 `{ name, uid, jobTitle, nickname }`，`nickname` 只在同仁有暱稱（字串且 trim 後非空）時寫入）；對不到者只存 `{ name }`；兩位以上在職同仁同名時兩人都不對應（只存 `{ name }`）並寫入 `warnings[]`。
    - 快照以白名單組裝，只含 `uid`、`name`、`jobTitle` 與暱稱（`infraPeople[].nickname`、`resolved[].userNickname`）。
    - 對不到的暱稱保留原文，寫入同步結果的未對應清單。
- 寫入（單月原子性，`store.ts`，比照 `jsm-weekly-report/store.ts` 的交易鎖）：
  - 取鎖：鎖獨立存放於 `dutySyncLocks/{YYYY-MM}`（Rules 讀寫皆 `false`，不對前端暴露 `runId`）。交易內讀該文件，若 `expiresAt > now` 則丟 `failed-precondition`／`SYNC_IN_PROGRESS`；否則寫入 `{ runId, actor, expiresAt: now + 6 分鐘 }`（租約大於兩個 trigger 的最長逾時 300 秒）。
  - 空結果保護：試算表找不到該月工作表或解析出 0 個日期列、或日曆回傳 0 個事件時，視為來源失敗（`SOURCE_EMPTY`），不覆寫既有資料；真的整月無班需由管理員確認後另行處理（本期不做；spec 已註明限制與處置）。
  - 抓取與解析在交易外進行；任一來源失敗即整月不寫，在失敗收尾交易內重讀鎖；鎖缺失或 runId 已換手時僅寫 log。僅在 runId 相符時，同一交易更新 `lastAttempt`（`at`、`actor`、`ok: false`、`errorCode`，只存錯誤代碼，不存例外訊息或堆疊）並釋放鎖，舊資料與上次成功紀錄保留。
  - 手動同步已取鎖後，成功提交或失敗收尾若發現鎖已換手，原 callable 結束並回傳 `HttpsError("aborted", ..., { reason: "SYNC_SUPERSEDED" })`；前端顯示接手提示，保留目前班表。
  - 提交：一個交易內先確認 `lock.runId` 仍是自己（被逾時搶走時：放棄提交，不寫 `dutyRosterDays`、不寫 `lastAttempt`、不動鎖，只寫 Function log，避免覆蓋搶到鎖那一方的結果），讀該月既有日文件，與新內容以正規化 JSON 比對：不存在的寫入計為新增、內容不同的以 `set()`（不 merge）整筆覆寫計為更新、相同的跳過不寫（來源沒有資料的日子也有一份空陣列內容）。同時寫 `dutySyncState` 成功欄位並刪除 `dutySyncLocks/{YYYY-MM}`。每天都以完整內容比對覆寫，所以來源刪掉的事件自然消失，不需要另寫刪除邏輯；內容沒變的日子不寫，日後若有監聽也不會被每日排程全量觸發。31 天的月份一次提交最多變更 33 份文件：31 份日班表、1 份月份同步狀態及 1 份鎖文件（刪除）。
  - 同步結果寫 `dutySyncState/{YYYY-MM}`：`lastSyncedAt`（serverTimestamp）、`syncedBy`（uid 或 `"schedule"`）、`added`／`updated`、`unmappedNicknames`、`warnings[]`（略過的事件、重複暱稱、非字串暱稱）、`holidayCalendarAvailable`，以及 `lastAttempt`。
  - 重跑冪等：同一來源內容重跑結果相同（doc id 固定、整筆覆寫）；排程重試與手動重按皆安全。`resolved`／`infraPeople` 快照寫入當次解析結果。

### 後端交付清單

目前 `functions/src/index.ts` 只匯出 JSM 相關函式。015 後端依下列順序交付，詳細契約沿用本計畫各節。

| 順序 | 交付內容 | 後端驗收 |
| --- | --- | --- |
| 1 | 來源驗證（2026-12-13 完成，見「來源驗證結果」）與試算表授權確認。由 015 後端實作負責人向試算表擁有者確認是否個別分享給 runtime service account，於實作 PR 開工前完成 | 兩個外部來源均可由實際執行帳號讀取，記錄採用方案與筆數；試算表授權依據（個別分享或連結分享）已記入「來源驗證結果」 |
| 2 | 暱稱管理 callable 與資料遷移。本人／管理員編輯基本資料，管理員處理離職、復職與刪除；盤點既有暱稱並建立唯一保留文件 | 驗證身分、角色、目標 UID、欄位白名單與正規化鍵。以交易同步更新 users 與 claims；並行認領只成功一次，復職衝突整筆回復 |
| 3 | 試算表與 Calendar 讀取器、整月解析、人員對應與假日資料 | 來源依驗證結果選用；涵蓋翻頁、逾時、跨午夜、略過事件、同名與離職。同名試算表人員保留姓名並提示，日曆未對應清單只收暱稱 |
| 4 | Firestore 同步儲存與共用服務 | 月鎖、租約換手、一次交易提交日文件與成功狀態、失敗保留舊資料、重跑冪等；快照欄位符合白名單 |
| 5 | 管理員手動同步 callable 與每日排程兩個入口，共用同一服務 | 驗證月份、權限、錯誤碼及回傳欄位。排程涵蓋月底預同步、來源未就緒、撞鎖及重試 |
| 6 | Rules、部署設定與整合驗證 | 班表與同步狀態限登入讀、後端寫；鎖與 claims 禁止用戶端存取；限制 users 直接變更暱稱及所有權。完成 Functions／Firestore Emulator 測試，以及正式專案的整月交易與首次同步核對 |

## Firestore 資料模型

```
dutyRosterDays/{YYYY-MM-DD}
  date: Timestamp              // 當天 00:00 Asia/Taipei
  month: string                // "2026-12"
  isDayOff: boolean | null     // 放假日（含週末，補班除外）；依 jsmWeeklyReportCalendars；缺失為 null
  infraEarly: string[]         // 試算表姓名
  infraMiddle: string[]
  infraOnCall: string[]        // 試算表姓名（C、D 欄）
  infraPeople: { name: string; uid?: string; jobTitle?: string; nickname?: string }[]  // 試算表姓名對 users 的快照，供篩選／分組／暱稱顯示
  infraDayDetail?: { name: string; code: string }[]  // 含休／假的完整當日名單（當日詳情用）
  other: {
    source: string             // 日曆來源名稱，如 "DM"，僅供溯源，不作篩選
    title: string              // 事件標題原文，如 "Kevin/33"
    members: string[]          // 切出的一至兩個暱稱，如 ["Kevin", "33"] 或 ["Kevin"]
    resolved: { nickname: string; uid?: string; name?: string; jobTitle?: string; userNickname?: string }[]  // nickname 為日曆原文；userNickname 為對到同仁的暱稱快照
      // 每位人員的職能即 jobTitle；篩選與分組皆以此為準，未對應者 jobTitle 為空
    htmlLink?: string          // 來源提供的 HTTPS 事件網址；缺少時詳情只顯示原標題
    sourceEventId: string
  }[]

dutySyncState/{YYYY-MM}
  lastSyncedAt: Timestamp      // 上次「成功」同步
  syncedBy: string             // uid 或 "schedule"；spec 要求顯示同步者，故保留 uid（前端以 users 對照姓名），屬刻意設計
  added: number
  updated: number
  unmappedNicknames: string[]
  warnings: string[]           // 部分成功：略過的事件、重複／非字串暱稱
  lastAttempt: { at: Timestamp; actor: string; ok: boolean; errorCode?: string; skipped?: string }
  holidayCalendarAvailable: boolean  // 該年 jsmWeeklyReportCalendars 是否讀得到
  sourceSheet: string           // 試算表連結
  sourceCalendarId: string

dutyNicknameClaims/{normalizedNickname}   // 私有，與 users 變更同交易
  uid: string                    // 唯一在職持有人
  claimedAt: Timestamp           // 新取得時的 serverTimestamp；同一持有人保留原鍵時沿用

dutySyncLocks/{YYYY-MM}          // 前端不可讀寫
  runId: string
  actor: string
  expiresAt: Timestamp
```

- 查詢路徑：頁面以 `where('month', '==', 'YYYY-MM')` 查 `dutyRosterDays`，單欄位查詢不需複合索引；同步 Function 以 doc id 直接寫入。
- 讀寫成本（以 `users` 約 50 人估）：單次同步讀＝`users` 50＋日曆假日 1＋鎖 1（取）＋鎖 1（提交確認）＋狀態 1＋既有日文件 31 ≈ 85；寫＝鎖 1＋變動日文件 0–31＋狀態 1＋刪鎖 1 ≤ 34。每月排程約 31 次＋月底預同步 1 次＋手動約 5 次 ≈ 37 次 → 讀 ≈ 37×85 ≈ 3,100、寫上限 ≈ 37×34 ≈ 1,260（內容沒變的日子不寫，實際遠低於上限），成本可忽略。頁面每月讀 32 筆以內；今日值班面板讀 2 筆（當天＋當月狀態）。
- 不新增 `dutyNicknameAliases` 集合（暱稱已放 `users.nickname`，見 spec.md）。

## Firestore 邊界

- 新增規則（`firestore.rules`）：
  - `match /dutyRosterDays/{dayId}`：`allow read: if isSignedIn(); allow write: if false;`
  - `match /dutySyncState/{monthId}`：同上。
  - 寫入只由 Cloud Function 以 Admin SDK 執行，前端、Rules 皆不可寫。
  - `match /dutyNicknameClaims/{id} { allow read, write: if false; }`
  - `match /dutySyncLocks/{id} { allow read, write: if false; }`
- 保留集合拒絕所有前端讀寫。`users` 的既有授權再加限制：前端 create 不可帶 nickname，update 不可改 nickname；持有暱稱時前端不可改在職狀態或刪除帳號（含管理員）。其餘既有合法操作沿用原規則。格式由 callable 於交易前驗證。
- `dutySyncLocks` 前端不可讀寫。以 @firebase/rules-unit-testing 對 dutyRosterDays 與 dutySyncState 分別驗證：未登入單筆讀與查詢皆拒絕；已登入可讀；一般使用者與管理員的前端 create／update／delete 皆拒絕，含僅更新 isDayOff 或 lastAttempt 的請求；鎖與暱稱保留集合一律拒絕。測試直接寫入或清除 nickname、繞過離復職與刪除流程均拒絕；以持有暱稱的在職與離職同仁為案例，分別斷言以管理員身分登入的前端直接新增 exitDate 或刪除該欄位皆遭拒絕，保留本人不可改 role 的回歸測試。
- callable 與前端共用驗收字串：中文、擴充區漢字、全形數字、假名、20 與 21 個 code point、預組 é 可用、e 加 U+0301 在輸入驗證時拒絕、斜線、空白與 emoji；空輸入代表清空。
- 上線前置條件：帳號權限安全項目已於 v4.8.0（PR #61）完成並部署，本項解除。
- 隱私：`dutyRosterDays` 對所有登入者可讀，快照只含 UID、姓名、職稱與暱稱（對照現行 firestore.rules 的 users 讀取規則，登入者已可讀同仁文件 ID 與 jobTitle；班表快照的讀者限登入者），刻意不寫入 email、電話、生日、Telegram 等其他欄位；解析函式以白名單組裝，Rules 註解列出允許的人員欄位；以含 email、電話等額外欄位的 users 測試資料，對兩種人員快照斷言完整鍵集合。

## 風險與備案

| 風險 | 備案 |
| --- | --- |
| 試算表收回「知道連結的人可檢視」 | Sheets API 回 403，同步回傳「試算表未授權」且不寫入；請擁有者以檢視者分享給 runtime service account 後重跑。gviz 已實測可用（10–12 秒）但不作為自動備援，避免同一份資料有兩條解析路徑 |
| 全站 App Check | 留待全站導入時一併評估及追蹤。 |
| 日曆未分享給 service account | 同步回傳明確錯誤「日曆未授權」，不寫入；待日曆擁有者完成分享後重跑 |
| `jsmWeeklyReportCalendars` 該年文件尚未匯入 | 放假日為未知（`isDayOff: null`，一般字色），同步結果提示，同步仍成功；不因此失敗 |
| 上線後首次同步前，今日值班面板無資料 | 部署檢查清單加一項：管理員先同步當月一次；未同步前所有人看到面板「尚未同步」狀態是預期行為 |
| 事件非全天（有 `dateTime`） | 以開始時間的 Asia/Taipei 日期歸屬；跨午夜事件不展開；解析函式單元測試覆蓋全天／定時／跨午夜三種 |
| 標題只有一人（`Kevin`） | 視為有效事件照常對應；未對應時列入 `unmappedNicknames` |
| 標題不是一至兩人（三人、空白成員、空標題） | 該事件記入 `warnings[]` 並跳過，頁面顯示「部分成功」，不擋整月同步 |
| 首次認領的暱稱屬於另一位值班者 | 本期接受誤配風險。同步依在職者唯一暱稱直接對應；發現誤配時，先釋放錯誤認領、將暱稱填給正確同仁，再同步受影響月份以更新快照。 |
| 暱稱重複（兩人同暱稱） | 存檔流程已擋；若歷史資料已有重複，同步時兩人都不對應並記入 `warnings[]`，由管理員人工處理 |
| 兩個同步同時跑（排程＋手動、或兩位管理員） | 月級交易鎖；第二個回「同步進行中」；鎖 6 分鐘逾時避免卡死（大於排程 300 秒逾時） |
| 排程遇手動同步持鎖，隨後手動同步失敗 | 排程已略過、不會補跑。保留上次成功資料並顯示失敗提示；管理員可立即重試，否則由隔日 00:05 排程再同步（AC-10、AC-14、AC-19）。 |
| 排程失敗 | `retryCount: 2`、退避 7 分鐘；仍失敗則 `lastAttempt.ok: false`，頁面與面板顯示上次成功資料＋失敗提示，管理員可手動同步 |
| 試算表分享被收緊，`SHEET_UNAVAILABLE` 持續出現 | 失敗通知不在本期範圍（見 spec）；面板與 /Duty 對所有人顯示失敗提示，通常當天就會被回報。實作時以 ERROR 記錄月份、來源與錯誤碼；上線檢查追蹤後續 log-based alert（持續失敗的門檻與通知對象），主動通知另案處理 |
| 使用者把 `nickname` 寫成非字串 | callable 驗證型別，Rules 限制直接寫入；同步端仍防禦性略過並記 `warnings[]` |
| 暱稱改名後舊月顯示舊名 | 設計如此（快照）；要更新需再同步該月 |

### 來源驗證結果

依[值班來源驗證操作手冊](../../runbooks/duty-roster-source-verification.md)於 2026-12-13（Asia/Taipei）執行，結論：**試算表採用 Sheets API，DM 日曆採用 Calendar API，兩者皆由 `duty-roster-sync` 執行帳號讀取成功。** gviz 也通過，但 Sheets API 耗時不到 1 秒（gviz 10–12 秒），且為官方支援的 API，因此不採用 gviz。

- 基準 commit：`513ea21`（main）。暫時函式只存在於本機實驗分支，未推送且已於驗證後刪除；函式規格見操作手冊第 2 節。
- 專案與部署版本：`noahxdm-eip`、asia-east1，revision `verifydutyrostersources-00001-tet`；執行帳號 `duty-roster-sync@noahxdm-eip.iam.gserviceaccount.com`。
- 指令：手冊第 3 節的 `curl` 迴圈，同一部署版本執行兩組、每組連續兩次，四次皆回 HTTP 200。第一組讀 gviz＋日曆，第二組讀 Sheets API 並略過日曆。當時暫時函式的請求內容預設為 gviz，與手冊現行規格（預設 Sheets API）相反；依現行規格重跑時，第一組對應 `{"sheetSource":"gviz"}`，第二組對應 `{"skipCalendar":true}`。Sheets API 執行時試算表未個別分享給服務帳號，靠連結分享授權。

表中「第 1 次／第 2 次」指同一組內的兩次呼叫。日曆各列來自第一組；試算表耗時依讀法分列（gviz 為第一組、Sheets API 為第二組）；其餘試算表列在兩組數字相同。

| 項目 | 第 1 次 | 第 2 次 | 基準（2026-12-13 來源狀態） |
| --- | --- | --- | --- |
| 試算表耗時：Sheets API | 714 ms | 575 ms | 單次上限 15 秒 |
| 試算表耗時：gviz（未採用） | 12,435 ms | 10,443 ms | — |
| 日期列／不同日期／缺漏／重複（Sheets API、gviz 相同） | 31／31／0／0 | 31／31／0／0 | 31 天 |
| 班表成員（Sheets API、gviz 相同） | 9 | 9 | 9 |
| On-call 已填格數（Sheets API、gviz 相同） | 62 | 62 | 31 天 × 2 |
| 12/1 抽核（Sheets API、gviz 相同） | On-call 2 格；早 6、中 2、休 1 | 同左 | 與本機 gviz 讀取一致 |
| DM 日曆（Calendar API）耗時 | 1,609 ms | 454 ms | 每頁 15 秒 |
| 頁數／月內事件／有效事件（一至兩人） | 1／93／93 | 1／93／93 | 93 |
| 取消、標題異常、缺開始時間、無效暱稱 | 皆 0 | 皆 0 | 0 |
| 有事件天數與每日組數 | 31 天，每天 3 組 | 31 天，每天 3 組 | 每天 3 組 |
| 不同暱稱 | 19 | 19 | 19 |

- 差異：Sheets API 的 `rowCount` 為 36、gviz 為 35（Sheets API 多計一列非日期列），日期列與各項核對數字一致。
- 未驗證：試算表個別分享給服務帳號後的讀取（目前靠連結分享）。

## 驗證

產品驗收依 [spec.md](spec.md) 的 AC 編號執行；畫面與首頁對照 AC-01～09、13、21～32、46～47；排程、來源解析與同步對照 AC-10～11、14～16、19～20、40～45；人員對應與暱稱對照 AC-12、17～18、29～39、45。以下各層另驗證交易、權限與逾時等技術邊界。

- 跨層驗收：手動同步 75 秒後成功並刷新；多頁累積超過 90 秒停止且保留舊資料。以假時鐘驗證兩條路徑。
- 暱稱交易使用 Functions＋Firestore Emulator，從兩個獨立呼叫者並行送出同一正規化鍵，檢查兩個回應與提交後的 users／claims 一致。另以復職和新認領競爭已釋放的同一鍵，驗證失敗的一方維持原狀。涵蓋：大小寫競爭僅一人成功、離職後重用、復職衝突、清空／刪除後釋放、管理員代填排除目標本人。
- 前端單元測試：
  - 只有 DM 時首頁顯示空狀態，後續失敗時疊加提示；同名兩人有不同 Telegram 帳號時不產生連結。
  - 桌機與手機對 Kevin/33 驗證全部、Backend、未對應三種結果及人數；原標題保留一次，有／無 htmlLink 皆可閱讀。
  - `groupByJobTitle`（Infrastructure／其他職能／未設定職能／未對應、篩選後詳情同步過濾）
  - 放假日紅字（`true`／`false`／`null`）
  - 頁面六種狀態
  - callable 錯誤碼中文映射
  - 暱稱表單驗證（與 callable 同一字元集與長度、全形空白／換行／emoji 拒絕、清空送出空值、重複檢查）
  - 資料讀取為一次性 `getDoc(s)` 且切月快取
  - 月份切換與職能篩選（依 `jobTitle` 過濾、DM 不作篩選選項、「未對應」群組）
  - 複選：`toggleFilter`（勾全部清除其他、勾職能取消全部、取消最後一項回到全部）、`filterGroups` 多選聯集、`filterTriggerLabel` 三種文字、所選職能皆無人時的提示
  - `personLabel`（有暱稱→暱稱＋姓名 badge、沒填暱稱→只有姓名、試算表對不到→試算表姓名、DM 未對應→原暱稱；`nova`／`Nova` 顯示同一個 `userNickname`；`aria-label` 文字）
  - 今日值班面板改讀 Firestore（有資料／無資料／管理員同步按鈕／非管理員提示）
- Function 單元測試（純函式）：
  - sheet.ts 只解析 `values.get` 的 `values` 陣列：測試序號日期換算（含月初、月底與跨年）、缺少 `oncall` 標頭、非數字日期列與彙總列略過、重複日期，工作表清單不含該月時回報未就緒、清單含該月但 `values.get` 回 400 時回報來源錯誤，以及 403／404／429 的錯誤對應，來源錯誤時整月不寫（AC-40）。
  - 試算表整月解析（含彙總列略過、休／假／例會代碼）
  - 日曆標題解析（一人／兩人／三人／空白成員／空標題／全形斜線不切分）；單一暱稱事件在 `buildMonth` 照常對應、未對應時列入 `unmappedNicknames`
  - 暱稱正規化（`nova`／`Nova`）
  - 月份邊界（`timeMin`／`timeMax` 為台北該月 1 日 00:00 至次月 1 日 00:00，換算 UTC 正確，12 月跨年）
  - 快照鍵白名單
  - 內容比對（相同跳過、不同覆寫、新增）
  - 定時事件以 Asia/Taipei 日期歸屬（UTC 日期與台北日期不同日）
  - 跨午夜事件只歸開始日
  - `cancelled` 略過
  - 翻頁合併
  - 放假日寫入（平日國定假日 `true`、週末 `true`、週六補班 `false`、文件缺失 `null`；另加反向測試確認 `days[date] === true` 代表上班日，避免語意寫反）
  - 對應（大小寫、離職者排除、重複暱稱兩人都不對應、試算表同名在職同仁兩人都不對應、非字串暱稱略過、無 jobTitle 保留 uid）
  - 表格測試：僅月底排程預同步下月遇缺工作表或日曆零事件時略過；手動同步下月及當月排程遇同樣輸入皆回 SOURCE_EMPTY。存在工作表但解析出零日期列一律失敗；授權、逾時等來源錯誤一律記失敗。下月失敗不觸發排程重試。
  - 排程月份計算（一般日只同步當月、月底最後一天加下月、跨年 12/31）
- Function 整合測試（Functions＋Firestore Emulator，比照 `tools/jsm-weekly-emulator-tests.cjs`）：
  - callable 未登入 `unauthenticated`
  - 非管理員 `permission-denied`
  - `month` 格式錯或超過下月 `invalid-argument`
  - 來源失敗不寫入且不覆蓋上次成功紀錄
  - 並行兩次同步第二個 `failed-precondition`
  - 用假時鐘與真實 emulator 交易驗證 6 分鐘租約到期前拒絕、到期後可重取。正式部署後讀回 Scheduler job 的 retryConfig，確認 retryCount=2、minBackoffDuration=420s。不在正式專案製造排程失敗；實際發生重試時，以執行紀錄核對首次重試間隔至少 420 秒。
  - 鎖逾時可重取
  - 重跑冪等（文件數與內容不變）
  - 來源刪事件後該天不殘留
  - 排程 handler 以假時鐘驗證觸發月份
  - 排程取鎖遇到 `SYNC_IN_PROGRESS` 時不丟錯、不重試
  - 月底預同步略過後，以假時鐘在 1 日 00:00 與 00:05 排程開始但尚未提交時讀取，皆顯示尚未同步；提交後重讀顯示新月班表，首次失敗則重讀顯示失敗提示。
  - 排程下月來源未建立時記 `SKIPPED_NOT_READY`、不丟錯、當月不受影響
  - 當月失敗才丟錯
  - 舊執行者取鎖後來源失敗，收尾前由新執行者取鎖；驗證舊執行者不覆寫 lastAttempt、不刪新鎖、不改舊資料。
  - 手動同步在提交與失敗收尾兩條換手路徑均回傳 `functions/aborted` 與 `details.reason === "SYNC_SUPERSEDED"`，驗證對應提示；原執行者放棄寫入（不寫日文件、不寫 `lastAttempt`、不動鎖）
  - 排程跨月（月底最後一天）與跨年（12/31 同步 12 月與隔年 1 月）以假時鐘驗證
  - callable 回傳物件只含 `added`／`updated`／`unmappedNicknames`／`warnings` 四個鍵（不含任何 `users` 欄位）
  - `lastAttempt` 只含錯誤代碼
  - 日曆翻頁中途失敗（前幾頁成功）整月不寫入
  - 外呼逾時（Sheets API 或 Calendar 某頁卡住）整月不寫、記 `errorCode`、釋放鎖
  - 重複暱稱的 `warnings[]` 含衝突雙方 `uid` 與姓名
- 上線前必驗的既有流程（Angular＋Firebase Emulator，從畫面操作後重新讀取資料確認）：
  - 同仁從 `/MyProfile` 修改一般基本資料，能正常儲存並在重開頁面後看到變更。
  - 管理員從 `/Users` 替未填暱稱的同仁辦理離職、再復職，兩次儲存皆成功，離職日與畫面狀態一致。
  - 管理員從 `/Users` 替已有暱稱的同仁復職，若暱稱已由另一位在職者使用，畫面提示衝突；重新讀取後確認原離職日與另一位同仁的暱稱歸屬都保留。
- 整合測試：Angular＋Firestore Emulator——頁面讀取已同步月資料、未同步月空狀態、非管理員看不到同步按鈕；Rules 矩陣見上。
- 驗證指令（沿用專案慣例）：`tsc` 雙 config、單元測試全量、Rules 測試、production build；Function 另跑 `npm run functions:test` 與 `functions:build`。
- 整月提交驗收：第二階段部署後、發布 /Duty 前，在正式專案以首次手動同步（31 天全部為新增）執行，記錄交易請求大小與從交易開始到提交完成的耗時（含重試），核對請求大小符合 Firestore 限制、交易在單月剩餘預算內完成，並驗證 31 份日班表、成功狀態及刪鎖一起生效。
- 上線前人工驗證：以 2026/12 實跑一次同步，比對試算表 31 天與日曆 93 事件筆數、19 個暱稱的對應結果；截圖證據不進版本庫（沿用 v10 驗證做法）。

## 部署與人工處理

- 本目錄的 `design.html` 僅供本機審閱，範例姓名均為隨機產生。正式 Hosting 發布目錄為 `dist/angular-eip/browser`；Angular 從 `public/` 複製靜態資產，設計稿留在 `docs/specs/`，不隨 Hosting 部署。本機離線時外部 Material Icons 字型可能無法顯示；正式 /Duty 共用 src/index.html 已載入的字型，不另加外部資源。

- 實作 PR 開工前，依[值班來源驗證操作手冊](../../runbooks/duty-roster-source-verification.md)在正式專案 `noahxdm-eip` 執行來源驗證，將結果記入「來源驗證結果」。

- 阻擋條件：無（上線前置條件已於 v4.8.0 完成）。
- 實作 PR 的前提：來源驗證結果已記錄（2026-12-13 完成，見「來源驗證結果」）。
- 前置：建立 runtime service account `duty-roster-sync`，僅授予最小權限 `roles/datastore.user`、`roles/logging.logWriter`（驗證時只授予後者，正式同步器部署前補上前者）；部署者需對該帳號有 `roles/iam.serviceAccountUser`。Admin SDK 不受 Rules 約束，callable 須在伺服器端驗證登入、管理員角色與月份參數（見「後端：同步 Cloud Function」）。啟用 Calendar API、Sheets API（與 Cloud Scheduler API，`onSchedule` 部署時需要），日曆擁有者把 DM 日曆分享給該帳號。不建立金鑰、不用 Secret Manager。
- 遷移入口：/MyProfile 與 /Users 的同仁編輯共用 UserProfileComponent。基本資料目前經 UserService.updateUser，離職／復職經進階表單的 updateUserAdvanced；將涉及暱稱所有權的變更接上對應 callable。現有前端未找到刪除同仁帳號的入口；資料層的刪除限制與管理員交易路徑納入 emulator 測試。
- 第一階段先上線暱稱。部署暱稱 callable，核對既有暱稱並建立 claims，套用 users／claims Rules，發布已遷移的基本與進階資料畫面，確認離復職、競爭寫入與釋放測試通過後開放填寫。若需回滾，停用新的認領入口，保留 claims、Rules 與 callable，以相容版管理畫面辦理離復職。
- 第二階段的月班表依賴第一階段已驗證的在職暱稱。部署班表集合 Rules、同步 callable 與排程，先手動同步當月，再發布 /Duty 與新版首頁面板。若需回滾此階段，還原班表前端與原首頁面板，必要時停用排程；第一階段的暱稱與管理流程繼續運作。
- 上線前人工處理：補齊 12 月 19 個暱稱的對應（本人自填或管理員代填）；同步後核對未對應清單為空。
- 上線後觀察期：第二階段上線後第一個月底（最後一天 00:05 的預同步與隔日 00:05 的當月同步），由 015 後端實作負責人查看排程執行紀錄與 `dutySyncState`，核對兩月耗時與是否發生重試。預同步失敗或未完成時，管理員於當天以 `/Duty` 手動同步下月；連續失敗則暫停排程並依「風險與備案」排查來源。
- 試算表授權確認（後端交付清單第 1 項）：向擁有者確認是否已將試算表以檢視者個別分享給 runtime service account。已分享時，依值班來源驗證操作手冊重跑一次並更新「來源驗證結果」的未驗證項目；未分享時，在「來源驗證結果」與部署檢查清單記錄同步仍依賴「知道連結的人可檢視」。
- 正式部署紀錄（2026-12-13，`noahxdm-eip`，v4.9.0）：第一階段暱稱 callable、盤點（既有資料無暱稱，claims 為空）與 Rules 已部署；第二階段同步函式與排程已部署。排程首次建立因 `serviceAccount` 簡寫回 HTTP 400，改用完整 email 後重新部署成功（job ENABLED、`5 0 * * *` Asia/Taipei、retryCount 2、minBackoff 420s、attemptDeadline 300s，OIDC 帳號具 `run.invoker`）。手動觸發排程同步 2026-12：15.8 秒完成，新增 31 份日班表、93 筆日曆事件、放假日 9 天、鎖已釋放、未對應 19 筆（待暱稱補齊）。交易請求大小未量測。
- 不自動回填歷史：舊月資料只在管理員同步該月後才出現；不同步的月份維持「尚未同步」。

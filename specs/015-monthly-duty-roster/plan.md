# 每月值班／On-call 實作計畫

## 資料來源與存取

- 試算表 ID：`13Bx1ZfMPMglviQSpoVu9N44tGZuqHwtz3AyAaSpl2gM`（與現有 `DutyRosterService` 同一來源）；工作表 `{年}/{月}_班表`。結構：標頭列 C、D 欄為 `oncall`，G 欄起為人名；日期列 A 欄為日期（gviz `Date(y,m-1,d)`），C、D 欄為當天 On-call，G 欄起為班別代碼。現以 gviz JSONP 免登入讀取（2026-12-10 自 VM 抓取成功）。
- DM 日曆 ID：`41086e631439602d5031f44e76984718fc8afd5ae829202199362ed61dc2b699@group.calendar.google.com`。Embed 導向登入、公開 ICS 在 VM 為 429／瀏覽器為 404，無法免登入讀取；因此必須由 Cloud Function 以 Calendar API 讀取，日曆分享給 runtime service account（見「憑證」）。
- 事件以 `start.dateTime` 換算 Asia/Taipei 日期歸屬，不假設 `start.date` 全天。

## 實作對應

### 前端：月視圖頁面（`/Duty`）

- 新增 `src/app/duty/` 模組，沿用既有 lazy-load 路由寫法掛在 `app.routes.ts` 的 Layout children 內（`authGuard` 已在父層），不另開 layout。
- 元件分工：
  - `duty-monthly.component`：月份切換（Asia/Taipei 當月為預設）、職能篩選（沿用 attendance-list 的 tonal 膠囊觸發器＋`mat-menu`，選單項目為 `mat-checkbox`，點擊時 `stopPropagation` 讓選單保持開啟；不用原生 `<select multiple>`，手機操作差）、同步狀態列、同步按鈕（僅管理員可見，依 `UserService.isAdmin$`）。
  - 分組規則（純函式 `groupByJobTitle(day)`）：Infrastructure 人員的職能取自 `infraPeople[].jobTitle`（同步時的快照，不在前端假設「試算表的人都是 Infrastructure」）；DM 人員取自 `resolved[].jobTitle`；有 `uid` 無 `jobTitle` → 「未設定職能」；無 `uid` → 「未對應」。不標示資料來源名稱。
  - 篩選狀態為 `selectedJobTitles: ReadonlySet<string>`（signal），空集合＝全部職能。純函式 `toggleFilter(current, key)` 處理互斥：`key === 'all'` 回傳空集合；否則切換該 key，結果為空時即回到全部。觸發器文字由 `filterTriggerLabel(set)` 產生（0 項「職能 · 全部」、1 項職能名稱、2 項以上「職能 · N 項」）。
  - 篩選規則（純函式 `filterGroups(groups, selected)`，多選取聯集）：選項為當月出現過的 distinct `jobTitle`，加上「未設定職能」（當月有才出現）與「未對應」（即「未對應」群組，選項文字與群組標籤相同）；DM 不是選項。月曆格、桌機詳情、手機清單與詳情共用這兩個函式。
  - 人員顯示（純函式 `personLabel(person)`，回傳 `{ primary, badge? }`，月曆格、詳情、手機清單與首頁面板共用）：有 `uid` 且有 `nickname` → `primary` 為暱稱、`badge` 為 `name`；有 `uid` 無暱稱 → 只有 `name`；試算表對不到 → 只有試算表姓名；DM 未對應 → 原暱稱、無 badge。DM 已對應者以 `userNickname`（同仁目前暱稱的快照）為準，避免同一人在不同天因日曆大小寫不同而顯示不一（`winson`／`Winson`）。badge 為 10–11px、`--app-secondary` 文字、淡底圓角，不另佔一行；頭像字取 `primary` 第一個字；chip `aria-label` 為「以 Telegram 聯繫 {primary}（{badge}）」。
  - 月曆格子元件（桌面）／逐日清單（手機，`<768px` 改清單呈現，沿用 DESIGN.md 的手機資料卡做法）。
  - 當日詳情：Infrastructure 早／中／On-call＋休／假／例會，DM 顯示 3 組原標題名單，對應後依每人的 `jobTitle` 分組，未對應者列在未對應群組。詳情跟著職能篩選；手機詳情與桌機同內容。
  - 狀態機：`loading`／`notSynced`／`syncing`／`syncFailed`（保留舊資料）／`partial`（`warnings[]` 或 `holidayCalendarAvailable: false`）／`readError`；各狀態的文案、版式與無障礙要求見 spec「月視圖頁面」與 `design.html`。
- Callable 接線（目前前端沒有任何 Functions 呼叫）：`app.config.ts` 加 `provideFunctions(() => getFunctions(getApp(), 'asia-east1'))`，本地環境比照 Firestore emulator 設定 `connectFunctionsEmulator`；`DutyMonthlyService.sync(month)` 以 `httpsCallable` 呼叫 `syncMonthlyDuty`，錯誤碼（`permission-denied`、`failed-precondition` 同步進行中、`unavailable` 來源失敗）映射成中文訊息，比照 #55 的 `hasOwn` 查表寫法；未列出的錯誤碼顯示泛用訊息並帶錯誤碼。Function 以 `HttpsError(code, message, { reason })` 回傳。前端收到的 `FunctionsError.code` 帶 `functions/` 前綴（如 `functions/permission-denied`），`reason` 從 `error.details.reason` 取；對照前先去掉前綴，依 `reason` 優先、`code` 其次（下表 code 為去前綴後的值；單元測試以帶前綴的錯誤物件驗證）：

  | Function `code` / `details.reason` | 前端訊息 |
  | --- | --- |
  | `unauthenticated` | 登入已過期，請重新登入 |
  | `permission-denied` | 只有管理員可以同步 |
  | `invalid-argument` / `INVALID_MONTH` | 只能同步 2020 年 1 月至下個月 |
  | `failed-precondition` / `SYNC_IN_PROGRESS` | 同步進行中，請稍後再試 |
  | `failed-precondition` / `CALENDAR_NOT_SHARED` | 無法讀取 on-call 日曆（日曆未授權） |
  | `unavailable` / `SHEET_UNAVAILABLE` | 無法讀取班表試算表，請稍後再試 |
  | `unavailable` / `CALENDAR_UNAVAILABLE` | 無法讀取 on-call 日曆，請稍後再試 |
  | `failed-precondition` / `SOURCE_EMPTY` | 來源沒有該月資料，未更新既有資料 |
  | `deadline-exceeded` | 同步逾時，請稍後再試 |
  | `internal`（其他） | 同步失敗（錯誤碼：…） |
- 資料讀取：新 `DutyMonthlyService` 以一次性 `getDocs` 查詢 `dutyRosterDays`（`where('month', '==', 'YYYY-MM')`），並行 `getDoc` 讀 `dutySyncState/{YYYY-MM}`；不使用 `onSnapshot`。切月時以月份為 key 在服務內快取本次瀏覽已讀過的月份，同步成功後清除該月快取重讀。頁面不直接讀試算表或日曆。
- 入口：首頁 `OpsDutyPanelComponent` 的「開啟班表」旁加「查看月班表」連結（或手機 `MoreSheetComponent` 內加一項，二選一，實作時依版面決定）；桌面導覽不新增主連結。
- 月曆格子的放假日樣式只依 `dutyRosterDays.isDayOff`（`true` 套放假日樣式，`false`／`null` 不套；樣式見 spec 與 `design.html`），新增 `--app-dayoff-bg: #ffedea` 全域 token，並同步更新 `DESIGN.md` 與 `.impeccable/design.json`；`DESIGN.md` 的 token 說明寫明「是否放假只看同步後的 `isDayOff`，不要直接讀 `jsmWeeklyReportCalendars`（其 `days` 為 `true`＝上班日，語意相反）」。前端不直接讀 `jsmWeeklyReportCalendars`。前後月的填充格無資料時不套樣式。

### 前端：今日值班面板改讀 Firestore

- `OpsDutyPanelComponent` 改由新的 `DutyMonthlyService.getDay(todayId)` 以一次性 `getDoc`（不 `onSnapshot`）讀取 `dutyRosterDays/{今天 YYYY-MM-DD}`（Asia/Taipei 日期），`shifts()` 的計算邏輯不變（來源欄位仍是早／中／On-call 三組人名）；chip 顯示文字改經 `infraPeople` 以姓名查出 `nickname` 後套 `personLabel`（暱稱＋姓名 badge），Telegram 對照與收合行為維持現狀，讀屏標籤改念「暱稱（姓名）」。
- 前端不再直接抓試算表：刪除 `DutyRosterService` 的 gviz JSONP 載入（`loadToday`／`loadSheet`）與對應 spec；試算表解析邏輯改在 Function 端實作（純函式，見下），前後端不共用程式碼。
- 無資料狀態：當天文件不存在時面板進入 `notSynced` 狀態，顯示「尚未同步」（每日排程正常時不會發生）；當天文件存在但 infra 與 other 皆空時進入 `empty`，顯示「今日無班表資料」。`notSynced` 時管理員看到「同步」按鈕（依 `isAdmin$`），呼叫 `syncMonthlyDuty` 同步當月，成功後重新讀取當天文件，失敗顯示錯誤與重試；非管理員只顯示「尚未同步，請聯繫管理員同步」。
- 同步成功但當天仍無資料時顯示「今日無班表資料」（同步會寫入當月每一天的文件，所以同步後不存在「文件缺失」）。
- 面板頁尾改為「Firestore・上次同步時間」（讀 `dutySyncState/{當月}`，與當天日文件並行讀取，不串接）。同一份狀態的 `lastAttempt.ok === false` 時：當天文件存在 → 照常顯示並附「同步失敗」提示；當天文件不存在 → 顯示 `syncFailed` 而非 `notSynced`，並附月視圖 `/Duty` 連結；原始試算表連結改放月視圖頁面。

### 暱稱欄位（`users.nickname`）

- `User` interface 加 `nickname?: string`（`src/app/services/user.service.ts`）。
- 基本資料表單（`profileForm`）加暱稱欄位，比照 `telegramUsername` 的選填寫法；`updateUser` 的寫入 payload 加上正規化後的暱稱（去頭尾空白）；trim 後為空字串時寫 `deleteField()`（未填＝欄位不存在），不寫空字串。
- 驗證（前端，與 Telegram 欄位同層級處理；Rules 另驗型別與長度，見 Firestore 邊界）：
  - 前端、Rules、Function 共用同一規則：trim 後符合 `^[\p{L}\p{N}]{1,20}$`（Unicode 字母與數字；排除空白含全形空白與換行、`/` 等符號、emoji）。長度只由正規式的 `{1,20}` 決定（以 code point 計），三端都不另用 `length`／`size()`：前端用 `/^[\p{L}\p{N}]{1,20}$/u`，Rules 用 `matches()`（RE2），Function 同前端。RE2 與 JS 的 Unicode 版本可能不同，Rules emulator 測試實測 CJK、擴充區漢字（代理對）、全形空白、emoji 的判定與計數，前端與 Function 測試用同一組案例。
  - 唯一性：存檔前對 `UserService.list$` 已載入的同仁清單檢查，以 `trim().toLowerCase()` 比對，排除本人；重複時阻擋並提示重複對象姓名。
  - 唯一性只由存檔流程保證；Firestore 無唯一約束，Rules 不檢查跨文件重複（見 Firestore 邊界）。
- `ADVANCED_KEYS`／`updateUserAdvanced` 不動暱稱（基本資料已涵蓋，管理員代填走同一張基本資料表單的他人編輯模式）。
- 授權不改：本人本就可改 `role`／`email` 以外欄位，暱稱直接適用；管理員路徑亦同。但 Rules 要加 `nickname` 的型別驗證（見 Firestore 邊界），避免寫入非字串讓同步整月失敗。

### 後端：同步 Cloud Function

- 新增 `functions/src/duty-roster/`，比照 `jsm-weekly-report` 拆成：`sheet.ts`（試算表解析純函式）、`calendar.ts`（日曆標題與日期歸屬純函式）、`resolve.ts`（暱稱／姓名對應純函式）、`store.ts`（Firestore 鎖與寫入）、`service.ts`（`runMonthlySync(month, actor)` 核心流程）、`http.ts`（兩個 trigger adapter）。
- Trigger adapter（皆 2nd gen、`asia-east1`，沿用 `functions/src/index.ts` 匯出）：
  - callable `syncMonthlyDuty`，參數 `{ month: "YYYY-MM" }`，Function 內驗證：呼叫者已登入且 `users/{uid}.role == 'admin'`（否則 `permission-denied`），與前端 `isAdmin$` 及 Rules `isAdmin()` 同一授權來源；此授權來源的可信度依賴「上線前置條件」完成。是否改用 Auth custom claims 於前置條件項目中一併評估，本功能不先行改動，避免與既有管理員判斷分歧；`month` 格式 `YYYY-MM`，範圍為 2020-01 至台北時間「下個月」（否則 `invalid-argument`）。
  - callable 設 `timeoutSeconds: 120`；回傳只含 `added`／`updated`／`unmappedNicknames`／`warnings`，不回傳 `users` 任何欄位。重複觸發由月級鎖擋下，手動同步頻率低，不另設冷卻時間。
  - App Check：專案目前沒有導入 App Check（前端與既有 Functions 皆未使用），本功能不單獨啟用 `enforceAppCheck`，避免為一支 callable 引入整套 App Check 設定與 debug token 流程；呼叫者已限管理員，濫用面為「管理員帳號被盜」，App Check 也無法防護。全站導入 App Check 另案評估。
  - 授權依賴：callable 授權讀 `users/{uid}.role`，其可信度依賴既有 Rules「本人更新自己的 `users` 文件時不可修改 `role`」（`firestore.rules` users update 規則的 `affectedKeys().hasAny(['role', 'email'])` 條件）；本功能 Rules 測試納入此回歸案例。
  - 排程 `syncMonthlyDutyDaily`：`onSchedule({ schedule: "5 0 * * *", timeZone: "Asia/Taipei", timeoutSeconds: 300, retryCount: 2, minBackoffSeconds: 420 })`（重試退避 7 分鐘，大於鎖租約 6 分鐘，前一次被中斷留下的鎖在重試前一定已過期），同步台北時間當月；若今天是當月最後一天，再同步下個月。兩個月份各自呼叫一次 `runMonthlySync`、各自取鎖，不共用一次同步的時限；`actor` 記為 `"schedule"`。
    - 當月同步失敗才讓 handler 丟錯觸發重試（同步本身冪等，重試安全）；下月同步失敗只記錄、不丟錯，不影響當月。
    - 下月預同步遇到「來源尚未建立」（找不到 `{年}/{月}_班表` 工作表，或日曆該月 0 個事件）時，視為 `SKIPPED_NOT_READY`：不寫任何 `dutyRosterDays`，下月 `dutySyncState` 只記 `lastAttempt: { ok: true, skipped: "SOURCE_NOT_READY" }`，頁面照常顯示「尚未同步」而不是失敗；隔月 1 日 00:05 會改以當月身分再同步。當月或手動同步遇到同樣情況仍依「空結果保護」視為失敗。
    - 排程取鎖遇到 `SYNC_IN_PROGRESS`（例如管理員正在手動同步）：視為成功、不丟錯、不重試，只寫 log，由正在跑的那次同步負責結果。兩個 trigger 都只呼叫 `runMonthlySync`，不各寫一份邏輯。
- 憑證（比照 011 `google-doc-reader.ts` 的 ADC 做法，不建立也不保存 service account 金鑰）：兩個 Function 以 `serviceAccount` 指定專用 runtime service account `duty-roster-sync@<project>.iam.gserviceaccount.com`，`new GoogleAuth({ scopes: [calendar.readonly] })` 取得 token；只有改走 Sheets API 備案時才加 `spreadsheets.readonly`（最小權限）。專案啟用 Calendar API。本功能不需要 Secret Manager。
  - gviz 路徑不帶權杖，前提是試算表維持「知道連結的人可檢視」——這是現況（前端目前即以此讀取），本功能不放寬也不收緊；若日後試算表改為非公開，改走 Sheets API 並把試算表分享給 runtime service account。
  - runtime service account 最小 IAM：`roles/datastore.user`（Firestore 讀寫）、`roles/logging.logWriter`；Calendar 透過日曆分享授權，不需 IAM 角色。部署者需對該帳號有 `roles/iam.serviceAccountUser`；排程觸發的 `run.invoker` 由 Firebase 部署自動設定。
- 讀取來源（每個外呼都帶 `AbortSignal.timeout`，避免來源卡住吃滿函式逾時；任一外呼逾時即整月不寫、記 `errorCode` 並釋放鎖）：
  - 逾時預算：gviz 單次 20 秒；Calendar `events.list` 每頁 15 秒、最多 10 頁；Firestore 讀寫用 SDK 預設。單月同步總預算約 90 秒，低於 callable 120 秒與排程 300 秒逾時。
  - 試算表：先用現有 gviz 讀法抓 `{年}/{月}_班表`（已驗證 VM 抓得到）；Function egress 是否同樣抓得到尚未驗證，若遇 429／失敗，改走 Sheets API＋service account（見「風險與備案」）。
  - 日曆：Calendar API `events.list`，`calendarId` 為 DM 日曆，`timeMin`／`timeMax` 為該月 Asia/Taipei 的起訖，`singleEvents: true`（展開重複事件）。`maxResults: 250` 並依 `nextPageToken` 翻頁（不可只取第一頁）；`orderBy: "startTime"`。授權用上述 runtime service account，須先把日曆分享給該帳號（「查看所有活動詳細資料」權限）。
- 解析（純函式，可單元測試）：
  - 試算表：沿用現有邏輯擴成整月——標頭列取人名、日期列取早／中／休／假／例會與 C、D 欄 On-call；日期列以外的彙總列（A 欄無日期者）略過。
  - 日曆：事件標題以 `/` 切成暱稱陣列（預期 2 個；非 2 個時記入 `warnings[]` 並跳過該事件，不擋整月）；事件不是全天事件（WILSON 已確認，只是登記 on-call），日期一律以 `start.dateTime` 換算 Asia/Taipei 日期歸屬（共用 `jsm-weekly-report/calendar.ts` 的 `localDate` 寫法），若只有 `start.date`（防禦性）則用該日期；跨午夜事件只歸屬開始日，不展開到隔天（展開會讓每天變成 6 組）。只收開始日落在該月的事件；`status: "cancelled"` 的事件略過。
  - 放假日：Function 以 Admin SDK 讀取 `jsmWeeklyReportCalendars/{年}`。該集合 `days` 的語意是「是否為上班日」（`parseGovernmentCalendar` 以 `是否放假 === "0"` 寫入 `true`），政府資料把週六日也標為放假，所以 `false` 同時涵蓋週末與國定假日，`true` 含週六補班。`isDayOff = days[date] === false`；文件缺失或該日無值時為 `null`，同步仍成功，並在同步狀態註記 `holidayCalendarAvailable: false`。前端不直接讀該集合（其 Rules 為讀寫皆 `false`）。
  - 對應（`resolve.ts`）：Function 以 `select("name", "nickname", "jobTitle", "exitDate")` 讀取 `users` 一次（人數為數十人，一次讀完不分頁、不設門檻；超過千人時再改分頁），只取在職者（無 `exitDate`，比照 `UserService.list$` 的判斷）。
    - 暱稱：只收 `typeof nickname === "string"` 且 trim 後非空者，建立 `nickname.trim().toLowerCase() -> { uid, name, jobTitle, nickname: nickname.trim() }`；同一 key 對到 2 人以上時，該 key 從對照表移除（兩人都不對應），並寫入 `warnings[]`（內容含暱稱、衝突雙方的 `uid` 與姓名，供管理員追查與修正）。已知威脅：任何人可把自己的暱稱設成同事的暱稱，使同事變成未對應（干擾，不會冒名對應）；本期以 `warnings[]` 揭露＋管理員修正處置，不做伺服器端唯一保證，Rules 測試文件註記此為已知限制。非字串的 `nickname` 略過並寫入 `warnings[]`，不讓整月失敗。
    - 試算表姓名：以 `name.trim()` 完全比對建立 `infraPeople[]`（對到者存 `{ name, uid, jobTitle, nickname }`，`nickname` 只在同仁有暱稱（字串且 trim 後非空）時寫入）；對不到者只存 `{ name }`；兩位以上在職同仁同名時兩人都不對應（只存 `{ name }`）並寫入 `warnings[]`。
    - 快照以白名單組裝，只含 `uid`、`name`、`jobTitle` 與暱稱（`infraPeople[].nickname`、`resolved[].userNickname`）。
    - 對不到的暱稱保留原文，寫入同步結果的未對應清單。
- 寫入（單月原子性，`store.ts`，比照 `jsm-weekly-report/store.ts` 的交易鎖）：
  - 取鎖：鎖獨立存放於 `dutySyncLocks/{YYYY-MM}`（Rules 讀寫皆 `false`，不對前端暴露 `runId`）。交易內讀該文件，若 `expiresAt > now` 則丟 `failed-precondition`／`SYNC_IN_PROGRESS`；否則寫入 `{ runId, actor, expiresAt: now + 6 分鐘 }`（租約大於兩個 trigger 的最長逾時 300 秒）。
  - 空結果保護：試算表找不到該月工作表或解析出 0 個日期列、或日曆回傳 0 個事件時，視為來源失敗（`SOURCE_EMPTY`），不覆寫既有資料；真的整月無班需由管理員確認後另行處理（本期不做；spec 已註明限制與處置）。
  - 抓取與解析在交易外進行；任一來源失敗即整月不寫，只更新 `lastAttempt`（`at`、`actor`、`ok: false`、`errorCode`，只存錯誤代碼，不存例外訊息或堆疊）並釋放鎖，舊資料與上次成功紀錄保留。
  - 提交：一個交易內先確認 `lock.runId` 仍是自己（被逾時搶走時：放棄提交，不寫 `dutyRosterDays`、不寫 `lastAttempt`、不動鎖，只寫 Function log，避免覆蓋搶到鎖那一方的結果），讀該月既有日文件，與新內容以正規化 JSON 比對：不存在的寫入計為新增、內容不同的以 `set()`（不 merge）整筆覆寫計為更新、相同的跳過不寫（來源沒有資料的日子也有一份空陣列內容）。同時寫 `dutySyncState` 成功欄位並刪除 `dutySyncLocks/{YYYY-MM}`。每天都以完整內容比對覆寫，所以來源刪掉的事件自然消失，不需要另寫刪除邏輯；內容沒變的日子不寫，日後若有監聽也不會被每日排程全量觸發。31 天＋狀態＋鎖共 33 筆，在交易 500 筆上限內。
  - 同步結果寫 `dutySyncState/{YYYY-MM}`：`lastSyncedAt`（serverTimestamp）、`syncedBy`（uid 或 `"schedule"`）、`added`／`updated`、`unmappedNicknames`、`warnings[]`（略過的事件、重複暱稱、非字串暱稱）、`holidayCalendarAvailable`，以及 `lastAttempt`。
  - 重跑冪等：同一來源內容重跑結果相同（doc id 固定、整筆覆寫）；排程重試與手動重按皆安全。`resolved`／`infraPeople` 快照寫入當次解析結果。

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
  infraDayDetail?: { name: string; code: string }[]  // 含休／假／例會的完整當日名單（當日詳情用）
  other: {
    source: string             // 日曆來源名稱，如 "DM"，僅供溯源，不作篩選
    title: string              // 事件標題原文，如 "Kevin/33"
    members: string[]          // 切出的暱稱，如 ["Kevin", "33"]
    resolved: { nickname: string; uid?: string; name?: string; jobTitle?: string; userNickname?: string }[]  // nickname 為日曆原文；userNickname 為對到同仁的暱稱快照
      // 每位人員的職能即 jobTitle；篩選與分組皆以此為準，未對應者 jobTitle 為空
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
- `users` 的 create 與 update 都加同一條欄位驗證（授權不變）：`!('nickname' in request.resource.data) || (request.resource.data.nickname is string && request.resource.data.nickname.matches('^[\\p{L}\\p{N}]{1,20}$'))`（未填＝欄位不存在；`null`、空字串、空白、符號、emoji 皆拒絕）。唯一性仍只由存檔流程保證。
- `match /dutySyncLocks/{monthId}`：`allow read, write: if false;`。
- Rules 測試：沿用既有 emulator 測試寫法新增 duty 集合矩陣（未登入讀取拒絕、已登入讀取允許、任何前端寫入拒絕、管理員前端寫入亦拒絕），以及 `dutySyncLocks` 任何前端讀寫拒絕；本人更新自己的 `users` 文件時修改 `role` 拒絕（同步權限的根基，現有規則的回歸測試）；`nickname` 於 create 與 update：非字串、`null`、空字串、21 字、含 `/`、半形空白、全形空白、換行、emoji 皆拒絕，中文／英文／數字 20 字允許。
  - RE2 與 JS `\p{L}`／`\p{N}` 差異驗收案例（列入驗收，Rules、前端、Function 三端結果須一致；不一致時三端改用最嚴的結果並記錄）：一般 CJK「小豪」、擴充 B 區漢字「𠀀」（代理對，計 1 字）、全形數字「３３」、日文假名「あア」、組合字元（`e` ＋ U+0301）、全形空白、emoji「😀」、20 個代理對字元。
- 上線前置條件：帳號權限安全項目已於 v4.8.0（PR #61）完成並部署，本項解除。
- 隱私：`dutyRosterDays` 對所有登入者可讀，快照只含 `uid`、`name`、`jobTitle`（`users` 本就可讀的欄位），刻意不寫入 email、電話、生日、Telegram 等其他欄位；解析函式以白名單組裝，測試驗證快照鍵集合。

## 風險與備案

| 風險 | 備案 |
| --- | --- |
| Function egress 抓 gviz 也遇 429（VM 已遇過 Calendar ICS 429） | 改走 Sheets API＋同一個 runtime service account（試算表分享給它）；Function 先以 gviz 實作、部署後以 2026/12 實測，失敗再切換。每日排程讓 gviz 呼叫量變成每天 1–2 次，仍低於前端每次開首頁都抓的現況 |
| 日曆未分享給 service account | 同步回傳明確錯誤「日曆未授權」，不寫入；待 WILSON 分享後重跑；不改公開。日曆由專案作者創建，分享由作者端操作即可 |
| `jsmWeeklyReportCalendars` 該年文件尚未匯入 | 放假日為未知（`isDayOff: null`，一般字色），同步結果提示，同步仍成功；不因此失敗 |
| 上線後首次同步前，今日值班面板無資料 | 部署檢查清單加一項：管理員先同步當月一次；未同步前所有人看到面板「尚未同步」狀態是預期行為 |
| 事件非全天（有 `dateTime`） | 以開始時間的 Asia/Taipei 日期歸屬；跨午夜事件不展開；解析函式單元測試覆蓋全天／定時／跨午夜三種 |
| 標題不是兩人（缺 `/`、三人） | 該事件記入 `warnings[]` 並跳過，頁面顯示「部分成功」，不擋整月同步 |
| 暱稱重複（兩人同暱稱） | 存檔流程已擋；若歷史資料已有重複，同步時兩人都不對應並記入 `warnings[]`，由管理員人工處理 |
| 兩個同步同時跑（排程＋手動、或兩位管理員） | 月級交易鎖；第二個回「同步進行中」；鎖 6 分鐘逾時避免卡死（大於排程 300 秒逾時） |
| 排程失敗 | `retryCount: 2`、退避 7 分鐘；仍失敗則 `lastAttempt.ok: false`，頁面與面板顯示上次成功資料＋失敗提示，管理員可手動同步 |
| 試算表分享被收緊，`SHEET_UNAVAILABLE` 持續出現 | 失敗通知不在本期範圍（見 spec）；面板與 /Duty 對所有人顯示失敗提示，通常當天就會被回報。後續可加 Cloud Logging 告警，另案處理 |
| 使用者把 `nickname` 寫成非字串 | Rules 擋型別；同步端仍防禦性略過並記 `warnings[]` |
| 暱稱改名後舊月顯示舊名 | 設計如此（快照）；要更新需再同步該月 |

## 驗證

- 前端單元測試：
  - `groupByJobTitle`（Infrastructure／其他職能／未設定職能／未對應、篩選後詳情同步過濾）
  - 放假日紅字（`true`／`false`／`null`）
  - 頁面六種狀態
  - callable 錯誤碼中文映射
  - 暱稱表單驗證（與 Rules 同一字元集與長度、全形空白／換行／emoji 拒絕、清空寫 `deleteField()`、重複檢查）
  - 資料讀取為一次性 `getDoc(s)` 且切月快取
  - 月份切換與職能篩選（依 `jobTitle` 過濾、DM 不作篩選選項、「未對應」群組）
  - 複選：`toggleFilter`（勾全部清除其他、勾職能取消全部、取消最後一項回到全部）、`filterGroups` 多選聯集、`filterTriggerLabel` 三種文字、所選職能皆無人時的提示
  - `personLabel`（有暱稱→暱稱＋姓名 badge、沒填暱稱→只有姓名、試算表對不到→試算表姓名、DM 未對應→原暱稱；`winson`／`Winson` 顯示同一個 `userNickname`；`aria-label` 文字）
  - 今日值班面板改讀 Firestore（有資料／無資料／管理員同步按鈕／非管理員提示）
- Function 單元測試（純函式）：
  - 試算表整月解析（含彙總列略過、休／假／例會代碼）
  - 日曆標題解析（兩人／非兩人／空白）
  - 暱稱正規化（`winson`／`Winson`）
  - 月份邊界（`timeMin`／`timeMax` 為台北該月 1 日 00:00 至次月 1 日 00:00，換算 UTC 正確，12 月跨年）
  - 快照鍵白名單
  - 內容比對（相同跳過、不同覆寫、新增）
  - 定時事件以 Asia/Taipei 日期歸屬（UTC 日期與台北日期不同日）
  - 跨午夜事件只歸開始日
  - `cancelled` 略過
  - 翻頁合併
  - 放假日寫入（平日國定假日 `true`、週末 `true`、週六補班 `false`、文件缺失 `null`；另加反向測試確認 `days[date] === true` 代表上班日，避免語意寫反）
  - 對應（大小寫、離職者排除、重複暱稱兩人都不對應、試算表同名在職同仁兩人都不對應、非字串暱稱略過、無 jobTitle 保留 uid）
  - 排程月份計算（一般日只同步當月、月底最後一天加下月、跨年 12/31）
- Function 整合測試（Functions＋Firestore Emulator，比照 `tools/jsm-weekly-emulator-tests.cjs`）：
  - callable 未登入 `unauthenticated`
  - 非管理員 `permission-denied`
  - `month` 格式錯或超過下月 `invalid-argument`
  - 來源失敗不寫入且不覆蓋上次成功紀錄
  - 並行兩次同步第二個 `failed-precondition`
  - 鎖逾時可重取
  - 重跑冪等（文件數與內容不變）
  - 來源刪事件後該天不殘留
  - 排程 handler 以假時鐘驗證觸發月份
  - 排程取鎖遇到 `SYNC_IN_PROGRESS` 時不丟錯、不重試
  - 排程下月來源未建立時記 `SKIPPED_NOT_READY`、不丟錯、當月不受影響
  - 當月失敗才丟錯
  - 鎖被搶走後原執行者提交時放棄（不寫日文件、不寫 `lastAttempt`、不動鎖）
  - 排程跨月（月底最後一天）與跨年（12/31 同步 12 月與隔年 1 月）以假時鐘驗證
  - callable 回傳物件只含 `added`／`updated`／`unmappedNicknames`／`warnings` 四個鍵（不含任何 `users` 欄位）
  - `lastAttempt` 只含錯誤代碼
  - 日曆翻頁中途失敗（前幾頁成功）整月不寫入
  - 外呼逾時（gviz 或 Calendar 某頁卡住）整月不寫、記 `errorCode`、釋放鎖
  - 重複暱稱的 `warnings[]` 含衝突雙方 `uid` 與姓名
- 整合測試：Angular＋Firestore Emulator——頁面讀取已同步月資料、未同步月空狀態、非管理員看不到同步按鈕；Rules 矩陣見上。
- 驗證指令（沿用專案慣例）：`tsc` 雙 config、單元測試全量、Rules 測試、production build；Function 另跑 `npm run functions:test` 與 `functions:build`。
- 上線前人工驗證：以 2026/12 實跑一次同步，比對試算表 31 天與日曆 93 事件筆數、19 個暱稱的對應結果；截圖證據不進版本庫（沿用 v10 驗證做法）。

## 部署與人工處理

- 開工前 spike（本文件 PR 合併後、實作 PR 開工前完成）：在 dev 專案部署一支暫時 Function，以 gviz 抓 `2026/12_班表`、以 runtime service account 讀 DM 日曆，確認 egress 不被 429 擋；結果以小 PR 記錄回本文件「風險與備案」，失敗則同時改定 Sheets API 方案後再開工。

- 阻擋條件：無（上線前置條件已於 v4.8.0 完成）。
- 實作 PR 的前提：spike 結果已記錄。
- 前置：建立 runtime service account `duty-roster-sync`（IAM 見「後端：同步 Cloud Function」）、啟用 Calendar API（與 Cloud Scheduler API，`onSchedule` 部署時需要），WILSON 把 DM 日曆分享給該帳號。不建立金鑰、不用 Secret Manager。
- 順序：Firestore Rules → Cloud Function（callable＋排程）→ 部署後立即手動呼叫一次同步當月 → 前端。前端在同步完成後才上線，使用者不會看到「尚未同步」。
- 若需回滾前端，舊版仍直接讀試算表，不依賴新集合；Function 與新集合可保留。
- 上線前人工處理：補齊 12 月 19 個暱稱的對應（本人自填或管理員代填）；同步後核對未對應清單為空。
- 不自動回填歷史：舊月資料只在管理員同步該月後才出現；不同步的月份維持「尚未同步」。

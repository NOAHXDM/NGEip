# 每月值班／On-call（Infrastructure＋其他職能）

**建立日期**：2026-12-10
**狀態**：spec＋plan 已完成，尚未開工。2026-12-10 晚間 WILSON 補充範圍（今日值班面板改讀 Firestore）並回答待確認事項，spec／plan 已同步更新。
**來源**：WILSON 2026-12-10 提出；Sheet、Calendar 格式與限制已於 2026-12-10 查實（見「已查實的資料來源」）。

## 背景與適用範圍

目前首頁「今日值班」面板只呈現當天 infrastructure 的早班、中班與兩位 On-call，資料來源是 Google 試算表。本需求新增一個月視圖頁面，同時呈現整個月 infrastructure 的值班／on-call，以及其他職能的 on-call（目前已知的一本是 DM on-call，記錄於 Google 日曆）。

兩邊的原始資料格式、命名方式都不同，且 Calendar 只有暱稱、無法直接對回 EIP 姓名，因此兩個來源先同步進 Firestore，頁面只讀 Firestore，不在瀏覽器直接抓兩個來源。

本文件描述本次實作行為；正式環境需待 Firestore Rules、Cloud Function 與前端部署後才生效。

僅新增月視圖頁面、暱稱欄位與同步機制，並改「今日值班」面板的資料來源（見「今日值班面板改讀 Firestore」）；面板版式、收合行為與 Telegram 聯繫維持現狀。

## 名詞定義

| 名詞 | 定義 |
| --- | --- |
| Infrastructure 值班 | Google 試算表月班表上的早班、中班與 On-call；與首頁「今日值班」面板同一來源 |
| DM on-call | Google 日曆「DM on-call」上的事件；目前已知的唯一一本其他職能日曆 |
| 暱稱 | 日曆事件標題裡的人名寫法，例如 `Kevin`、`小豪`、`33`；與 EIP `users.name` 的中文全名不同 |
| 已對應 | 暱稱可在 `users` 找到 `nickname` 相同（不分大小寫）的人員 |
| 未對應 | 暱稱在 `users` 找不到對應人員；頁面照原暱稱顯示，並列入未對應清單 |
| 同步 | 管理員按「同步本月」，由 Cloud Function 把當月兩個來源的資料寫入 Firestore |

## 已查實的資料來源

### Infrastructure：Google 試算表

- 試算表 ID：`13Bx1ZfMPMglviQSpoVu9N44tGZuqHwtz3AyAaSpl2gM`，與現有 `DutyRosterService` 同一來源。
- 工作表命名：`{年}/{月}_班表`，例如 `2026/12_班表`；現有服務以 gviz JSONP 讀取，不需登入即可讀取（2026-12-10 自 VM 直接抓取成功）。
- 結構（與現有解析邏輯一致）：標頭列第 C、D 欄為 `oncall`，第 G 欄起為人員姓名；日期列第 A 欄為日期，第 C、D 欄為當天兩位 On-call，第 G 欄起為每人的班別代碼。
- 2026/12 實測：31 天、9 人，班別代碼只有早／中／休／假／例會五種（早 130、中 63、休 81、假 5、例會 4）；On-call 每人約 7 天（徐嘉言 6 天）。月視圖沿用現有解析邏輯擴成整月，不改試算表格式。

### 其他職能：Google 日曆「DM on-call」

- 日曆 ID：`41086e631439602d5031f44e76984718fc8afd5ae829202199362ed61dc2b699@group.calendar.google.com`。
- 2026/12 截圖實測：每天 3 個事件，標題固定為「暱稱/暱稱」兩人一組，例如 `Kevin/33`、`Satine/小豪`；整月 93 個事件、186 人次、19 個不同暱稱：33、AhXin、Andy、Han、Ian、Jackson、Kevin、Louis、Maggie、Olly、Rainy、Reno、Sammi、Satine、Winson、ZiLin、叻叻、小豪、阿全。
- 事件不是全天事件（WILSON 2026-12-10 確認）：只是登記 on-call 的事件，有實際時間；同步時以 Calendar API 回傳的 `start.dateTime` 換算 Asia/Taipei 日期歸屬（見 plan.md），不以 `start.date` 假設全天。
- 兩人一組沒有分主／副（WILSON 2026-12-10 確認）；本次不拆主／副，照原樣存成兩人名單。
- 同一暱稱在截圖中出現過 `winson` 與 `Winson` 兩種大小寫；對應時必須先轉小寫再比對，不能直接比字串。

### Calendar 目前從外部讀不到（關鍵限制）

- Embed 連結在瀏覽器直接導向 Google 登入；公開 ICS 在 VM 抓取為 429、在瀏覽器為 404。因此這本日曆目前不是「不用登入就能讀」的狀態。
- 同步不能走「前端直接抓公開 ICS／embed」這條路，必須走 Cloud Function＋Calendar API，並把日曆分享給 Function 用的 service account（或改為公開；分享方式待 WILSON 確認，見「待確認事項」）。DM 日曆是由這個專案的作者創建的，分享給 service account 由作者端操作即可，授權上可行；實作時提供 service account 的 email 再分享。

## 已確認需求

### 月視圖頁面

- 路由暫定 `/Duty`，登入後所有已登入者可看；未登入者沿用既有 `authGuard` 擋下。
- 預設顯示當月（Asia/Taipei），可切上月／下月，另有「今日」按鈕回到當月。
- 主體為月曆格子：每天一格，格內只放當天各職能的 On-call 人名，當天高亮；點一天展開當日詳情。格內以職能分組列出人名，不標示資料來源（不寫「DM on-call」）；未對應的暱稱歸入「未對應」群組。
- 月曆格子不顯示休／假／例會（WILSON 2026-12-10 確認）；改為顯示國定假日標示：該日期依 `jsmWeeklyReportCalendars` 為國定假日時，格子顯示「國定假日」標示。`jsmWeeklyReportCalendars/{年}.days["YYYY-MM-DD"]` 為 `false` 即放假、`true` 為上班日；該年文件缺失或該日無值時為未知，不顯示標示，同步仍成功（見 plan.md）。
- 當日詳情：Infrastructure 顯示早班、中班、On-call 完整名單（含休／假／例會）；其他職能 on-call 顯示當天 3 組「暱稱/暱稱」原樣名單（來源日曆為 DM on-call），對應後依每人的職能（jobTitle）分組顯示 EIP 姓名，未對應者列在未對應群組。

### 視覺（Impeccable v10–v14，WILSON 2026-12-11 要求與既有頁面一致）

- 依 `.impeccable/design.json`、DESIGN.md 與 v10–v14 規格：Material 3 Expressive Azure & Blue；token：primary #005cbb、tonal #d8e8ff、背景 #f3f7fd、表面白、文字 #172b46、次要 #52647b、分隔 #dce5f1；標題桌機 36px、手機 30px；48px 膠囊按鈕；白色工作卡 24px 圓角、細分隔線、無大陰影。
- 沿用既有元件：tonal 藥丸篩選觸發器（套用時 1.5px 主色內框＋粗體）、表頭淡底列、整列點擊＋尾端箭頭、頭像字＋姓名 chip、On-call 淡底區塊、今日值班面板原版式。
- 檢查寬度：桌機 1440、手機 390。設計稿見同目錄 `design.html`（以瀏覽器開啟檢視）。

### 今日值班面板改讀 Firestore（WILSON 2026-12-10 新增範圍）

- 首頁「今日值班」面板的資料來源由 Google 試算表 gviz 改為 Firestore：讀取 `dutyRosterDays/{今天 YYYY-MM-DD}`（Asia/Taipei 日期），顯示該筆的 `infraEarly`、`infraMiddle`、`infraOnCall`；版式、收合行為、人員 chip 與 Telegram 聯繫維持現狀。
- 前端不再直接抓試算表；試算表只由同步 Function 讀取。
- 沒有資料時（該日文件不存在，或 infra 與 other 皆空），面板呈現「尚未同步」空狀態，並提供「同步」按鈕觸發同步：
  - 「同步」按鈕僅管理員可見，呼叫同一支 `syncMonthlyDuty` 同步當月，成功後面板自動重新讀取 Firestore；失敗時顯示錯誤與重試。
  - 非管理員只看到「尚未同步，請聯繫管理員同步」提示文字，看不到按鈕。
- 同步成功但當天仍無資料（例如試算表當天無班表列）時，面板顯示「今日無班表資料」，不顯示舊的試算表錯誤文案。
- 面板頁尾的資料來源改為「Firestore・上次同步時間」，並附月視圖 `/Duty` 連結；原始試算表連結改放月視圖頁面。
- 職能篩選：篩選維度是職能（`users.jobTitle`），不是資料來源，以 select 下拉單選呈現（不支援多選）。選項由當月有 on-call 的職能動態產生，例如 Infrastructure、Backend Developer、Database Administrator、Frontend Developer、Quality Assurance，另加「未對應暱稱」；DM 不是篩選選項，只是日曆來源名稱。選某職能時只顯示該職能的 on-call 人員。
- 手機版：月曆改成逐日清單（7 欄月曆不直接縮進手機），同一天不同職能並排顯示，不用橫向捲動；職能篩選與桌機一致，用 select 下拉單選，同步按鈕收成 ↻ 圖示。
- 頁面顯示最後同步時間、同步者與來源連結（原始試算表連結；日曆事件有連結時附上）。
- 已對應的人名顯示 EIP 姓名（可附職稱）；未對應的照原暱稱顯示，並在同步結果列出未對應暱稱清單，方便補填。
- 新頁面入口放在「今日值班」面板的「開啟班表」旁或手機「更多」裡（二選一，實作時依版面決定，不另開新導覽）。

### 暱稱放進 users 結構（WILSON 2026-12-10 決定）

- `users` 新增選填欄位 `nickname?: string`，取代另建暱稱對照表。
- 由本人也可以自己改：放在基本資料區，比照 Telegram 使用者名稱，走現有 `updateUser`；管理員也可代填。
- 暱稱格式：去頭尾空白，1–20 字，中英數字；禁止含 `/`（日曆標題用 `/` 切兩個人，含了會切錯）。
- 唯一性：存檔前對已載入的同仁清單檢查，不分大小寫，重複就擋下並提示。Firestore 沒有唯一約束，Rules 也查不到跨文件重複，因此唯一性只由存檔流程保證，不寫進 Rules。
- 暱稱改了之後，已同步的舊月資料保留當時解析到的姓名與職稱，不會被改掉；要更新顯示需再同步一次該月。
- 舊資料沒有 `nickname` 欄位完全沒影響，沒填就是空，同步時該暱稱即為未對應。

### 同步按鈕

- 頁面上放「同步本月」按鈕，僅管理員可見；點了呼叫 Cloud Function，同步當月（可同步的月份＝畫面正在看的月份）。
- 同步失敗時，頁面顯示舊資料＋「同步失敗」，不顯示空白，也不把舊班表洗掉一半。
- 同步結果顯示：新增／更新／刪除筆數、未對應暱稱清單、失敗原因（有的話）。
- 本次只有手動同步，不設排程、不自動同步。

### Firestore 資料（頁面唯一來源）

- `dutyRosterDays/{YYYY-MM-DD}`：一天一筆，頁面只讀這個集合。
  - `date`、`month: "YYYY-MM"`。
  - `isNationalHoliday: boolean | null`：依 `jsmWeeklyReportCalendars` 該年文件判定，`false`（放假）為 `true`，`true`（上班日）為 `false`，文件或該日缺失為 `null`；由同步 Function 寫入，前端不直接讀 `jsmWeeklyReportCalendars`（該集合 Rules 為讀寫皆 `false`）。
  - Infrastructure：`infraEarly[]`、`infraMiddle[]`、`infraOnCall[]`（EIP 姓名）。
  - 其他職能：`other: [{ source, title, members, resolved, sourceEventId }]`，其中 `source` 為日曆來源名稱（本期為 `"DM"`，僅供溯源，不作篩選），`title` 為事件標題原文，`members` 為標題切出的暱稱陣列，`resolved` 為每位暱稱對應到的 `{ nickname, uid, name, jobTitle }`（未對應者只有 `nickname`）。每位人員的職能即其 `jobTitle`；篩選與分組皆以 `jobTitle` 為準，未對應者 `jobTitle` 為空，歸入未對應群組。
- `dutySyncState/{YYYY-MM}`：`lastSyncedAt`、`syncedBy`、新增／更新／刪除筆數、未對應暱稱清單、`errors[]`。
- 讀取：所有已登入者可讀；寫入：前端一律不可寫，只由 Cloud Function 以 Admin SDK 寫入。

## 實作時需涵蓋的驗證情境

以下為落實已確認規則所需的驗證範圍，不表示已完成實作或測試。

| 情境 | 預期結果 |
| --- | --- |
| 看當月頁面（已有同步資料） | 月曆格子顯示各職能 On-call，當天高亮，點一天展開詳情 |
| 看尚未同步的月份 | 顯示「尚未同步」空狀態，不顯示空白月曆或舊月份資料 |
| 今日值班面板（已有當天資料） | 顯示 Firestore 的早／中／On-call，與舊試算表版式一致 |
| 今日值班面板（當天無資料） | 顯示「尚未同步」；管理員看到「同步」按鈕，非管理員只看到提示文字 |
| 今日值班面板按「同步」 | 同步當月，成功後面板自動顯示當天班表；失敗顯示錯誤與重試 |
| 同步成功但當天仍無資料 | 面板顯示「今日無班表資料」 |
| 國定假日當天 | 月曆格子顯示「國定假日」標示；`jsmWeeklyReportCalendars` 該年文件缺失時不顯示標示，同步仍成功 |
| DM 事件為定時事件（非全天） | 以 `start.dateTime` 的 Asia/Taipei 日期歸屬，不以 UTC 日期歸屬 |
| 切上月／下月、「今日」 | 正確切換月份並載入對應資料 |
| 篩選某職能（如 Backend Developer） | 只顯示該職能的 on-call 人員；DM 不是篩選選項，不出現在篩選列 |
| 篩選「未對應暱稱」 | 只顯示尚未對應到 EIP 的 DM 暱稱 |
| DM 事件標題 `Kevin/33` | 切成兩人，皆已對應時顯示 EIP 姓名＋職稱 |
| 暱稱未對應 | 照原暱稱顯示，同步結果列出該暱稱 |
| 暱稱大小寫不同（`winson`／`Winson`） | 視為同一人，對應成功 |
| 暱稱含 `/` | 存檔時阻擋並說明原因 |
| 暱稱與他人重複（不分大小寫） | 存檔時阻擋並提示重複對象 |
| 本人改自己的暱稱 | 允許；管理員代填也允許 |
| 同步時任一來源失敗 | 整月不寫入，舊資料保留，頁面顯示同步失敗 |
| 來源某天已無事件（已刪除） | 該天同步後不再出現該事件，不殘留舊資料 |
| 暱稱改了之後再同步 | 該月重新解析，新暱稱對應到新人；舊月資料不動 |
| 未登入者開 `/Duty` | 導向登入，沿用既有 authGuard |
| 非管理員看頁面 | 看得到月曆，看不到「同步本月」按鈕 |

## 已確認邊界

| 邊界 | 定案規則 |
| --- | --- |
| 今日值班面板 | 資料來源改為 Firestore，版式、收合行為、Telegram 聯繫維持現狀；無資料時管理員可按「同步」，非管理員只看提示 |
| 月曆格子 | 不顯示休／假／例會；改顯示國定假日標示（來源 `jsmWeeklyReportCalendars`，由同步 Function 寫入 `isNationalHoliday`） |
| 月曆格呈現 | 以職能分組列出 on-call 人名，不標示資料來源名稱；未對應暱稱歸入「未對應」群組 |
| 篩選維度 | 職能（`users.jobTitle`），不是資料來源；DM 只是日曆來源名稱，不作篩選選項 |
| DM 兩人一組 | 沒有分主／副，照原樣存成兩人名單 |
| DM 事件時間 | 不是全天事件；以 `start.dateTime` 的 Asia/Taipei 日期歸屬 |
| 暱稱對照表 | 不另建集合；暱稱直接放 `users.nickname` |
| 暱稱權限 | 本人可改、管理員可代填；Rules 不需改（本人本就可改 `role`／`email` 以外欄位） |
| 暱稱唯一性 | 只由存檔流程檢查，Rules 不保證；Firestore 無唯一約束 |
| DM 兩人一組 | 不拆主／副，照原樣存成兩人名單 |
| 同步失敗 | 任一來源失敗整月不寫入，避免洗掉一半舊資料 |
| 同步頻率 | 只有手動同步，不設排程 |
| 歷史資料 | 暱稱變更不回寫舊月資料；要更新需再同步該月 |

## 不在本次需求範圍

- 改動首頁「今日值班」面板的版式、收合行為或 Telegram 聯繫（本次只改資料來源）。
- 自動同步、排程同步、同步失敗通知。
- 新增其他職能日曆（目前只有 DM 一本；日後新增以設定擴充，不在本期實作）。
- 在 EIP 內編輯班表：頁面唯讀，班表仍在試算表／日曆上改，改完再同步。
- 暱稱改成多值（`nicknames: string[]`）：本期一人一個暱稱，日後需要再改。

## 待確認事項

| 問題 | 影響 | 狀態 |
| --- | --- | --- |
| DM 日曆要分享給哪個 service account，或改為公開？ | 決定同步 Function 的授權方式；未確認前 Function 讀不到日曆 | 待確認。日曆由專案作者創建，分享可行；實作時提供 service account email 再分享 |
| DM 兩人一組是否分主／副？ | — | 已確認：沒有分主／副 |
| DM 事件是否全為全天事件？ | — | 已確認：不是全天，只是登記 on-call；以 `start.dateTime` 的 Asia/Taipei 日期歸屬 |
| 月曆格子裡要不要顯示休／假／例會？ | — | 已確認：不用；改顯示國定假日標示（來源 `jsmWeeklyReportCalendars`） |
| 路由名稱是否就用 `/Duty`？ | — | 已確認：可以 |
| 除了 DM，是否還有其他職能日曆要接？ | — | 已確認：沒有，只有 DM 一本 |

## 後續實作與驗收檢查表

- [ ] 依已確認邊界補齊實作計畫（plan.md）。
- [ ] 月視圖頁面、暱稱欄位、同步按鈕、Firestore 集合與 Rules 皆有對應測試。
- [ ] 同步失敗不寫入、未對應暱稱清單、大小寫暱稱對應皆有測試覆蓋。
- [ ] 待確認事項逐項確認後，更新本文件再開工。
- [ ] 上線前由管理員補齊 12 月 19 個暱稱的對應（或由本人自填）。

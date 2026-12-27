# 變更日誌

本專案的所有重要變更都將記錄在此檔案中。

格式基於 [Keep a Changelog](https://keepachangelog.com/zh-TW/1.0.0/)，
並且本專案遵循 [語義化版本](https://semver.org/lang/zh-TW/)。

## [Unreleased]

## [4.12.0] - 2026-12-27

### 新增

- 管理員可在同仁頁「新增同仁」，系統寄出設定密碼信；登入頁新增「忘記密碼」（#116）。

### 變更

- 只有在職同仁能存取資料與檔案。沒有同仁資料或離職日已到的帳號會被登出並看到原因，離職的管理員也不能再執行管理操作（#116）。部署前須設定 IAM，並依 Functions、Hosting、Rules 的順序部署，見[帳號管理與在職存取部署](docs/runbooks/user-accounts.md)。
- 移除自行註冊頁；全新環境的第一位管理員改在 Firebase Console 建立（#116）。
- CI 改為 7 個平行 job，重新分配 Emulator 套件，並快取 Firebase CLI，縮短 PR 等待時間（#115）。
- 移除 43 個不會失敗、重複或只測框架的測試，並修正兩個偶發失敗的測試（#115）。

### 修正

- 關閉出勤申請視窗時一併取消尚未觸發的日期計時器（#115）。

## [4.11.4] - 2026-12-26

### 修正

- 結算過去月份時一律重新向伺服器讀取該月紀錄。過去畫面仍在監聽該月時，若連線中斷或剛恢復，可能以舊資料完成結算，漏算這段期間其他人核准的申請（#114）。
- 離線時結算過去月份會顯示「結算失敗，請稍後再試。」並保留原本結果，不再等恢復連線後才寫入；剛斷線時約需 5–15 秒才會顯示（#114）。

## [4.11.3] - 2026-12-25

### 變更

- `npm run build` 完成後會立即結束程序，不再因殘留的 handle 讓 `npm run deploy` 停在建置（#109）。
- `npm test` 與 Angular 整合測試跑完後同樣立即結束程序，不再偶發停住而讓 `npm run verify` 誤判逾時（#113）。
- Emulator 測試在預設 `java` 較舊時自動改用 Homebrew 的 JDK 21，不必先設定 `JAVA_HOME`（#109）。
- Emulator 測試中斷或被強制終止後，不再殘留 Emulator 與測試程序；失敗時保留的暫存資料夾超過 24 小時會在下次執行時自動刪除（#107）。
- 新增以真實歷史案例量測代理人表現的評測（`evals/`），並依結果補上註解、設計、PR 審查、合併與發版規範（#109）。

### 修正

- 評量考核「結束並發布」在資料較多、分批寫入中途失敗時，週期不再提前關閉，可直接再按一次補齊其餘報告與逾期任務（#111）。
- 出勤申請紀錄不再漏列在期間前開始、剛好於期間最後一天午夜 24:00 結束的申請。例如請假 8/10 00:00 至 8/12 00:00，8/11 當天的「今天」原本看不到；「本週」與自訂日期範圍同樣修正（#110）。
- 出勤月統計同步修正：該月之前開始、涵蓋整個月並剛好於次月 1 日 00:00 結束的已核准申請，也會計入該月時數。目前表單無法建立這種申請，僅影響舊資料；已結算月份須重新結算才會更新（#110）。
- 離線或連不上伺服器時，首頁申請紀錄不再把還沒查到的期間顯示成「共 0 筆」，改為維持「正在載入申請紀錄…」，重新連線後自動列出（#112）。
- 月統計同樣等伺服器回傳出勤紀錄後才計算；離線時按下結算，不會再把時數為 0 的結果寫入該月（#112）。
- 結算過去月份時，若畫面已載入跨月的申請（例如 8/28 請到 9/1），不會再只計入跨月的那幾筆而漏算該月其他申請（#112）。
- 自訂日期範圍下只改排序或篩選條件時不再重新查詢，清單不會閃回載入中，離線時也保留在畫面上（#112）。

## [4.11.2] - 2026-12-25

### 變更

- 人數多時不再卡住：評量考核「隨機快選」預覽（#104）與每日餐費對話框（#106）只為操作中的那一列載入完整同仁選單。本機以 300 人測試，分別由 9.3 秒降至 0.23 秒、22.8 秒降至 1.3 秒；30 人左右的規模差異不明顯。
- 筆電補助「未領完」清單與系統統計改用跨申請查詢，不再逐筆申請讀取分期紀錄；餐費排行也減少重複讀取（#102）。Firestore 新增 `installments` 的 collection group 讀取規則與 `installmentNumber`、`receivedDate` 索引，部署前端前須先部署並等索引建立完成（#100）。
- 同仁清單與「推薦的同仁」頭像捲動到附近才下載；新上傳的頭像最長邊由 512px 改為 256px，既有頭像不變（#101）。斷線時捲到尚未載入的頭像會暫時顯示破圖，重新連線後自動補齊。
- 圖示字型改為自架子集並預先載入，檔案由 128 KB 降至 13 KB，連不上 Google Fonts 時圖示仍正常顯示。新增圖示後須執行 `uv run tools/material-icons-subset.py`，遺漏時 CI 會失敗（#105）。
- 出勤月統計重選未結算月份時只查詢一次（#103）。

### 修正

- 關閉職場屬性報告或離開補助清單後，釋放訂閱與 Firestore 監聽，長時間使用不再持續占用記憶體（#99）。
- 同仁改名後，畫面不會再短暫讀到舊姓名（#106）。
- 歷程整合測試的 30 秒逾時涵蓋連線 Emulator 的步驟，電腦忙碌時不再誤報失敗（#108）。

## [4.11.1] - 2026-12-25

### 變更

- 分頁內容改為點開才載入，減少 Firestore 讀取與等待：補助「系統統計」（#91）、首頁「月統計」（#92）、個人資料的特休、補助額度與職場屬性報告（#95）。
- 縮短開站時間：授權設定改在註冊頁建立，不再阻塞開站（#93）；登入元件不再載入用不到的彈窗登入資源，既有登入狀態保留（#94）；前端不再打包未使用的 `re2js`（#97）。
- 正式 Hosting 快取：帶 hash 的建置檔案快取 7 天，頁面路由每次重新驗證（#96）。
- 測試與 CI：新增 `npm run verify` 並行執行所有檢查，CI 拆成並行工作，Karma 卡住時提早失敗（#87、#88、#89、#90）。

### 移除

- 移除未使用的 CodeLab 測試頁（`/CodeLab`），其中的「忘記密碼」入口一併移除（#98）。

### 修正

- 餐費：編輯時移除的同仁會扣回月統計；改日期會搬移原紀錄與統計，不再留下重複資料；同一人同一天的多筆餐點全數計入；選到已有紀錄的日期會提示，不再覆蓋。已存在的錯誤統計不會自動修正（#98）。
- 餐費表單：0 元餐點可再次編輯儲存；匯入時找不到的同仁會列出姓名，不再計入成功筆數。
- 註冊失敗時會清除剛建立的登入帳號，可用同一電子郵件重試（#98）。

### 安全性

- 修補 Firestore Rules：同仁資料與特休異動紀錄須登入才能讀取；本人不可修改自己的特休餘額；特休核准與退回待審必須同步增減餘額（管理員亦同）；特休異動紀錄不可偽造；出勤統計僅管理員可寫；出勤與補助申請只能以待審狀態建立。Rules 需與前端一起部署，已開啟的舊版註冊頁須重新整理（#98）。

## [4.11.0] - 2026-12-25

### 新增

- 首頁申請紀錄新增「類型」多選篩選（例如只看事假與病假），桌機在篩選列、手機在篩選面板設定，可與期間、申請人、加班通報並用，條件會保留到下次進入。篩選列空間不足時自動換列，不再超出版面（#81）。
- 同仁清單（`/Users`）工具列新增「隱藏已離職」切換按鈕，可與推薦人篩選並用，人數與空狀態依目前條件顯示。預設關閉，離開頁面即重設（#80）。

### 變更

- 2027 年補助上限調整（spec 017）：自 2027-01-01 起，Training + AI Tool 共用上限由 24,000 調整為 48,000（目前週年期間直接套用，已核准金額照常計入）；Health Check 每滿一年加額由 6,000 調整為 7,500、餘額上限由 12,000 調整為 15,000，並從到職日起全部依新規則重算。額度政策依生效日自動切換，部署時間不影響數值；既有資料不變，申請與核准時仍不阻擋超額（#59）。
- Cloud Functions 部署改用 `functions/package-lock.json` 鎖定與根目錄相同的依賴版本；CI 與部署前都會檢查兩份 lockfile 是否一致，不一致即中止（#75）。
- 測試與 CI：Karma 改用 esbuild 建置、未指定瀏覽器時預設 headless Chrome；`main` 略過已在 PR 測過的相同內容；系統設定 Rules 測試修正後納入 CI（#83、#84、#85、#86）。

### 修正

- 首頁申請紀錄篩選：手機寬度小於 360px 篩選加班通報時，卡片的通報人、日期、時數與原因不再重疊；手機「篩選」徽章不再被裁切；「清除所有條件」與「改看本月」後鍵盤焦點回到篩選列；桌機「排序」按鈕的讀屏名稱與文字一致；申請人選單樣式與其他篩選選單統一（#81）。
- 評量考核：週期已截止時提交失敗改為說明「本考評週期已截止，無法提交或修改」，不再提示重新整理頁面（#76，issue #58）。

### 安全性

- 修補 Cloud Functions 執行期依賴的已知弱點：升級 express 依賴鏈、`websocket-driver`、`semver` 與 `csv-parse`（#77）。

## [4.10.1] - 2026-12-19

### 變更

- 出勤與申請「自訂日期範圍」解除只能選今天前後 2 個月的限制，可查任何期間；起訖皆須填寫且開始日不晚於結束日。是否顯示仍由系統設定「時間篩選範圍」控制（#74）。功能說明新增「申請紀錄期間篩選」一節。
- Cloud Functions 升級 `firebase-functions` 7.4.0 與 `firebase-admin` 14.6.0；根目錄 devDependencies 明確宣告相同版本，讓 `tools/` 腳本與 functions 共用同一份套件（#71）。

### 修正

- 頁面保持開啟跨過午夜或月份交界後，相對日期不再停在上一期（issue #72）：出勤與申請「今天／本週／本月／上個月」、首頁值班面板與 `/Duty` 的「今天」、出勤統計「本期」標籤／快選月份／離職過濾基準日、補助清單「當月」（含只篩類型）、餐費清單「本週／本月」。新增 `ClockService`，每分鐘與分頁切回前景時檢查日期，區間改變才重新查詢並退訂舊的 Firestore 監聽。出勤統計跨月時，若正在檢視的月份被移出快選清單，會改回本期並重新載入、停用結算。
- 出勤清單的相對日期查詢在離開頁面 5 分鐘後關閉 Firestore 監聽，不再整個 session 常駐；5 分鐘內切回沿用既有監聽，不重新讀取。

## [4.10.0] - 2026-12-15

### 新增

- 016 下月 On-call 班表 Telegram 通知：新增每天 09:00 的 `notifyDutyOnCallDaily`，月底發送下個月指定職能（預設 Quality Assurance、Project Manager）的月曆圖片＋說明文字到 JSM 週報同一群組；之後每天重新同步並比對，今天以後的名單有異動才送「【更新】」。任何失敗隔天再試，月底沒送成時隔月初補送。預設停用（`DUTY_NOTIFY_ENABLED=false`），新增 `dutyNotifyState` 集合（Rules 拒絕前端讀寫）與部署 runbook。

### 變更

- 每月值班下月預同步由「每月最後一天」改為「每月最後 7 天每天執行」。
- 手機 `/Duty` 逐日清單改為 7 欄迷你月曆（人數徽章依篩選計算、方向鍵移動、Enter 選取），當日詳情固定在下方；移除「回到日期清單」。桌機不變。
- Telegram 用戶端移到 `functions/src/shared/telegram.ts` 供 JSM 週報與值班通知共用，JSM 週報行為不變。

### 部署

- 016 後端與前端已部署到正式環境；通知維持停用，待隔離專案驗收後開啟。新增值班通知 Function／Scheduler 兩條 Email 告警。

### 修正

- 既有「NGEIP－週報 Function 失敗」告警的 `service_name` 誤填完整資源路徑而從未觸發，已改為短名稱。值班與 JSM 週報 runbook 補註 `service_name` 寫法、`.env` 須預寫 `DUTY_NOTIFY_JOB_TITLES` 並保留檔尾換行，以及停用狀態下手動執行 job 驗證排程。

## [4.9.4] - 2026-12-14

### 修正

- 每月值班同步：DM on-call 日曆事件標題只有一個暱稱（如「Kevin」）時不再被略過，改為接受一至兩位暱稱並照常對應；未對應時列入同步結果的未對應暱稱。三人以上、空白成員（如 `Kevin/`）與空標題仍略過並提示，提示文字改為「標題不是一至兩人」。只認半形 `/`，全形 `／` 不切分。
- spec（新增 AC-29a）、plan、設計稿、功能說明與來源驗證 runbook 同步更新。

## [4.9.3] - 2026-12-13

### 修正

- `/Duty` 當日詳情：On-call 外框與下一列「休／假」的分隔線重疊，改為 On-call 外框前後一列都不畫分隔線。
- 當日詳情班別標題「休／假／例會」改為「休／假」（例會不會對應到同仁）；spec、plan 與設計稿同步更新。

## [4.9.2] - 2026-12-13

### 變更

- `/Duty` 月曆格與手機逐日清單：每個職能（含 Infrastructure，不再有外框卡片）改為左側色條區塊並加大區塊間距；「未對應」為虛線色條＋淡字、以頓號串接，分組一眼可辨。
- 人員顯示改為「暱稱＋次要色姓名」，姓名不再用膠囊 badge（原樣式易被誤認為另一個人）：桌機月曆已對應者一人一行；手機清單與首頁「今日值班」摘要列行內排列時姓名加全形括號、人員以頓號分隔（如「Tom（蔡宗翰）、Fen（劉淑芬）」）。首頁今日值班面板的人員 chip 同步改用此寫法。
- 每月值班設計稿與 DESIGN.md 同步更新。

## [4.9.1] - 2026-12-13

### 修正

- 手機 `/Duty` 當日詳情的「回到日期清單」原本顯示為瀏覽器預設灰底方角按鈕，改為設計語言的透明底膠囊文字按鈕（主色字、字重 500、高 48px，hover 顯示 tonal 底，鍵盤聚焦顯示主色外框）；移除只在 banner 內生效的 `text-btn` class。
- 值班與暱稱 callable 儲存暱稱回 500（「The default Firebase app does not exist」）：firebase-functions 驗證登入時會先建立命名內部 App，原本以 `getApps().length` 判斷而跳過預設 App。新增共用 `adminFirestore()` 以預設 App 名稱判斷，值班與 JSM 週報共用（PR #65；值班函式已於 2026-12-13 部署）。

### 測試

- `npm run test:duty-roster` 新增 callable 端到端整合測試（`tools/duty-callable-integration-tests.cjs`）：經 onCall 包裝、以 Auth Emulator ID token 驗證登入，涵蓋暱稱儲存、非管理員同步、未登入與 CORS；在修正前的寫法下會失敗。
- `adminFirestore()` 的單元測試移至獨立檔 `functions/test/admin-app.test.cjs`，不受其他測試先建立預設 App 影響。

## [4.9.0] - 2026-12-13

### 新增

- 每月值班／On-call（015）：Cloud Function `syncMonthlyDuty`（管理員手動）與 `syncMonthlyDutyDaily`（每日 00:05 Asia/Taipei，月底預同步下月）以專用執行帳號 ADC 讀取值班試算表（Sheets API）與 DM 日曆（Calendar API），整月單一交易寫入 `dutyRosterDays`／`dutySyncState`；月級租約鎖避免並行，來源失敗或空結果不覆蓋既有資料。
- `/Duty` 月視圖：桌面月曆／手機逐日清單、職能複選篩選、當日詳情、未對應名單、同步狀態與管理員同步；放假日依政府行事曆標示。
- 個人資料「暱稱」欄位：在職同仁間唯一（`dutyNicknameClaims` 保留），離職釋放、復職重新保留；盤點工具 `tools/duty-nickname-reconcile.cjs`。
- `npm run test:duty-roster`：同步、暱稱與 Rules 的 Firestore Emulator 整合測試，納入 CI。

### 變更

- 首頁今日值班面板改讀同步後的 Firestore 資料並顯示其他職能 On-call，移除前端 gviz JSONP 讀取（`DutyRosterService`）。
- 基本資料與進階資料改經 callable（`updateUserProfile`、`updateUserAdvancedProfile`）儲存；Rules 禁止用戶端直接變更暱稱、持有暱稱者的離職日與刪除持有暱稱的使用者。部署順序見 `docs/runbooks/duty-roster.md`。

### 修正

- 值班函式改用完整執行帳號 email（`duty-roster-sync@<project>.iam.gserviceaccount.com`）：Firebase CLI 會把 `serviceAccount` 原樣放進 Cloud Scheduler job 的 OIDC 設定，簡寫使 `syncMonthlyDutyDaily` 排程建立失敗（HTTP 400）；取不到專案 ID 時改為部署分析階段即拋錯，不再退回簡寫。
- `/Duty` 同步中切換月份時，同步結果、失敗提示與「重試」只出現在原月份，重試只同步原月份；他月同步完成不再讓目前月份已關閉的警告重新出現。
- 手機 `/Duty` 點選日期後自動捲到當日詳情並移動焦點（尊重減少動態效果偏好），詳情底部新增「回到日期清單」。

## [4.8.0] - 2026-12-11

### 新增

- journey 事件附件孤兒稽核／cleanup 重試 worker（issue #47）：`tools/journey-event-attachment-orphan-audit.js`（`npm run audit:journey-attachments`），比照 request 版提供分類回報、`--delete-orphans` 與 `--process-cleanup`，純邏輯共用 request 版函式。

### 修正

- 使用者註冊與角色權限 Rules 收斂：`users` 建立改為欄位白名單與固定初始值，管理員角色僅限系統第一位註冊者（同 batch 建立 `systemConfig/adminBootstrap` 標記），其後由管理員指派；註冊 Email 統一轉小寫（與 Firebase Auth 一致），姓名限 1～50 字。既有環境須先建立 `systemConfig/adminBootstrap` 標記（`adminUid` 指向一位既有管理員）再部署 Rules；正式環境已於本版部署前完成，一次性補建工具 `tools/seed-admin-bootstrap.cjs` 已於本版移除。
- 評鑑表單提交的其他 Firebase 錯誤訊息中文化（issue #55）：`submit-error.util` 新增 code 映射，`unavailable`（連線）、`unauthenticated`（重新登入）、`deadline-exceeded`（逾時）、`resource-exhausted`（稍後再試）改顯示中文可行動訊息（含 `firestore/` 前綴形式），不再露出 SDK 英文原文；未映射的 code 與 service 層驗證錯誤維持原訊息透傳。
- 評鑑表單 `permission-denied` 提示加上「重新整理」操作（issue #54）：該類錯誤的 snackBar 改提供「重新整理」action（點擊後重整頁面）並加長顯示至 10 秒，提示文案加註重新整理將清除目前填寫內容、可先複製評語留存；一般錯誤維持「關閉」與 6 秒。呈現設定由 `submit-error.util` 的 `evaluationSubmitErrorPresentation` 依錯誤分類回傳。
- 評鑑表單提交遇 `permission-denied` 時提示重新整理頁面（issue #51）：提交錯誤改經 `submit-error.util` 分類，Firestore 權限拒絕（例如部署窗口內舊版頁面被新 Rules 拒絕）不再顯示 SDK 原始英文訊息（Missing or insufficient permissions），改提示可能是頁面版本過舊、請重新整理後再試；service 層驗證錯誤（字數、極端分數說明、指派狀態等中文訊息）與其他錯誤維持原訊息透傳。
- 評鑑計數與快照綁定（issue #50，方案 A＋B1）：`evaluationCycles` 的 `completedAssignments` 不再由提交流程遞增（Rules 移除一般使用者 +1 例外），完成數改由指派 status 即時計算，管理端清單、總覽與發布確認皆改用即時值；`userAttributeSnapshots` 的評核者寫入改為與表單／指派綁定並加上欄位白名單，無表單者不得再建立或竄改他人 preview 快照（假評語、計數灌水）。
- 評鑑表單 Rules 收斂（issue #42，補強版方案 A）：`evaluationForms` 建立時表單 ID 固定等於 `assignmentId`（同一指派只能有一份表單）、指派須為 `pending` 且週期未截止；`evaluationAssignments` 一般評核者更新收斂為僅能經正常提交流程將 `pending` 轉為 `completed`（僅異動 `status`／`completedAt`，且同 batch 表單須存在），無法再自行竄改指派狀態。`EvaluationFormService` 新建表單改以 `assignmentId` 為文件 ID；歷史隨機 ID 表單的讀取與截止前編輯不受影響，不需遷移。發布時先部署 Rules、後部署 Hosting；Rules 上線後舊版前端（auto-id）提交會被拒，請提醒使用者重新整理頁面。
- 統一 request 與 journey 兩 domain 的附件 cleanup 寫入語意（issue #32，方案 A）：`queue-delete-failed` 時 request domain 比照 journey 寫回 queue 文件（`attemptCount`、`lastAttemptAt`、`lastErrorCode`），不再僅記錄 log；稽核 worker 處理 cleanup 時，queue 文件刪除失敗不再誤標為 `storage-delete-failed`。
- request 與 journey 兩版稽核 worker 的行為變更（issue #47 複審回應）：`--delete-orphans` 僅刪建立逾 24 小時的孤兒物件（`timeCreated` 缺失者跳過）；`--process-cleanup` 跳過同一份快照內仍被正式 parent 或 upload session 參照的 path；`--delete-orphans` 刪除失敗時 exit code 為 1（原為 0）。

## [4.7.6] - 2026-12-04

### 改善

- 開啟同仁詳情後，按下「編輯資料」才載入個人資料編輯器，減少首頁下載量。
- 首頁、個人資料、同仁清單與系統設定改為進入路由時載入，縮減登入頁的初始下載量。

## [4.7.5] - 2026-12-03

### 新增

- 同仁清單新增「遠距工作」欄：顯示遠距資格與完整推薦人名單，標示「（我）」與「（已離職）」；可依遠距資格排序（WFH4.5 → WFH2 → N/A）。
- 同仁清單可依遠距推薦人多選篩選（含「我」與「未設定推薦人」），勾選即更新；手機以底部面板與可移除條件標籤呈現。
- 個人資料「遠距工作」群組新增唯讀「我推薦的同仁」名單，可點擊開啟同仁詳情；管理員編輯同仁資料時改為唯讀的「{姓名}推薦的同仁」。
- 同仁詳情的推薦人同樣標示「（我）」與「（已離職）」。

### 修正

- 個人資料首次載入失敗後按「重新載入」，表單、推薦人選項、特休紀錄與推薦名單一併恢復；載入前已輸入的草稿會保留並正確計為已修改。

## [4.7.4] - 2026-12-03

### 修正

- 補助申請在「所有申請」帶日期條件後切換到「待審核」等分頁，條件仍會套用但日期欄位顯示空白：篩選列與表格改為只渲染一份，切換分頁時保留並顯示既有篩選條件。

## [4.7.3] - 2026-12-02

### 修正

- 補助申請清單選定起訖日期後畫面中斷（表格消失、日曆遮罩殘留於左上角）：篩選摘要改用不依賴 zh-TW locale data 的日期格式化。
- 補助申請日期篩選包含結束日當天的申請（原本結束日當天會被排除）。
- 補上「我的申請」依類型篩選所需的 Firestore 組合索引（userId + type + applicationDate）。

## [4.7.2] - 2026-12-01

### 修正

- 個人資料「遠距工作推薦人」選單排除已離職同仁與本人（#45）；已儲存的離職推薦人仍保留並標示「（已離職）」，可取消勾選。

## [4.7.1] - 2026-11-30

### 變更

- 首頁「今日值班」面板改版：展開時各班別以圖示、人數與「頭像字＋姓名」chip 呈現，Telegram 聯繫整合於 chip，On-call 以淡底區塊強調；收合摘要卡完整列出早班、中班、On-call 姓名，不再以「等 N 人」截斷；載入改用骨架列。

### 修正

- 修正 `ng build` 完成後程序不結束：考核週期管理的「修改截止日期」Dialog 拆至獨立檔案，避免同檔兩元件共用相同 inline 樣式觸發 `@angular/build` 元件樣式快取競態，留下未 dispose 的 esbuild context。

## [4.7.0] - 2026-11-28

### 新增

- 依 v10 設計稿改版首頁、登入／註冊與 13 項業務路由（Azure & Blue、桌面／手機版面、篩選草稿、響應式資料表、唯讀考評預覽）。
- 新增 v11、v12 差異設計稿（`docs/design/v11`、`docs/design/v12`）及產生器腳本。
- 補助申請：每列操作改為「⋯」選單、列內即時篩選與手機底部面板、待審核數量徽章；稽核記錄改時間軸，筆電分期顯示進度與下一期金額。
- 使用者歷程改為單欄時間軸，依年份分組並可依來源（補助／事件）篩選。
- 首頁申請紀錄：桌面列內申請人多選、儲存成功狀態列、月統計結算確認；手機「更多」改為分組底部面板。
- 首頁申請紀錄新增「加班通報」篩選（v13）：依加班通報人篩選加班申請，可選「我」與「未填通報人」，與申請人條件並用；條件記在本機偏好。新增 v13 設計稿（`docs/design/v13`）。

### 變更

- 同仁、每日餐費、補助統計、我的考評任務、我的屬性報告、個人資料與個人餐費統計依 v11／v12 調整版面：整列開啟詳情、狀態 chip、金額靠右、Segmented 期間與分數模式、按需展開面板、底部「儲存變更」與管理員工具區。
- 核准／拒絕 Dialog 送出期間防止重複送出，失敗時保留輸入；個人資料與特休異動儲存失敗時保留輸入。
- 個人資料、補助狀態與補助額度名稱改以繁體中文顯示。
- 首頁申請紀錄依 v11 改用「⋯」選單（檢視 → 修改 → 決策）、圖示＋文字狀態 chip；核准／拒絕改為確認 Dialog（送出中防重送、失敗保留），詳情與歷史記錄改為閱讀 Dialog，歷史改時間軸。
- 首頁手機卡片改「名稱 · 類型」與同日時段，月統計數字靠右、只在抵銷前後不同時顯示抵銷前；月統計分頁不再顯示「新增申請」。
- 考核週期管理依 v11 改版：狀態 chip、完成率進度條、列「⋯」選單（含對象表頭與停用原因）、手機 Extended FAB；「結束並發布」改為確認 Dialog，提示未完成份數且失敗時保留。
- 系統設定依 v10 稿改為兩欄欄位與選項列，新增載入／失敗狀態與欄位錯誤訊息，編輯中不被即時更新覆蓋。
- 首頁同仁側欄排除目前使用者，改為每日輪替顯示四位在職同仁。
- 評核總覽依 v11 改版：頁首 outlined「週期操作」選單（含表頭、分隔線與停用原因）、完成率文字＋進度條、原始／Z-score Segmented Button、排名視圖文字按鈕、整列點擊展開明細（屬性長條、評核者姓名、Q1–Q5／Q6–Q10、異常警示 chip）、手機卡片。

### 修復

- 安全：`systemConfig/license` 原允許任何人（含未登入）寫入，改為僅管理員可修改並驗證欄位；`/SystemConfig` 加上 adminGuard；一般使用者只能將週期 `completedAssignments` 加一。
- 新增／修改考核週期時，截止日不可早於開始日、開始日需在所選年份；截止日改存當天 23:59:59，同仁在截止日當天仍可填寫。
- 新增／修改考核週期失敗時不再無聲失敗，改於 Dialog 顯示原因並保留輸入。
- 評核總覽：重新結算與發布改用確認 Dialog（原為瀏覽器 confirm），失敗保留並顯示原因；快速切換週期不再顯示舊週期資料；載入或考評表讀取失敗可重試；週期清單只監聽一次、受評者與評核者姓名改用共用使用者清單（不再逐筆讀取 users）；單人重算後保留已展開明細。
- 新增／修改考核週期 Dialog 的標題貼齊左緣（內距被覆寫），改回與其他 Dialog 相同的標題內距。
- 首頁同仁詳情按「編輯資料」沒有反應（改為與同仁頁共用開啟流程）。
- 同仁頁在平板寬度裁切操作欄；依生日排序時不再透露已離職者被遮蔽的生日順序。
- 每日餐費自訂區間原本不含結束日當天。
- 補助申請「我的申請」「待審核」未選日期時誤標為「本月」。
- 首頁值班面板按關閉後整個消失、需重新整理才會出現；歷史記錄 Dialog 沒有關閉按鈕；列操作 Dialog 關閉後焦點掉到頁面頂端。
- 出勤統計 CSV 以 Excel 開啟時中文欄名亂碼，且下載時會重複讀取 Firestore。

### 移除

- 已不使用的雷達圖元件、刪除線指令，以及無呼叫端的服務方法與欄位定義。

### 版本

- 專案 minor 版本由 4.6.1 提升至 4.7.0，同步 package.json、package-lock.json 與 README。

## [4.6.1] - 2026-11-16

### 新增

- 我的考評任務「已填寫」項目新增「查看內容」按鈕，以唯讀 modal 顯示本人提交的各題分數、補充說明、整體評語與提交時間，不新增路由。截止後仍可查看，截止前保留原有編輯功能。
- 考評內容 modal 提供載入中、查無資料與失敗重試提示，支援長評語換行。

### 修復

- 11 種申請類型與 5 種加班原因優先序改以繁體中文顯示，同步套用申請表、列表與相關設定，保留既有 enum 數值及排序。
- 統計表與 CSV 將顯示名稱和資料鍵分離，使用中文欄名並維持既有數值讀取與抵扣計算。

### 測試與文件

- 開發版編譯、3 項考評內容 modal 測試及 18 項既有申請表測試通過。
- 專案 patch 版本由 4.6.0 提升至 4.6.1，同步 package.json、package-lock.json 與 README。

## [4.6.0] - 2026-11-07

### 修復

- 評鑑表單建立與一般評核者修改，強制核對既有指派、登入評核者、受評者與週期，禁止自評，修正未被指派仍可替他人建立表單的 Rules 缺口。前端服務同步提前檢查；管理者維護權限保留。
- 77 項評鑑 Emulator 整合測試（含 assignmentId 不可改掛的負向案例）、369 項單元測試與正式 build 通過。部署須包含 Firestore Rules；僅部署 Hosting 不會套用權限修正。

### 變更

- 升級 Angular 21.2.26、CLI/build-angular 21.2.29、AngularFire 21.0.0、Firebase 12.19.0 與 TypeScript 5.9.3；保留 Zone.js、Karma 及 Functions runtime/SDK。
- 同步 Material/CDK/date-fns adapter 21.2.14、ng-matero extensions 21.3.1 與 adapter 21.0.0。
- 明確宣告 Firebase dependency，讓 AngularFire、直接 SDK imports 與 Rules 測試共用 Firebase 12；Messaging Service Worker CDN 同步 12.19.0。

### 測試與文件

- CI 改用標準 npm ci，加入附件 audit、附件／出勤 Rules 與評鑑整合測試。
- 評鑑測試以專用 Karma runner 讀取 Rules，每個案例清理連線；補上跨 AngularFire／Firebase 的 reference、Timestamp 讀寫測試。
- Karma 維持預設 sourcemap；重跑完整測試未重現先前載入逾時，記錄診斷條件與結果。
- 追蹤 AngularFire 22 正式版及 Angular 22 升級；實測結果與尚未完成的發布門檻見 docs/plans/2026-11-07-angularfire-21-validation.md。

### 已知缺口

- 評鑑重複提交、create 截止日檢查與指派 update 收斂另由 [#42](https://github.com/NOAHXDM/NGEip/issues/42) 處理，不屬本次指派一致性修正範圍。
- Initial bundle 從 2.36 MB 增至 2.60 MB，新增 2.5 MB warning；主要來自 Firebase 12.19 的 re2js 與 Firestore。已決議接受此成本並維持原 budgets；分析見驗證紀錄，後續縮減由 [#43](https://github.com/NOAHXDM/NGEip/issues/43) 處理。

## [4.5.3] - 2026-11-06

### 變更

- 加班申請的「加班通報」改為必填：通報人須存在於使用者資料、不得為申請人本人（代填時以申請人判斷）；新增或改派只能選擇在職者，歷史已儲存的離職通報人可保留。前端表單與 Firestore Rules 同步驗證，Admin 亦適用。
- 加班核准收斂為 Admin 或該筆申請現任且在職的通報人；通報人離職後僅 Admin 可核准。核准必須從 pending 進入，且只能單獨變更 `status`，不可同時修改內容或類型。拒絕、退回待審與其他出勤類型的審核資格維持不變。
- 出勤清單僅對具核准資格者顯示「核准」入口；審核交易重新讀取申請並拒絕以過期的狀態、類型或通報人審核。

### 修復

- 在職判定改以離職日是否有值為準，避免進階設定存檔寫入 `exitDate: ''`／`null` 的在職者被誤判為離職而無法擔任通報人。
- 更新 patch 不再將舊文件缺少、表單為空值的欄位（如 `proxyUserId`、`callout`）列為異動，避免歷史加班申請的純附件更新被 Rules 判定為內容編輯而拒絕。

### 測試與文件

- 新增加班核准資格、通報人驗證、空值離職日與缺欄位 diff 單元測試；擴充 Firestore Emulator 權限矩陣涵蓋自我核准、改派、混合更新、歷史補正、離職與類型轉換。25 項相關前端測試、Emulator 矩陣與 TypeScript 型別檢查通過。
- 新增 014 規格與計畫，同步更新 007／010 適用範圍與 README 審核權限說明。
- 部署須先上 Firestore Rules 再上前端；缺通報人歷史申請的人工處理責任與時程另行安排。
- 專案 patch 版本由 4.5.2 提升至 4.5.3，同步 package.json、package-lock.json 與 README。

## [4.5.2] - 2026-09-09

### 修復

- 修正週報 Function 固定 `invoker: "private"` 導致重新部署清除手動 Run Invoker 授權、Scheduler 再次收到 HTTP 403 的問題。新增 `JSM_WEEKLY_INVOKER_SERVICE_ACCOUNT` 部署參數，明確維護指定呼叫帳號；預設 private，誤填 public 亦不開放匿名。

### 測試與文件

- 新增部署參數／Firebase CLI IAM member 解析回歸測試並納入 CI；47 項 Functions、6 項部署設定及 7 項 Firestore Emulator 測試通過，涵蓋 SDK manifest 至 CLI backend 的完整設定轉換。
- 更新 README、需求與部署文件，說明既有 dotenv 遷移、各部署電腦／CI 需提供 invoker 參數、IAM 驗證及沿用 Scheduler 的操作。不變更 Secret、日曆、報表期間或相依套件版本。
- 專案 patch 版本由 4.5.1 提升至 4.5.2，同步 package.json、package-lock.json 與 README。
- 管理者已提供正式 Function 更新成功及指定 invoker 具備 roles/run.invoker 的驗證結果；下一次 Scheduler 執行與 Telegram 送達仍待驗收。

## [4.5.1] - 2026-09-08

### 修復

- 修正 JSM 週報要求 Scheduler 觸發時間精確等於 17:30:00，導致實際 `17:30:05.199743` 請求被拒絕並回傳 HTTP 400／`INVALID_SCHEDULE_TIME` 的問題。
- 接受台北時間 17:30:00（含）至 17:35:00（不含）的觸發偏移，將報表截止固定為當日 17:30:00；保留未來時間、過期投遞驗證及最後工作日判斷，不因偏移延長統計期間。
- 沿用每週執行紀錄與防重送流程；非最後工作日回傳 `skipped`，同週已執行回傳 `alreadyAttempted`。

### 測試與文件

- 新增實際微秒時間的 HTTP 回歸測試，以及觸發範圍邊界、時區表示、未來／過期時間、固定報表期間與重複投遞測試；TypeScript 建置及全部 46 項 Functions 測試通過。
- 更新 README 與手動部署文件，說明觸發容許範圍、固定截止時間、Run now 限制及單一 Function 更新方式。
- 專案 patch 版本由 4.5.0 提升至 4.5.1，同步 package.json、package-lock.json 與 README；本機測試不代表正式部署或 Jira／Telegram 端到端驗證已完成。

## [4.5.0] - 2026-09-06

### 新增

- 新增 `sendJsmWeeklyReport` 私有 HTTP Function，依台灣政府行事曆選出週一至週日的最後工作日，於 17:30 查詢 DMIT 已完成的標準工單；支援補班星期六、整週放假累計及臨時停班保留原定寄送日。
- 報表期間採上次成功截止時間至本期 17:30，首次以上週五 17:30 起算；查詢當下為 Done 且本期完成的工單依完成時間排序，重開後再次完成可列入新一期。
- 產生無表頭、單欄工單標題的 Excel 並傳送 Telegram，保留重複標題；零筆只通知期間與筆數，不產空檔，Excel 不留存 Firebase Storage。
- 新增政府年度 CSV 驗證／匯入工具，以及 `retry`、`confirmSent`、`confirmNotSent` 人工復原操作。

### 安全與配置

- Function 預設停用且不含 `onSchedule`，Cloud Scheduler 與 Email 告警須手動設定；排程與人工操作共用 invoker IAM 身分及單一入口，runtime 則使用獨立執行身分。
- Jira 採個人 Atlassian 帳號的有範圍 API 權杖，認證預設為 Basic（Email + token），透過 Cloud ID gateway 分頁查詢；Token 與 Telegram 設定保存在 Secret Manager，dotenv 僅存非密鑰參數。
- Firestore transaction、全域執行鎖與 attemptId 防止並行及跨期重送；失敗不自動重試、不推進截止時間，送達不明時阻擋後續報表並等待人工確認。
- 新增四個後端專用集合的 client 存取拒絕規則，並限制送出期限、外部 API 目標與錯誤紀錄內容；ExcelJS 間接相依 uuid 以 scoped override 固定為 11.1.1。

### 測試與文件

- 新增週報需求、技術計畫、審查與手動部署文件，涵蓋 Jira scopes、完成欄位驗證、Secrets、IAM、日曆、Scheduler、Email 告警及人工補跑。
- Functions 建置及 43 項測試通過；7 項 Firestore Emulator 整合測試涵蓋並行交易、失敗累計、人工復原、日曆與 client 權限，CI 同步納入。Angular production build 與差異格式檢查通過。
- 同步 README 功能摘要與 CI 說明，將專案次版本由 4.4.3 提升至 4.5.0，更新 package lockfile。
- Jira 索引延遲及非 snapshot 查詢仍有限制；自動化測試不代表正式 Jira、Telegram 與 Email 端到端驗證已完成。

## [4.4.3] - 2026-09-04

### 修復
- 修正 `/MyProfile` 的 `mat-tab-group` 位於置中 flex container 時，寬度會跟隨目前啟用內容的 intrinsic width 重新計算，造成切換基本資料、補助上限與通知設定時 Tab header 左右跳動，寬螢幕下也無法穩定填滿內容容器的問題。
- Tab group 改為固定填滿 Bootstrap container，並設定 `min-width: 0`，避免 flex item 的內容最小寬度在窄螢幕撐開頁面；既有 `dynamicHeight` 僅繼續處理內容高度動畫。

### 介面
- 基本資料、進階資料、剩餘特休與通知設定共用最大 960px 的置中內容寬度，使 Tab header 與實際內容寬度可獨立控制；補助上限保留原有最大 600px 的閱讀寬度。
- 移除個人資料頁外層不必要的 flex 置中配置，讓 Angular Material 預設的 stretch tabs 能在固定寬度的 Tab group 內平均分配；行動裝置仍沿用 Material 的頁籤分頁／捲動行為。

### 測試與文件
- UserProfile 通知設定 targeted Karma 測試 3 項通過，Angular development build 與差異格式檢查通過。
- README 新增個人資料版面規則與響應式行為說明；將專案 patch 版本由 4.4.2 提升至 4.4.3，並同步 package lockfile 與 CHANGELOG 發布紀錄。

## [4.4.2] - 2026-08-27

### 移除
- 移除已由前端方案取代的 `telegramMobileconfigWebhook`、mobileconfig 產生器、自動化測試與 012 規格文件；README 與本機 Secret 範例同步清理。正式環境應依序停用 Telegram webhook、刪除 Function，再移除 `TELEGRAM_BOT_TOKEN` 與 `TELEGRAM_WEBHOOK_SECRET`。

### 安全與配置
- Functions source 不再 export Telegram webhook，也不再宣告或綁定 Telegram Bot token 與 webhook secret；既有 Jira Google Docs Function 及其 `JIRA_DOC_WEBHOOK_TOKEN` 維持不變。
- 正式環境清理必須先確認並停用 Telegram webhook，再刪除 `asia-east1` 的 `telegramMobileconfigWebhook`，最後完整刪除兩個專用 Secret，避免仍部署的 Function 引用不存在的密鑰。

### 測試與文件
- 剩餘 Cloud Functions 27 項測試與 TypeScript build 通過，並確認作用中程式碼、README、本機 Secret 範例及規格目錄不再引用已移除功能。
- 將專案 patch 版本由 4.4.1 提升至 4.4.2，並同步 README 目前版本與 CHANGELOG 發布紀錄。

## [4.4.1] - 2026-08-27

### 新增
- 新增 `telegramMobileconfigWebhook` Cloud Functions for Firebase 2nd gen HTTPS webhook，取代已停用的 n8n「Make .mobileconfig webclip」workflow。
- Telegram Bot 私人聊天室支援 `/createclip label:顯示名稱 url:https://example.com` 指令，可搭配一般照片或 MIME 為 `image/*` 的文件附件，產生並回傳 Apple Web Clip `.mobileconfig`。
- 新增純邏輯 mobileconfig 產生器，負責指令解析、Telegram 圖片選擇、XML 1.0 escaping、安全 UUID、檔名清理及 plist 組合。

### 安全
- Telegram webhook 使用 Secret Manager 的 `TELEGRAM_WEBHOOK_SECRET` 驗證 `X-Telegram-Bot-Api-Secret-Token`；Bot API token 以 `TELEGRAM_BOT_TOKEN` 綁定至單一 Function，不進入 Git 或前端設定。
- 圖片下載限制為 Telegram Bot API 的 20 MiB 上限；Function log 僅記錄 request ID、update ID、耗時、圖片大小與固定結果碼，不記錄 chat ID、訊息、網址、圖片或密鑰。
- Function 僅接受 POST、忽略非私人聊天室，所有 Telegram API 呼叫均設有逾時，並在 `sendDocument` 完成後才回覆 HTTP 200，避免 response 結束後執行不可靠的背景工作。

### 測試與文件
- Cloud Functions 測試共 47 項通過，涵蓋 webhook Secret、HTTP method、Telegram update、照片與圖片文件、指令錯誤、缺少圖片、XML escaping、plist 產生及上游錯誤；`plutil` plist 驗證通過。
- 正式 Telegram webhook 端到端驗證已完成，確認圖片下載、`.mobileconfig` 回傳、錯誤提示與部署設定可正常運作。
- 新增 `specs/012-telegram-mobileconfig-webhook/` 繁中規格與實作計畫，包含本機檢查、Secret 建立、單一 Function 部署、`setWebhook`、端到端驗證與停止接收步驟。
- 將專案 patch 版本由 4.4.0 提升至 4.4.1，並同步 README 的目前版本、功能摘要、安全邊界與部署入口。

## [4.4.0] - 2026-08-27

### 新增
- 新增 Cloud Functions for Firebase 2nd gen 後端執行基線，統一使用 Node.js 22、`asia-east1`、Functions Emulator 與正式／本機 Firebase 設定。
- 新增 `getGoogleDocPlainText` HTTPS webhook，取代已停用的 n8n「Get google doc content to modify JSM issue description」workflow。Jira Automation 從留言擷取 Google Docs URL、呼叫 Function，並維持為唯一的 Jira description 寫入者。
- Google Docs 內容轉換維持原 n8n simple-output 相容行為：讀取第一個 tab 的頂層段落純文字、保留空白與換行，並回傳來源 URL、document ID、revision ID 與內容雜湊。

### 安全
- Webhook 以 Secret Manager 的 `JIRA_DOC_WEBHOOK_TOKEN` 驗證，並使用常數時間比較；正式 token 不進入 Git、前端設定、Jira rule description 或 audit log。
- Google Docs 由專用 runtime service account 透過 Application Default Credentials 與 `documents.readonly` scope 讀取，不配置長效 access token、OAuth refresh token 或 service-account JSON key。
- Function 嚴格限制 POST、JSON content type、request body、Google Docs URL 與 Jira issue key，對外只回傳固定錯誤碼與安全訊息。

### 測試與文件
- 新增 27 項 Cloud Functions 測試，涵蓋 webhook 契約、驗證、純文字轉換、Google API 錯誤映射與 HTTP 回應；正式部署及 Jira Automation 端對端測試已完成。
- 新增 Jira Automation request 契約與功能規格，並同步 README 的部署指令、權限邊界與操作說明。
- 本版本刻意維持純文字相容；Google Docs 樣式、圖片、表格與多分頁轉換不納入範圍，也不繼續實作。
- 將專案次版本由 4.3.5 提升至 4.4.0。

## [4.3.5] - 2026-08-21

### 修復
- 使用者歷程事件的新增／更新／刪除失敗時，不再把 Firebase SDK 的英文原始 message 直接彈到 snackbar（GitHub issue #27）。`JourneyEventService` 已在地化的繁中訊息維持原樣顯示，非預期錯誤改記錄 console 並顯示通用提示。
- 「我的職場屬性報告」在登入狀態失效（`currentUser()` 為 `null`）時補上空狀態提示，不再只留下空白區塊（GitHub issue #27）。

### 測試與文件
- `UserJourneyTimelineComponent` 補上三項錯誤訊息測試：繁中訊息原樣顯示、Firebase 原始錯誤不外洩、非 `Error` 例外落到通用提示。
- `isCurrentSession()` 補註解說明 session reference 與 generation 兩個條件目前恆等價，但刻意保留雙重比對以支援未來 session 重用；經評估後未刪除冗餘條件（GitHub issue #27）。
- 評估後不調整 `loadTimelinePageFromBuffers()` 的 while 迴圈：`ensureEventBuffer()` / `ensureSubsidyBuffer()` 開頭皆早退，單頁最壞情況僅 40 個 microtask 且不產生額外 Firestore 讀取，改寫反而會增加緩衝區補值邏輯的複雜度（GitHub issue #27）。
- Karma 測試 354 項通過；Angular production build 通過。
- 將專案 patch 版本由 4.3.4 提升至 4.3.5，並同步 README 的目前版本與使用者歷程時間軸錯誤處理說明。

## [4.3.4] - 2026-08-19

### 新增
- 出勤申請開放代理人代改：申請單的代理人可在 `pending` 期間編輯申請內容（GitHub issue #38）。代理人不得改派代理人、變更申請人、變更狀態或管理附件。

### 修復
- 修正出勤申請清單對所有登入者顯示「編輯」入口，但 Security Rules 只允許 admin 與申請人本人更新，導致無權限者送出後只看到「申請與附件未能更新，原資料未變更。」的問題（GitHub issue #38）。編輯入口改為與 rules 一致。
- 更新申請被 Security Rules 拒絕時改回傳「你沒有權限修改這筆申請，請聯繫管理員。」，不再落到易被誤讀為「系統偵測不到變更」的通用訊息。
- 出勤申請表單新增「結束時間必須晚於開始時間」的跨欄位驗證。

### 安全
- `firestore.rules` 的 `attendanceOwnerEditable()` 改名為 `attendanceContentEditable()` 並納入代理人；同時鎖住代理人對 `proxyUserId` 與 `attachments` 的寫入，避免編輯權被轉發給第三方或他人附件遭孤兒化。
- 表單依權限鎖定欄位：申請人（`userId`）僅 admin 可改，代理人（`proxyUserId`）僅 admin 與申請人本人可改；停用的控制項不會進入更新 patch。

### 重構
- 抽出 `isPendingOwner()` 述詞供 `canReassignAttendanceProxy()` 與 `canManageAttendanceAttachments()` 共用。兩者目前判斷相同但屬獨立政策（代理人是否可管理附件仍待議），因此只共用述詞、不合併為單一函式。
- `AttendanceLog.proxyUserId` 與 `User.uid` 本身已是 optional，移除多餘的 `Partial` 包裝，型別改為直接 `Pick`。

### 測試與文件
- 新增 `src/app/utils/attendance-permission.ts` 作為前端權限判斷的唯一來源，與 rules 一對一對應，並補上單元測試。
- `tools/attendance-permission-emulator-tests.cjs` 擴充代理人矩陣：可代改內容（含 issue #38 當事欄位 `endDateTime` 的原始更正情境）、不可改派代理人／動附件／轉移申請人／夾帶 status 變更、改派後失去權限、非 pending 不可編輯，以及舊文件缺 `proxyUserId` 欄位不得誤拒。
- `AttachmentService.updateErrorMessage()` 補上 `permission-denied` 與未知錯誤兩條分支的測試。
- README 的 Attendance 審核權限段落補上內容與附件的邊界差異，並說明「已核准／已拒絕須先退回待審再編輯」的設計理由：退回待審會退還特休時數，重新核准再依新時數扣除，就地編輯已核准申請的 `hours` 則無補正路徑。
- 修正 `attendance-permission.ts` 的 docblock 指向不存在的 `attendanceProxyReassignable()`；該不變量實際內嵌於 `attendanceContentEditable()` 的 proxy 分支，改為據實說明並指向 `specs/010-attendance-proxy-editing/plan.md` 的對照表。
- 新增 `specs/010-attendance-proxy-editing/` 的繁中功能規格與實作計畫，記錄權限矩陣、部署順序與「無關第三方代改」的範圍外決策。
- Karma 測試 351 項通過、72 項既有測試略過；`npm run test:attendance-rules` 的 23 條矩陣與 Angular production build 通過。
- 將專案 patch 版本由 4.3.3 提升至 4.3.4，並同步 README 的目前版本與 Attendance 審核權限說明。

## [4.3.3] - 2026-07-24

### 新增
- 在 `/Subsidy/List` 管理員頁面新增「筆電分期未領完」Tab，集中顯示類型為筆電補助、狀態已核准，且尚未完成所有預定分期的申請。
- 新增未完成筆電分期即時查詢：先篩選已核准筆電申請，再監聽各申請的 `installments` 子集合；當最後一期完成後，紀錄會自動從清單移除。
- 清單保留「查看歷史」與「分期記錄」操作，管理員可直接檢視稽核軌跡或登錄下一期款項。

### 介面
- 切換至「筆電分期未領完」Tab 時，關閉並停用類型與日期篩選，確保既有篩選條件不會影響待領完清單。
- 停用篩選時保留使用者原先選取的類型與日期；返回其他 Tab 後重新啟用並套用原條件。

### 測試與文件
- 抽出可測試的筆電補助分期計畫與未完成狀態判定函式，新增尚未開始、剩餘一期、全部完成與零補助金額情境測試。
- 完整 Karma 測試共 333 項通過、72 項既有測試略過；Angular production build、Angular 模板編譯與 `git diff --check` 通過。
- 將專案 patch 版本由 4.3.2 提升至 4.3.3，並同步 README 的目前版本與筆電補助分期追蹤說明。

## [4.3.2] - 2026-07-21

### 修復
- 修正已上傳 PDF 開啟預覽時可能顯示 `%PDF`、`stream` 等二進位原始內容的問題；建立 Object URL 前會依附件 metadata 正規化 Blob MIME 為 `application/pdf`，讓瀏覽器交由 PDF viewer 呈現。
- MIME 正規化只在下載 Blob 型別缺失或不符時建立新 Blob，保留原始檔案位元內容；本機待上傳且型別正確的 `File` 維持原物件，不做多餘包裝。

### 測試與文件
- 新增 PDF 預覽回歸測試，覆蓋 Storage 回傳 `text/plain` Blob 時的 MIME 修正與內容完整性，並確認本機圖片預覽仍直接使用原始 `File`。
- 將專案 patch 版本由 4.3.1 提升至 4.3.2，並同步 README 的目前版本與申請附件預覽說明。

## [4.3.1] - 2026-07-13

### 新增
- 在個人資料與管理者編輯使用者的基本資料表單中，於生日下方新增選填的 Telegram 使用者名稱欄位。
- 使用者名稱接受 5–32 位英文字母、數字或底線；容許貼上開頭 `@`，儲存前會正規化為不含 `@` 的值。
- Ops Duty 依班表姓名比對使用者資料；有合法 Telegram username 時，班別姓名會成為可直接開啟 `https://t.me/{username}` 的聯繫連結，未設定者維持純文字。

### 介面與無障礙
- 在右側使用者資訊卡的電話旁，以及使用者列表的「聯絡資訊」欄位新增 Telegram 紙飛機圖示連結，不顯示 username 文字，降低資訊密度。
- Telegram 圖示連結以新分頁開啟，提供 hover、鍵盤焦點及包含使用者姓名的無障礙標籤。
- 使用者資訊卡的 Telegram 圖示會阻止 click 事件冒泡，避免聯繫操作同時觸發管理者使用者資料對話框。

### 安全與測試
- 集中提供 Telegram username 正規化、格式驗證與安全 t.me URL 建立函式；空白或不合法值不產生外部連結。
- 新增 Telegram 寫入、URL 建立、Ops Duty 姓名連結、使用者資訊卡與列表顯示條件測試；相關測試共 14 項通過，TypeScript 型別檢查與 `git diff --check` 通過。
- 將專案 patch 版本由 4.3.0 提升至 4.3.1，並同步 README 的個人資料、Ops Duty 與 Telegram 快捷聯繫說明。

## [4.3.0] - 2026-07-13

### 新增
- 在共用 `LayoutComponent` 新增 Ops Duty 今日維運值班面板，僅於使用者登入後顯示。
- 依 `Asia/Taipei` 時區自動選取當月 Google Sheet（例如 `2026/7_班表`），解析今日早班、中班與兩位 On-call 人員，並提供原始資料來源連結。
- 新增 `DutyRosterService`，透過 Google Visualization callback 動態讀取公開班表，不需硬編每月工作表 gid；提供載入中、錯誤狀態與重新載入操作。

### 介面
- Ops Duty 採半透明、模糊背景與獨立等寬字型，縮小面板寬度、字級、圖示、間距及班別列高度，降低對主要內容的遮擋。
- 面板支援在畫面範圍內自由拖曳；標題列的拖曳區與關閉按鈕分離，避免操作關閉時誤觸拖曳。
- 新增右上角關閉按鈕，可於本次頁面生命週期暫時隱藏面板；重新整理或下次進入仍會顯示。
- 關閉按鈕與面板補上繁體中文無障礙名稱、鍵盤焦點樣式及足夠的操作範圍。

### 測試與文件
- 新增班表解析單元測試，覆蓋今日日期、早班、中班、雙 On-call 與找不到今日資料的錯誤情境。
- 更新 README 的目前版本、主要功能與 Ops Duty 使用方式；將專案次版本由 4.2.1 提升至 4.3.0。
- Ops Duty 單元測試共 2 項通過，TypeScript 型別檢查與 `git diff --check` 通過。

## [4.2.1] - 2026-07-13

### 修復
- 修正個人資料與管理者編輯使用者畫面的「補助上限」進度條粗度不一致：將 Angular Material 一般補助進度條的軌道與有效指示區段統一設為 8px，對齊「Training + AI Tool」共用池的堆疊進度條。
- 使用 Angular Material 20 實際採用的 `--mat-progress-bar-track-height` 與 `--mat-progress-bar-active-indicator-height` design tokens，避免只調整元件外框高度、內層仍維持預設 4px 的問題。

### 文件
- 將專案 patch 版本更新為 4.2.1，並同步 README 的目前版本及補助進度條視覺規格。

## [4.2.0] - 2026-07-12

### 新增
- 新增瀏覽器推播通知功能：登入後提供一次性授權引導，使用者可在個人資料最後一個「通知設定」Tab 自行啟用、停用或重新啟用此瀏覽器的通知。
- 新增 PWA manifest、Messaging Service Worker 與 192／512 圖示，支援背景接收非敏感全體廣播。
- 通知設定新增 iPhone／iPad 與 Android 加入主畫面教學，並說明 iOS／iPadOS 16.4+ 的 Web Push 前置限制。

### 變更
- 將通知選擇定義為瀏覽器／裝置本機偏好，不與使用者帳號綁定；登出不再等同停用通知，使用者明確停用後背景生命週期不得自動恢復訂閱。
- Firebase Web App 公開設定集中至 `src/firebase-config.json`；建置前由 `tools/generate-firebase-messaging-sw.mjs` 依同一設定與 lockfile SDK 版本產生 Messaging Service Worker，避免設定及版本漂移。
- Firebase Hosting 對 `/firebase-messaging-sw.js` 加入 `no-cache, no-store, must-revalidate`，避免舊版背景程式被長期快取。

### 隱私與安全
- FCM Token 僅由 Firebase SDK 在瀏覽器端管理，不顯示、不寫入 Firestore、不提供管理者檢視，也不宣稱可保證通知送達。
- 通知內容限定為 Firebase Console 發送的非敏感全體廣播；個人化、交易型通知、分群、Token 綁定或送達追蹤須另立規格與安全設計。
- 移除正式環境前景推播 payload log，只保留訂閱建立失敗的診斷資訊。

### 治理與文件
- 將 NGEip 憲章由 1.0.0 升級至 1.1.0，正式把 Firebase Cloud Messaging 納入允許的 Firebase 官方服務，並同步使用者同意、內容敏感度與 Token 生命週期治理要求。
- 新增 `specs/008-web-push-notifications/` 的繁中功能規格、實作計畫與任務清單，記錄純廣播假設、風險、遷移、效能與測試策略。
- 更新 README 的目前版本、Firebase 平台說明、推播產品邊界、PWA 操作限制與 Service Worker 產生指令。

### 測試
- 新增 NotificationService、Layout、授權對話框與 User Profile 通知設定測試，覆蓋支援度、一次性提示、opt-in／opt-out、背景恢復與 UI 狀態刷新。
- 版本發布前完整 Karma 測試共 323 項通過，72 項既有測試略過；正式 Angular build 通過。

## [4.1.0] - 2026-07-03

### 新增
- 評量考核指派管理的隨機快選新增「受評採樣人數」與「同職稱最大數」設定，產生預覽時會依設定限制每位受評者的評核者數量與同 `jobTitle` 評核者上限。
- 隨機快選預覽清單支援移除整位受評者 row；確認儲存時只寫入仍保留在預覽中的非鎖定 pending 指派。

### 變更
- 指派管理對話框加寬並整理隨機快選操作列，讓「受評採樣人數」、「同職稱最大數」與「隨機快選／重新隨機」按鈕在桌面寬度下維持同一水平列。

### 文件
- 定義評量考核「隨機快選」參數化規格：受評採樣人數由介面輸入且預設 10；同職稱最大數以 `jobTitle` 為判斷欄位，可由介面輸入，未輸入時依各受評者同職稱候選人數自動計算。
- 補充隨機快選預覽可移除整位受評者 row 的規格；確認儲存時只寫入仍保留在預覽中的非鎖定指派，且不異動 completed 指派。

### 測試
- 新增隨機快選 options 與預覽移除受評者的測試契約，作為後續服務層與指派管理介面實作的驗收基準。
- 補強隨機快選演算法測試，覆蓋自訂採樣人數、同職稱上限、自動同職稱上限與移除預覽受評者 row 後的儲存行為。

## [4.0.3] - 2026-07-01

### 修復
- 修正 GitHub issue #36：正式環境中新 `role=user` 且尚無補助紀錄的使用者，可由 Admin 在使用者歷程時間軸建立第一筆事件；Rules 移除 event create 與 create audit 對新事件的跨文件 `getAfter()`，避免合法 batch 被誤判為權限不足，update/delete audit 仍保留 parent event 驗證。
- 放寬 journey event / audit 的時間 Rules：保留 timestamp 型別驗證，但不再要求 `createdAt`、`updatedAt`、`actionAt` 必須等於 `request.time`，避免正式環境 server timestamp transform 與 Rules evaluation 差異阻斷合法 Admin create。
- journey event create/update 與附件 upload session／cleanup queue 規則暫時降級為 signed-in actor ownership（issue #36 mitigation），用來排除正式環境 `users/{uid}.role == admin` 評估差異持續阻斷首筆事件與後續編輯；Storage `journey-event-attachments` 允許現任 Admin 與 session/cleanup actor 透過治理文件進行同等上傳／刪除操作，前端入口仍僅顯示給 Admin，delete 仍維持 Admin-only。
- journey update audit 不再以 `getAfter()` 反查同批次事件，避免正式環境對「新增後編輯內容或附件」的 transaction 回 `Missing or insufficient permissions`；event update 本體僅保留登入、不可變欄位與 `lastAuditId` 變更驗證，欄位格式與附件 metadata 暫由前端 service 保證。
- `JourneyEventService.create()` 改為 production 相容路徑：先建立事件本體，再以 best-effort 補寫 create audit 與清理 upload session；若 event-first 被正式 Rules 拒絕，會靜默回退 legacy event+audit batch 以相容尚未更新的 Rules。寫入 actor 以 Firebase Auth `currentUser.uid` 為準，避免 UI state 與 Auth uid 不一致造成 Rules 拒絕。
- `JourneyEventService.create()` 新增正式環境診斷 log；若仍被 Firestore Rules 拒絕，console 會輸出失敗階段、Auth uid、target uid、event id、audit id 與附件數，協助判斷是 event-first、legacy batch 或副寫入被拒。
- 強化 `JourneyEventService` 的目標使用者 ID 驗證，於前端阻擋空白或含路徑分隔符的 target user id，並回傳可理解的繁體中文錯誤。

### 文件
- 更新 README 的使用者歷程時間軸說明，補充 issue #36 的新使用者首筆事件建立修正。
- 同步更新 user journey timeline 實作計畫、資料模型、研究紀錄與 quickstart，記錄無附件事件 Rules 短路驗證、create audit 不跨文件反查新事件與 regression test。

### 測試
- 新增 journey event Emulator regression test，覆蓋「新 user、role=user、尚無補助紀錄」時由 Admin 建立第一筆歷程事件的合法寫入、建立後更新內容、非 `request.time` timestamp 寫入，以及非 Admin create audit 仍被拒絕。
- 補強 journey event service 單元測試，涵蓋 target user id trim、非法 target id 拒絕、錯誤訊息映射、create event-first best-effort audit 與 legacy batch fallback 流程。

## [4.0.2] - 2026-07-01

### 修復
- 修正 GitHub issue #35：使用者歷程時間軸的補助卡片改顯示「發票金額」，避免將補助申請表單的 `invoiceAmount` 誤標為「申請金額」而造成語意混淆。

### 文件
- 更新 README 的使用者歷程時間軸說明，補充補助卡片顯示發票金額與核准金額的語意。
- 同步更新 user journey timeline 的介面契約與實作計畫，將時間軸補助金額欄位命名對齊 `invoiceAmount`。

## [4.0.1] - 2026-06-30

### 修復
- 修正 GitHub issue #34：attendance 編輯非附件欄位成功後，前端不再因服務回傳 `void` 誤顯示「No changes」，改為顯示繁中成功訊息。

### 安全
- 薪酬匯入腳本不再內嵌員工薪資／獎金個資，改讀取本機 ignored 的 `tools/data/salary-summary.json` 與 `tools/data/salary-adjustments.json`；repository 僅保留 example schema，降低敏感資料誤提交風險。
- 調整 attendance 審核權限以符合 issue #34：任一已登入使用者可變更所有 attendance 申請的 `status`，且 AnnualLeave 審核可原子連動調整申請人的剩餘特休時數。
- 維持內容與附件防線：跨使用者審核只能單獨更新 `status`，不可混入 `reason`、`type`、時間、時數、`userId` 或 `attachments`；內容與附件編輯仍限 admin 或 pending owner。

### 重構
- 將 request 與 journey event 附件上傳 session 的回滾、cleanup 與 error code 判斷收斂至共用 helper，並強化個別附件失敗時的 sessionId、attachmentId 與 errorCode 可觀測性。
- 以 discriminated union 表達附件批次的 `sessionId` 契約，避免空批次與已上傳批次在執行期被污染或誤用。
- 縮小 journey event service 內重複的附件清理流程，保留 request／journey domain 差異於 adapter 邊界。

### 文件
- 更新 README、attendance 權限規格與實作計畫，補充一般 user 審核所有 attendance、AnnualLeave 特休連動、薪酬資料檔位置，以及 `npm run test:attendance-rules`／`npm run test:journey-integration` 驗證方式。
- 補充 user journey quickstart 的整合測試、CI 門禁與最新複審修正紀錄，對齊實際 `karma.journey-integration.conf.cjs` 與 Firestore Rules 載入方式。

### 測試
- 擴充 attendance Firestore Rules emulator matrix，覆蓋一般 user 審核他人申請、禁止混合欄位更新、AnnualLeave 餘額連動與非法餘額調整拒絕。
- 新增 user journey Angular + Firestore Emulator 整合測試，驗證目標使用者查詢隔離、跨來源分頁合併、同時間排序與報告嵌入入口。
- 補強 journey timeline 與 attachment session 單元測試，涵蓋循序回滾、cleanup 補償、error code 共用邏輯、空批次 frozen singleton 與報告嵌入回歸。

### CI
- 新增 GitHub Actions CI workflow，於 pull request 與 main push 執行 spec typecheck、headless Karma、production build、journey rules 與 journey integration 測試。
- 鎖定 Firebase CLI／啟用 `FIREBASE_CLI_EXPERIMENTS=webframeworks`，並調整 Karma launcher、reporters/files/plugins 合併與 integration `failOnEmptyTestSuite`，避免測試門禁靜默略過。

## [4.0.0] - 2026-06-26

本版為主版本升級（major），整合「使用者歷程時間軸」新模組與既有附件治理、補助共用池調整，
並包含 `attendanceLogs` 權限收斂等 **Breaking security change**；部署前請詳閱「安全」一節。

### 新增
- 新增「使用者歷程時間軸」模組（`specs/006-user-journey-timeline`）：
  - 合併非餐費補助申請與 Admin 建立的 `userJourneyEvents`，依業務日期由近到遠分頁呈現，支援載入更多、空狀態與錯誤狀態。
  - 嵌入「我的職場屬性報告」與 Admin「編輯使用者」的職場屬性報告 Tab；個人頁為唯讀，Admin 入口可新增、更新與刪除事件。
  - 事件支援 0–5 個附件、畫面內預覽，並沿用既有附件 metadata 契約與 upload session／cleanup queue 治理。
  - 左右交替卡片、依日期差距拉開垂直距離、穩定隨機色碼，並為筆電補助、健康檢查、訓練課程、AI 工具與旅遊補助提供不同 icon。
- 新增 `tools/seed-salary-summary-events.js`：一次性依各年度 Bonus_Report 計算每人「N 個月本薪」（N = 12 + 該年度獎金發放比例總和），於各使用者時間軸建立「年度總薪酬統計」事件。採內嵌已驗證靜態數據表、確定性 doc id 冪等、預設 dry-run，並以 `--actor=<adminUid>`（須為 admin）作為建立者與稽核 actor。
- 新增 `tools/seed-salary-adjustment-events.js`：一次性依 `salary.xlsx` 逐月本薪矩陣偵測每次本薪變動，於時間軸建立「薪資調整核定」事件，調幅為 `(新−舊)/舊`（兩位小數）。同採內嵌靜態表、冪等與 dry-run／`--apply` 流程。
- Attendance 與 subsidy 申請支援選填附件：
  - 每筆申請最多 5 個檔案，每檔最多 3 MiB。
  - 支援 PDF、JPEG、PNG、WebP，並於 client 驗證副檔名、MIME 與 magic bytes。
  - 新增／編輯表單及審核狀態 dialog 可直接預覽圖片與 PDF。
- 新增附件 upload session、cleanup queue 與預設 dry-run 的孤兒檔稽核工具，確保實體檔皆可追溯至申請、上傳工作階段或清理工作。

### 變更
- Training 與 AI Tool 額度改為單一週年制年度池：
  - 共用總額維持 24,000。
  - 移除 AI Tool 10,000 個別子上限；任一類型皆可使用全部共用剩餘額度。
  - 個人資料「補助上限」改為只顯示一張「Training + AI Tool」卡片，保留雙色堆疊呈現兩類使用量。
  - 共用剩餘額度統一為 `max(0, 24,000 − Training 已核准金額 − AI Tool 已核准金額)`。
- Pending 申請的附件可由申請人管理；管理員可在既有可開啟的表單中管理任意狀態附件。替換流程先上傳新檔再移除舊檔，上傳或 transaction 失敗時保留原附件。

### 修復
- Subsidy 申請儲存失敗時保留 dialog 與使用者已選資料，改在表單內顯示錯誤，不再以「建立失敗」結果直接關閉 dialog。

### 安全
- 新增 `userJourneyEvents`、`userJourneyEventAudits`、journey event 附件 session／cleanup 規則與索引：事件與附件可由所有已登入者讀取，但新增、更新、刪除與附件寫入 session 僅允許 `users/{uid}.role == admin`；audit 文件 create-only、不可更新或刪除，create／update 與 delete 各自綁定不可重用的 audit ID。
- **Breaking security change**：收斂 `attendanceLogs` 的更新權限（GitHub issue #22／#34）。任意已登入使用者可變更任意 attendance 的 `status`（核准／拒絕／退回待審），且 AnnualLeave 審核可在同一 transaction 連動調整申請人的剩餘特休時數；但跨使用者內容欄位（`reason`、`type`、時間、時數等）、`userId` 與附件更新仍只允許 admin 或「pending 狀態下的申請人本人」。若有 kiosk 或外部整合曾以非 owner／非 admin 身分修改他人 attendance 內容欄位，部署前必須改用 admin 或申請人本人帳號。詳見 `specs/007-attendance-permission-hardening/`。
- **Breaking security change**：`attendanceLogs` 的讀取、建立與更新由匿名可存取收斂為至少需要 Firebase Authentication 登入；若有 kiosk 或外部整合曾依賴匿名寫入，部署前必須改用已登入流程。
- 新增 Firestore／Storage Rules 附件權限矩陣：登入者可預覽、owner 僅能修改自己的 pending 申請、admin 可代辦；未登入、Storage list、同路徑 overwrite、缺少 actor 的 cleanup queue 刪除授權及未搭配 parent removal 的 queue create 均拒絕。
- Storage attachment path 採 create-only，正式 bucket CORS 僅允許 Firebase Hosting origins 與本機 `http://localhost:4200` 的 `GET`／`HEAD`。
- 附件新增與刪除 audit trail 記錄實際 `uploadedBy`／`actionBy`，歷程不保存 download URL 或 Storage path。
- 純附件編輯僅寫入「新增附件」／「刪除附件」稽核，不再額外產生內容為空的一般「更新」紀錄。
- 編輯儲存會在上傳前再次阻擋明顯超過五檔的選擇；upload session 對既有申請必須匹配 parent owner，且一般申請人只能對 pending parent 建立。

### 測試
- 新增共用池純計算單元測試，涵蓋一般使用、AI Tool 超過舊 10,000 門檻、用盡 24,000 與既有資料超額等情境。
- 補充服務整合測試，確認回傳結果只包含一張共用池卡片。
- 新增附件格式、3 MiB 邊界、五檔替換、預覽清理與重試競態防護、owner/admin UI、audit 顯示、孤兒分類與 Emulator Rules 測試；完整 Angular 測試共 222 項通過。
- 新增 journey-timeline 服務與元件測試，並新增 journey event emulator 測試腳本與 `npm run test:journey-rules`，覆蓋 authenticated cross-user read、非 Admin 寫入拒絕、Admin CRUD、audit 原子性、Admin-only 附件 session 與 Storage 附件讀取限制。

### 維護
- AI Tool 不再建立假的個別 `annualLimit` 設定，統計結果直接併入共用池。
- 補助額度模板改用 `SubsidyType` enum，移除類型判斷魔法數字。
- 附件列表沿用 parent request query，不增加列表查詢；Blob 下載限制 3 MiB 並使用 private cache。

### 文件
- 新增 `specs/004-training-ai-shared-pool` 產品規格與實作計畫，並同步 README 與程式註解。
- 本節規則取代 3.0.8 與更早版本記載的 AI Tool 10,000 個別上限；歷史段落保留原版本行為紀錄。
- 新增 `specs/005-request-attachments` 規格、資料模型、Rules／CORS 契約、快速驗證與任務紀錄，並同步 README 的附件操作與部署說明。
- 新增 `specs/006-user-journey-timeline` 規格、計畫、資料模型、契約、任務與 quickstart，並同步 README 的使用者歷程時間軸與一次性資料腳本說明。

## [3.1.0] - 2026-06-18

### 新增
- 評量考核的指派管理新增「隨機快選」：
  - 一次為週期內所有在職且非管理員使用者產生可編輯的指派預覽，確認後才寫入 Firestore。
  - 排除自評，每位受評者最多安排 10 位評核者，並依「足額、負載平均、同職稱優先」產生結果。
  - 支援重新隨機、手動更換評核者、候選人不足提示與已完成指派鎖定。
- 新增隨機快選的服務、元件、整合測試與 Firestore Security Rules 測試，涵蓋預覽、交易式儲存、重複指派防護及截止日限制。

### 修復
- 強化 Firebase Storage 頭像流程：
  - 使用者離職時會清理頭像，並補齊服務層測試。
  - 修正個人資料表單與頭像上傳間的競態條件，避免較早完成的非同步操作覆寫較新的狀態。
  - 補強頭像 URL、Storage 刪除與失敗回復等測試斷言。
- 隨機快選儲存改採交易式建立，避免併發操作造成重複指派或覆寫既有狀態。

### 文件
- 更新 README 的評核指派流程與管理者職責，補充隨機快選預覽規則。
- 將本地開發先決條件更新為 Node.js 20.19+ 與 npm 10+，對齊 Angular 20 工具鏈。
- 同步評量考核規格、實作計畫、快速開始、介面契約與任務清單。

## [3.0.20] - 2026-06-18

### 變更
- 使用者頭像上傳由 Cloudinary 全面移植至 Firebase Storage：
  - 頭像改存確定性路徑 `avatars/{uid}/avatar.webp`，新圖覆寫舊圖，先天不產生孤兒檔。
  - 上傳前以 Canvas 將圖片縮至 ≤512px 並壓縮為 webp，帶一週快取，降低儲存與下載成本。
  - 使用者個人資料頁改以檔案選取上傳取代 Cloudinary widget，並加上傳中狀態。

### 安全
- 新增 `storage.rules`：頭像僅登入者可讀、本人或 admin 可寫／刪、限圖片且 < 1MB。
- 升級 `@angular/*` 至 20.3.25（`^20` 範圍內），修補框架層 XSS／DoS 安全通報。
- 相依漏洞由 62 降至 11：移除 `firebase-admin` devDependency（搬遷／稽核工具改為按需臨時安裝），其餘以非破壞性 `npm audit fix` 修補。剩餘 11 項皆為建置／開發伺服器工具（vite、esbuild、webpack-dev-server 等），不進線上 bundle；其修補需等待 Angular 工具鏈大版升級，不得以 `npm audit fix --force`（會將工具鏈降至 Angular 8）處理。

### 移除
- 移除 Cloudinary widget script、`cloudinary` 與 `dotenv` 依賴。
- 移除系統設定（`systemConfig/license`）的 `cloudinaryCloudName` / `cloudinaryUploadPreset` 欄位與對應 UI。
- 刪除 `tools/cloudinary-cleanup.js`。

### 新增
- `tools/migrate-avatars-to-storage.js`：一次性將在職者頭像由 Cloudinary 搬遷至 Storage（已離職者跳過）。
- `tools/storage-orphan-audit.js`：Storage 孤兒檔稽核安全網。
- `StorageService`、`image-resize` 工具與對應單元測試（共 12 項）。

### 文件
- 更新 README 遺留注意事項、CLAUDE.md 遺留項目提醒、憲章 Sync Impact TODO。
- 新增 `specs/003-cloudinary-to-storage/plan.md` 實作計畫。

## [3.0.19] - 2026-06-15

### 變更
- 將 `users` 集合作為使用者在職狀態的唯一資料來源：
  - 未設定 `exitDate` 的使用者視為目前在職。
  - 註冊時改由 `users` 集合即時計算在職人數，再與 `systemConfig/license.maxUsers` 比較。
  - 更新使用者離職日時只修改使用者文件，不再增減 License 計數器。
- 系統設定畫面保留唯讀「目前在職人數」，內容由 `users` 集合即時計算。

### 資料模型
- `systemConfig/license` 不再建立或維護 `currentUsers`。
- 應用程式啟動時若偵測到既有 `currentUsers` 欄位，會自動將其移除。
- `License` TypeScript 介面同步移除 `currentUsers`。

### 修復
- 消除重複更新已離職使用者造成重複扣減、清除離職日未加回，以及計數器可能成為負數或與使用者資料不一致的風險。

### 文件
- 更新 README 使用者資料模型說明，以及系統設定畫面的程式註解與提示文字。
- 確認 `specs/002-peer-evaluation` 對在職使用者的定義仍為 `exitDate` 未設定，與本次實作一致，無需修改。

## [3.0.18] - 2026-06-10

### 變更
- 受評者報告（`/evaluation/my-report`）與管理者嵌入報告（`UserProfile` 內）的「整體評語」呈現改版：
  - 移除跑馬燈與點擊彈窗行為
  - 改為固定高度可捲動卡片區塊，同步顯示「整體評語（overallComments）」與「具體回饋（feedbackInsights）」
  - 區塊在未 hover 時自動慢速捲動，hover 時暫停，提升長內容閱讀體驗
- 管理者「評核總覽」的「重新結算加總平均分數」流程擴充：
  - 除了回填 `rawAttributes` / `rawTotalScore`，也會同步回填 `feedbackInsights`
  - 用於補齊舊週期資料缺少 `feedbackInsights` 的情境

### 清理
- 刪除不再使用的 `MarqueeCommentsComponent`（含舊跑馬燈/彈窗樣式與互動邏輯）
- 更新相關程式註解，移除跑馬燈舊描述

### 文件
- 更新 `README.md` 評量考核系統流程與角色說明，將「跑馬燈」改為「整體評語與具體回饋滾動區」
- 更新規格與操作文件：
  - `specs/002-peer-evaluation/spec.md`
  - `specs/002-peer-evaluation/quickstart.md`
  - `specs/002-peer-evaluation/contracts/angular-interfaces.md`

## [3.0.17] - 2026-06-04

### 變更
- 管理者評核總覽新增職業原型重算能力：
  - 可重算整個考核週期所有受評者的職業原型
  - 可在受評者卡片展開區僅重算單一受評者職業原型
  - 展開區顯示「最近一次重算時間」，若無資料則顯示「尚未重算」
- 職業原型判定補上 fallback：當「前兩高屬性組合」未命中對照表時，改以最高屬性搭配其可映射且分數最高的屬性判定（同分時依排序先後）

### 測試
- 補充並通過 `EvaluationCycleService` 單元測試：
  - `recalculateCareerArchetypeForEvaluatee(cycleId, evaluateeUid)` 成功/無表單/無快照分支
- 補充並通過 `ZScoreCalculatorService` 單元測試：
  - 前兩高組合未命中時的 fallback 判定案例

### 文件
- 同步修正程式註解與規格文件，確保與實作一致：
  - `README.md`：職業原型對照從「單屬性最高」更新為「雙屬性組合 + fallback」，並補充管理者重算操作
  - `specs/002-peer-evaluation/spec.md`：驗收情境補充 fallback 行為
  - `specs/002-peer-evaluation/職場屬性評鑑規格.md`：補充未命中對照表 fallback 規則
  - `specs/002-peer-evaluation/contracts/angular-interfaces.md`：同步新 API 與方法簽名

## [3.0.16] - 2026-06-04

### 變更
- 評核者「我的考評任務」卡片補齊受評者資訊顯示：`name`、`jobTitle`、`jobRank`。
- 「已填寫」分頁任務清單調整為依 `completedAt` 由新到舊（DESC）排序，優先呈現最新完成項目。
- 「填寫考評表單」頁面標題區新增被考評對象資訊顯示（`name` / `jobTitle` / `jobRank`）。

### 修復
- 受評者資料缺漏時加入一致 fallback 文案，避免卡片顯示空白：
  - `name` → `未知用戶`
  - `jobTitle` → `職稱未設定`
  - `jobRank` → `職等未設定`

### 文件
- 同步更新程式碼註解與規格文件，補充任務清單欄位顯示與排序規則：
  - `src/app/evaluation/pages/evaluation-tasks/evaluation-tasks.component.ts`
  - `src/app/evaluation/pages/evaluation-form/evaluation-form.component.ts`
  - `specs/002-peer-evaluation/spec.md`
  - `README.md`

### 關聯議題
- Closes [#12](https://github.com/NOAHXDM/NGEip/issues/12)

## [3.0.15] - 2026-06-02

### 修復
- 修正考評快照「有效評核人數」與「整體評語」數量不一致（評語多於評核人數）的問題：
  - 根因：`overallComments` 以 `arrayUnion` 只增不減，評核者於截止日前改寫整體評語時，新評語被追加為不同字串、舊評語從未移除，留下孤兒字串使評語數虛增；而 `validEvaluatorCount`（=實際表單數）維持正確，造成兩者漂移。
  - 編輯分支：評語改寫時於主批次提交後，另以獨立 batch `arrayRemove` 移除該評核者先前的舊評語，消除預覽期殘留。採「先加後刪」順序，即使清理失敗也僅退回原行為、不會遺失評語。
  - 結束並發布：`overallComments` 改由該受評者的所有考評表重新彙整，與 `validEvaluatorCount` 同源於 `evaluateeForms`，保證 `overallComments.length === validEvaluatorCount`，並過濾空白評語。

### 文件
- 同步更新規格與設計文件：`specs/002-peer-evaluation/data-model.md`（`overallComments` 欄位語意與查詢模式）、`plan.md`（preview 提交與 final 發布的評語維護機制），以及 `README.md`（結束並發布步驟說明評語與評核人數一致性）。

### 備註
- 因 Firestore 不允許在同一次寫入對同一欄位同時套用 `arrayUnion` 與 `arrayRemove`，編輯改寫的清理刻意拆為獨立的後續 commit。
- 匿名 `string[]` 設計刻意保留（避免以 `evaluatorUid` 為 key 而讓受評者反推評核者身份）。

## [3.0.14] - 2026-05-30

### 修復
- 出勤統計結算月份 quick pick 選項改為最多 12 個（含「本期」）：
  - 歷史月份選項最多保留最近 11 個。
  - 「本期（CURRENT）」固定保留，避免操作區過長。
- 修正用戶偏好回復邏輯：
  - 若使用者先前儲存的 `statQuickPickOption` 不在目前可選月份中，系統會自動 fallback 至「本期（CURRENT）」。
  - fallback 後同步更新 client preference，避免重整後持續落在無效選項。

### 文件
- 檢查現有 README 與規格文件，未發現與本次「出勤統計月份 quick pick 上限 / 無效選項 fallback」行為衝突的敘述；本次以變更日誌作為行為更新依據。

## [3.0.13] - 2026-05-29

### 變更
- 評核者在「我的考評任務」的「已填寫」分頁，截止日前可再次進入並編輯已提交考評表。
- 考評表單頁面新增已提交編輯模式：
  - `completed` 且未截止：可更新既有提交內容。
  - 已截止：維持唯讀，不允許修改。

### 安全
- 更新 Firestore Security Rules：允許評核者在截止日前更新自己提交的 `evaluationForms`，並限制不可更改 `evaluatorUid`、`evaluateeUid`、`cycleId`、`assignmentId`、`anomalyFlags`。

### 文件
- 同步更新 `specs/002-peer-evaluation/spec.md`、`specs/002-peer-evaluation/plan.md`、`specs/002-peer-evaluation/tasks.md`、`specs/002-peer-evaluation/data-model.md` 與 `README.md`，使「截止日前可編輯、截止後鎖定」規則一致。

## [3.0.12] - 2026-05-19

### 修復
- 請假相關下拉選單同步套用「離職超過兩個月不顯示」規則：
  - 申請人下拉選單選項
  - 代理人下拉選單選項
  - 申請人篩選下拉選單選項
- 抽出共用過濾邏輯至 `UserService`：
  - 新增 `getUsersWithinExitWindow(referenceDate, months)`
  - 新增 `filterUsersWithinExitWindow(users, referenceDate, months)`
- 出勤統計改為呼叫 `UserService.filterUsersWithinExitWindow(...)`，避免規則重複散落

## [3.0.11] - 2026-05-01

### 修復
- 出勤統計結算表格過濾離職兩個月以上的使用者：
  - 顯示 CURRENT（本期）資料時，離職日距今超過兩個月的使用者不計入統計
  - 顯示歷史月份（含尚未結算的 fallback 計算）時，以該月份結束日為基準，離職日早於兩個月前的使用者不計入統計
  - 執行「結算」操作時同樣套用此過濾，確保寫入 Firestore 的統計資料不包含已離職超過兩個月的使用者
- 修改範圍：`AttendanceStatsService.calcuateAttendanceStatsMonthly`，在 `users.map` 前新增 `activeUsers` 過濾條件，以 `user.exitDate` 的 `Timestamp.toDate()` 與 `subMonths(referenceDate, 2)` 比較

## [3.0.10] - 2026-03-25

### 修復
- 健檢補助進度條「已使用」改為回調近兩年內的核准紀錄：
  - 因累計上限 12,000 = 2 年份額度（6,000 × 2），兩年窗口內的使用量即為對當前水桶餘額的有效消耗
  - `usedAmount` 改為篩選 `applicationDate >= 兩年前` 的核准申請加總，不再使用終身累計
- 進度條公式改為 `usedAmount / (usedAmount + availableAmount)`：
  - 分母 = 近兩年已使用 + 水桶可用餘額 ≤ 12,000，語義直觀
- 同步更新 `getUserSubsidyLimitStatus` 與 `SubsidyLimitDetail` 的 JSDoc

### 範例
- 到職日 2020-09-01，2025-09-02 申請 12,000：
  - 當下（2026-03-25）：usedAmount = 12,000（近2年）、availableAmount = 0 → 進度 100%
  - 2026-09-01 滿 6 年後：usedAmount = 12,000（近2年）、availableAmount = 6,000 → 進度 67%
  - 2027-09-02 申請過期出窗口：usedAmount = 0、availableAmount = 12,000 → 進度 0%

## [3.0.9] - 2026-03-25

### 修復
- 健檢補助額度計算邏輯修正為「水桶模型」，修復超額未拋棄的問題：
  - 舊邏輯：`available = min(completedYears × 6,000 − lifetimeUsed, 12,000)`，未考慮歷年未使用額度超過上限應拋棄，導致已用完額度後仍顯示有可用餘額
  - 新邏輯：逐年模擬——每到職日週年加 6,000，餘額超過 12,000 即拋棄超出部分，再依申請時間順序扣除使用量
  - 新增 `calculateHealthCheckBalance()` 方法實作水桶模型
- 健檢補助進度條改以固定上限 12,000 為滿格基準：
  - `totalLimit` 固定為 `maxAvailable`（12,000），不再是浮動的 `usedAmount + availableAmount`
  - 進度條公式：`usedAmount / totalLimit`
  - 文字顯示三項：「已使用 / 可用餘額 / 累計上限」
  - 底部附註：「已使用 X%（每滿一年 +6,000，上限 12,000）」
- 同步更新 `getUserSubsidyLimitStatus` 與 `SubsidyLimitDetail` 的 JSDoc，補充 HealthCheck 水桶模型語義

### 範例
- 到職日 2020-09-01：
  - Year 1（2021-09-01）：餘額 0 + 6,000 = 6,000
  - Year 2（2022-09-01）：餘額 6,000 + 6,000 = 12,000
  - Year 3（2023-09-01）：餘額 min(12,000 + 6,000, 12,000) = 12,000（超出 6,000 拋棄）
  - 2025-09-02 申請 12,000 → 餘額 0，可用額度 0
  - Year 6（2026-09-01）：餘額 0 + 6,000 = 6,000

## [3.0.8] - 2026-03-25

### 修復
- Training 與 AITool 補助額度計算區間由曆年制改為到職日週年制（startDate ~ 滿週年），與其他補助一致
- Training + AITool 聯合上限邏輯重寫：
  - Training 進度條：已使用 = Training 用量 + AITool 用量（合計），總額 24,000
  - AITool 進度條：總額 = min(10,000, 24,000 − Training 單獨用量)，Training 使用會擠壓 AITool 可用額度
  - Training 進度條改為堆疊雙色Bar（藍色 Training / 橘色 AI Tool），附圖例標示
- `SubsidyStatsService.getUserSubsidyStatsByType` / `getUserAllSubsidyStats` 新增 `dateRange` 參數，支援以到職日週年日期範圍查詢核准補助（筆電補助仍使用曆年回溯 3 年）
- `SubsidyLimitDetail` 介面新增 `aiToolUsedAmount`、`trainingOnlyUsedAmount` 欄位供 UI 堆疊進度條分色

### 範例
- 到職日 2024-06-01，週年期間 2025-06-01 ~ 2026-05-31：
  - 申請 AITool 8,000 + Training 4,000 → Training Bar 已用 12,000 可用 12,000 總額 24,000；AITool Bar 已用 8,000 可用 2,000 總額 10,000
  - 申請 AITool 2,000 + Training 20,000 → Training Bar 已用 22,000 可用 2,000 總額 24,000；AITool Bar 已用 2,000 可用 2,000 總額 4,000

## [3.0.7] - 2026-03-24

### 修復
- 修正健檢補助進度條在終身累計制下顯示錯誤的問題：
  - 舊邏輯：進度條使用 `usedAmount / totalLimit`，但終身累計制下 `usedAmount + availableAmount ≠ totalLimit`，導致百分比與實際可用額度不一致
  - 新邏輯：健檢補助進度條改為 `usedAmount / (usedAmount + availableAmount)`，正確反映已使用與剩餘可用的比例
  - 移除「總額」標籤，僅顯示「已使用」與「可用」，避免終身累計制下三個數字語義混淆
- 健檢補助獨立為專屬顯示區塊（`subsidy.type === 2`），與其他補助的進度條計算邏輯分離

## [3.0.6] - 2026-03-24

### 變更
- 健檢補助（Health Check）額度計算邏輯從「年度 carry-over 制」改為「年資累進終身累計制」：
  - 舊邏輯：年度固定額度 6,000，前一年未用完的餘額可結轉至當年，最多累積 12,000
  - 新邏輯：從到職日起算，每滿一年增加 6,000 可用額度，剩餘可用額度上限為 12,000
  - 已使用金額改為查詢歷年所有已核准的健檢補助總額（終身累計），不再僅計算當期
  - 年資計算改用 `differenceInYears`（基於日曆日期），取代原本的 `differenceInDays / 365.25`
- 移除健檢補助的前一年統計查詢（`previousYearStats$`），改為全時間查詢，減少 Firestore 讀取次數

### 範例
- 到職日 2024-03-24：
  - 2025-03-24 滿 1 年 → 額度 6,000
  - 2025-05-01 申請 5,000 → 剩餘 1,000
  - 2026-03-24 滿 2 年 → 累計額度 12,000，已用 5,000，剩餘 7,000
  - 2027-03-24 滿 3 年 → 累計額度 18,000，已用 5,000，剩餘 min(13,000, 12,000) = 12,000

## [3.0.5] - 2026-03-20

### 文件
- 同步規格文件與程式碼邏輯，修正 6 處衝突：JSDoc `validEvaluatorCount` 門檻（< 3 → < 5, FR-015）、新增 `getSnapshotsByUserId` 介面、新增 `UserAttributeReportEmbedComponent` 契約、Firestore 寫入成本（3 → 4 writes）、`plan.md` 補充 rawAttributes/rawTotalScore 更新說明與元件結構（5 → 6 components）

## [3.0.4] - 2026-03-19

### 修復
- 修正跑馬燈評語元件（`MarqueeCommentsComponent`）滾動速率異常問題：將 `marquee-track` 的 `display: flex` 改為 `display: inline-flex`，使元素寬度由文字內容撐開，恢復恆定 120px/s 滾動速率
- 修正評核人數不足警示門檻（FR-015）：`attribute-report` 與 `user-attribute-report-embed` 兩個元件由 `validEvaluatorCount < 3` 改為 `< 5`，與功能規格一致
- 優化補助類型（subsidy type）標籤中文顯示文字，提升可讀性

### 文件
- 更新 README.md 評量考核系統說明文件
- 同步規格文件衝突修正：`tasks.md` 索引描述（userId+cycleId DESC → userId+computedAt DESC）、`angular-interfaces.md` 跑馬燈契約更新、`plan.md` 跑馬燈設計章節更新

## [3.0.3] - 2026-03-18

### 新增
- 評核題目新增行為觀察 hint 說明，協助評核者理解各題目的觀察重點

### 修復
- 修正評核者提交表單時 `userAttributeSnapshots` preview 快照缺少 `computedAt` 欄位，導致 `getMySnapshots()` 回傳空陣列的問題

### 變更
- 移除評鑑屬性報告頁面與嵌入式元件中的 ⚠️ 警告符號，簡化預覽狀態通知的視覺表達

## [3.0.2] - 2026-03-18

### 新增
- 指派管理視窗排除已離職使用者；使用者清單欄位標頭中文化

### 修復
- 修正考評表單評語字數驗證邏輯，與 Firestore Security Rules 保持一致

## [3.0.1] - 2026-03-17

### 修復
- 修正考評表單提交時 `feedbacks` 欄位含 `undefined` 值導致 Firestore SDK 拋出 TypeError 的問題
- 修正自我評核情境下 Firestore Security Rules 拒絕 batch 寫入的問題；service 層加入提前偵測並拋出明確錯誤訊息
- 修復評核總覽管理員頁面（`/evaluation/admin/overview`）`attributes` / `totalScore` 為 `undefined` 時呼叫 `.toFixed()` 導致渲染崩潰的問題
- 更新 Firestore Security Rules：允許一般使用者在 batch 寫入中遞增 `completedAssignments`；`userAttributeSnapshots` create rule 補上 `status:preview` 驗證

### 變更
- 導覽列調整：「使用者」按鈕移至桌面版常駐區，所有人均可存取，管理員專屬選單移除重複項目
- 加班優先順序設定區塊標題文字修正

## [3.0.0] - 2026-03-17

### 新增
- 實作同儕互評模組（#002）：支援員工間互相評核，包含問卷填寫、評分彙整與報表檢視
- 使用者個人檔案新增「屬性報告」（Attribute Report）Tab，供管理員檢視員工互評職場屬性分析
- 管理員可從使用者卡片直接進入屬性報告頁面

### 變更
- 完整國際化（i18n）至繁體中文，修復相關 build 問題
- 重整導航選單結構，新增手機版響應式顯示支援
- 考核週期排序改為依 `computedAt` 倒序排列，最新結果優先顯示

### 修復
- 修正評核表單問卷屬性對應關係
- 修正 my-report 頁面 `totalScore` 與 `attributes` 欄位 undefined 導致 `toFixed` 崩潰的問題

### 內部
- 建立同儕互評系統完整規格（spec.md）與實作計畫（plan.md）
- 移除補助申請原始資料與資料移轉工具（已完成遷移）

## [2.2.4] - 2026-03-10

### 修復
- 修復出勤統計頁面選擇尚未結算的月份時，顯示空白資料的問題（#11）
- 未結算月份現在改為動態計算該月已核准（Approved）的出勤時數，行為與 CURRENT 模式相同
- 統計頁面在無結算資料時（含 CURRENT）改顯示「Statistics not yet settled」提示，取代原本空白狀態

### 技術改進
- `AttendanceStatsService` 新增 `getAttendanceStatsTemporaryForMonth(yearMonth)` 公開方法，支援針對指定月份動態計算統計
- `AttendanceStatsComponent` 非 CURRENT 選項改用 `switchMap`，Firestore 無結算資料時自動 fallback 動態計算

## [2.2.3] - 2026-01-27

### 新增
- 午餐補助日報表新增「Import without limit」按鈕，支援匯入原始金額而不受 $150 限制
- 餐費匯入功能現在可選擇是否套用金額上限

### 變更
- 優化餐費匯入介面，提供兩種匯入模式：
  - Import：套用 $150 上限（原有功能）
  - Import without limit：不套用上限，直接匯入表格原始金額

## [2.2.2] - 2026-01-16

### 變更
- 移除補助申請遷移腳本中的冗餘欄位 `installmentCount` 和 `totalMonthlyAmount`
- 更新遷移文件說明，移除已廢棄的欄位引用
- 補助統計資訊現在完全從 `installments` 子集合動態計算，避免資料不一致

### 技術改進
- 簡化 `subsidyApplications` 文件結構，減少資料冗餘
- 統一資料來源：分期數和總金額統一從 `installments` 子集合計算

## [2.2.1] - 2025-12-28

### 重構
- 升級至 Angular 20 控制流語法
- 將 user-profile 元件的 `*ngIf` 改為 `@if` 語法
- 移除未使用的 NgIf 匯入
- 消除 NG8113 編譯警告

## [2.2.0] - 2025-12-28

### 新增
- 使用者個人檔案新增「補助額度」（Subsidy Limit）Tab，顯示員工補助使用情況
- 基於到職日週年計算補助額度（例如：到職日 2024/3/15，期間為 2024/3/15 - 2025/3/14）
- 補助申請資格自動判斷：
  - 試用期（90 天）檢查
  - 滿一年檢查
  - 額度用完自動標記為不可申請
- 五種補助類型完整支援：
  - 進修課程補助（Training）：試用期後可申請，年度上限 24,000
  - AI 工具補助（AI Tool）：試用期後可申請，年度上限 10,000
  - 健檢補助（Health Check）：滿一年可申請，年度上限 6,000，可累積最多 12,000
  - 筆電補助（Laptop）：滿一年可申請，年度上限 54,000
  - 旅遊補助（Travel）：滿一年可申請，年度上限 15,000
- 筆電補助特殊處理：
  - 顯示分期領取進度（已領取 X/36 期）
  - 前一次筆電補助必須領完 36 期才能再次申請
  - 顯示已領取金額與核准金額
- 健檢補助累積邏輯：前一年未用完的額度可累積至當年，最多累積至 12,000
- 進修+AI 工具聯合限制：兩者合計上限 24,000，AI 工具獨立上限 10,000
- 補助額度 Tab 內容可垂直捲動，期間資訊固定在頂部（sticky）

### 變更
- User Profile Dialog 新增高度限制（maxHeight: 90vh），解決內容過長無法捲動的問題
- 補助額度 Tab 所有介面文字改為英文，提升國際化支援
- 補助額度檢查邏輯：額度用完或超過時自動顯示「Quota exceeded」

### 技術改進
- 新增 `SubsidyLimitService` 服務，封裝補助額度計算邏輯
- 實作到職日週年期間計算功能
- 實作筆電分期狀態查詢功能
- 優化補助額度 UI/UX，包含進度條視覺化和資格狀態標籤

## [2.1.0] - 2025-12-27

### 新增
- 出勤服務新增 `actionBy` 參數，用於記錄建立與更新操作的執行者

### 變更
- 升級 Angular 框架至 v20 版本
- 重構補助統計排行榜，改為 Dialog 彈窗展示方式
- 調整午餐補助匯入邏輯以適應新版 Excel 格式

### 修復
- 修復 Angular v20 升級後的相容性問題

## [2.0.0] - 2025-12-23

### 新增

#### 補助管理系統
- 員工補助申請系統（第一階段與第二階段）
- 餐費補助系統（第三階段）
- 多種補助類型支援（培訓課程、筆電、餐費等）
- 補助申請審批工作流程
- 筆電分期記錄管理，支援自訂金額輸入
- 全面的補助統計功能（使用者級別與系統級別分析）
- Google Sheets 匯入功能，用於餐費補助記錄
- 補助資料遷移工具（支援開發與正式環境）
- Firestore 索引優化，提升補助申請與使用者餐費統計查詢效能

#### 開發者工具與文件
- 新增 `CLAUDE.md` 為 Claude Code 提供專案指引
- 新增 GitHub Actions 工作流程：
  - Claude PR Assistant workflow
  - Claude Code Review workflow

### 變更
- 更新補助申請計畫，移除過時的系統配置章節
- 更新補助申請詳細資訊，反映培訓課程 50% 資助政策
- 更新補助申請計畫，使用修訂版 Excel 檔案

### 改進
- 在使用者列表中隱藏已離職員工的聯絡資訊和生日
- 基於實際分期金額實作筆電補助統計
- 重構程式碼結構以提高可讀性和可維護性

### 修復
- 更新 `firebase.local.json` 中的託管來源路徑

### 移除
- 移除過時的補助申請 Excel 檔案

## [1.0.0] - 2024-12-15

### 新增

#### 使用者管理
- 使用者註冊與認證功能
- 基於角色的存取控制（管理員/一般使用者）
- 使用者個人資料管理
- 使用者列表顯示與篩選
- Cloudinary 整合用於頭像上傳
- 支援 Google 帳戶登入
- 離職員工視覺化指示器（LineThroughDirective）

#### 出勤管理
- 出勤記錄建立與追蹤
- 狀態管理（待審核/已核准/已拒絕）
- 多種出勤類型支援
- 出勤統計與報表功能
- 基於日期的動態篩選（每日、每週、每月、自訂範圍）
- 申請人篩選對話框
- 出勤歷史記錄與稽核軌跡
- 出勤統計匯出為 CSV 格式
- Firestore 索引優化，提升出勤查詢效能

#### 特休管理
- 基於服務年資計算特休假
- 特休餘額追蹤
- 特休交易歷史記錄
- 特休結算功能
- 可配置的請假政策（台灣勞基法）

#### 系統配置
- 授權管理（最大使用者數與當前使用者數）
- 請假政策配置
- 系統偏好設定（初始結算年度、加班優先順序）
- Cloudinary 配置（cloud name、upload preset）
- 時區選擇與處理
- 自訂日期範圍選項

#### Firebase 整合
- Firebase Authentication 整合
- Firestore 資料庫整合
- Firebase Hosting 部署
- Firebase 模擬器支援（本地開發）
- 環境特定配置（本地與正式環境）
- Firestore 安全規則（基於角色的權限控制）

#### 使用者介面
- 響應式設計（Angular Material + Bootstrap 5）
- 深色模式支援
- 工具列導航與使用者選單
- 卡片式佈局顯示使用者資訊
- 浮動操作按鈕
- 客製化 Snackbar 通知
- 日期時間選擇器整合
- 動態表格排序與篩選

### 變更
- 從 moment.js 遷移至 date-fns 進行日期處理
- 重構為 Angular 18 standalone components
- 簡化認證與 Firestore 模擬器設定

### 技術堆疊
- Angular 18
- Firebase (Auth, Firestore, Hosting)
- Angular Material
- Bootstrap 5
- date-fns
- Cloudinary
- Karma/Jasmine

[4.5.1]: https://github.com/NOAHXDM/NGEip/compare/v4.5.0...v4.5.1
[4.5.0]: https://github.com/NOAHXDM/NGEip/compare/v4.4.3...v4.5.0
[4.4.3]: https://github.com/NOAHXDM/NGEip/compare/v4.4.2...v4.4.3
[4.4.2]: https://github.com/NOAHXDM/NGEip/compare/v4.4.1...v4.4.2
[4.4.1]: https://github.com/NOAHXDM/NGEip/compare/v4.4.0...v4.4.1
[4.4.0]: https://github.com/NOAHXDM/NGEip/compare/v4.3.5...v4.4.0
[4.3.5]: https://github.com/NOAHXDM/NGEip/compare/v4.3.4...v4.3.5
[4.3.4]: https://github.com/NOAHXDM/NGEip/compare/v4.3.3...v4.3.4
[4.3.3]: https://github.com/NOAHXDM/NGEip/compare/v4.3.2...v4.3.3
[4.3.2]: https://github.com/NOAHXDM/NGEip/compare/v4.3.1...v4.3.2
[4.3.1]: https://github.com/NOAHXDM/NGEip/compare/v4.3.0...v4.3.1
[4.3.0]: https://github.com/NOAHXDM/NGEip/compare/v4.2.1...v4.3.0
[4.2.1]: https://github.com/NOAHXDM/NGEip/compare/v4.2.0...v4.2.1
[4.2.0]: https://github.com/NOAHXDM/NGEip/compare/v4.1.0...v4.2.0
[4.1.0]: https://github.com/NOAHXDM/NGEip/compare/v4.0.3...v4.1.0
[4.0.3]: https://github.com/NOAHXDM/NGEip/compare/v4.0.2...v4.0.3
[4.0.2]: https://github.com/NOAHXDM/NGEip/compare/v4.0.1...v4.0.2
[4.0.1]: https://github.com/NOAHXDM/NGEip/compare/v4.0.0...v4.0.1
[4.0.0]: https://github.com/NOAHXDM/NGEip/compare/v3.1.0...v4.0.0
[3.1.0]: https://github.com/NOAHXDM/NGEip/compare/v3.0.20...v3.1.0
[3.0.20]: https://github.com/NOAHXDM/NGEip/compare/v3.0.19...v3.0.20
[2.2.4]: https://github.com/NOAHXDM/NGEip/compare/v2.2.3...v2.2.4
[2.2.3]: https://github.com/NOAHXDM/NGEip/compare/v2.2.2...v2.2.3
[2.2.2]: https://github.com/NOAHXDM/NGEip/compare/v2.2.1...v2.2.2
[2.2.1]: https://github.com/NOAHXDM/NGEip/compare/v2.2.0...v2.2.1
[2.2.0]: https://github.com/NOAHXDM/NGEip/compare/v2.1.0...v2.2.0
[2.1.0]: https://github.com/NOAHXDM/NGEip/compare/v2.0.0...v2.1.0
[2.0.0]: https://github.com/NOAHXDM/NGEip/compare/6317ec7...v2.0.0
[1.0.0]: https://github.com/NOAHXDM/NGEip/releases/tag/v1.0.0

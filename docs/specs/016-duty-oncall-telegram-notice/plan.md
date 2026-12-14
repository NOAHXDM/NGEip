---
title: "下月 On-call 班表 Telegram 通知與手機月班表精簡實作計畫"
type: plan
id: "016"
status: active
updated: 2026-12-14
related:
  - functions/src/duty-roster/
  - functions/src/jsm-weekly-report/delivery.ts
  - functions/src/index.ts
  - src/app/duty/
  - firestore.rules
---

# 下月 On-call 班表 Telegram 通知與手機月班表精簡實作計畫

**版本**：v9

需求見 [spec.md](spec.md)，設計稿見同目錄 `design.html`。本計畫沿用 [015 實作計畫](../015-monthly-duty-roster/plan.md) 的 `runMonthlySync`、月級鎖與 `dutyRosterDays` 資料，不另寫同步邏輯。

## 架構總覽

```
syncMonthlyDutyDaily（既有，00:05）   同步當月；月底前 7 日另外同步下月 ← 本期只改判斷
notifyDutyOnCallDaily（新增，09:00）
  ├─ 月底優先 → 同步下月（撞到同步進行中先等待），通過就緒檢查才首次發送
  ├─ 每日含月底 → 當月 retryPending 重新同步並補試一次
  └─ 每天 → 獨立檢查已通知月份的異動

onDutySyncStateWritten（新增，Firestore trigger）
  └─ 手動同步成功（syncedBy 為 uid）→ 對該月做異動檢查 → 有異動才重發
```

00:05 只做同步。09:00 與手動同步事件共用 `runNotify(month, mode)`；trigger adapter 不寫商業邏輯。

## 下月預同步：月底前 7 日

- 修改 `functions/src/duty-roster/month.ts` 的 `scheduledMonths(now)`：台北日期落在 `daysOfMonth(current)` 最後 7 天時，回傳 `next = addMonths(current, 1)`，否則 `next` 為 `null`。
- 單次排程最多仍同步兩個月，時間預算沿用 015（每月 120 秒，`timeoutSeconds: 300`），排程設定不變。
- 成本：每月多 6 次下月同步，每次是 Sheets／Calendar 各 1–2 個請求、讀一次 `users`、最多讀 31 份日文件，另計異動日的寫入及同步狀態更新。
- 015 文件中「月底最後一天預同步」的描述保留為當時紀錄；索引的 015 列註明已由 016 取代，上線後更新 `docs/features/ops-duty.md`。

## 新增模組 `functions/src/duty-notify/`

| 檔案 | 內容 |
| --- | --- |
| `select.ts` | 純函式：從 `DutyDayContent[]` 依指定職能挑出每天的人員，合成不分職能的名單，輸出 `NoticeDay[]` 與未列入人數 |
| `layout.ts` | 純函式：計算月曆版面（週列、格高、每格人員、截斷、「另 N 位」） |
| `image.ts` | 純函式：版面 → SVG 字串（全部文字經 XML escape） |
| `rasterize.ts` | SVG → PNG（`@resvg/resvg-js`，載入隨函式部署的字型） |
| `caption.ts` | 純函式：說明文字，標題、異動日期及必要的完整名單（≤ 1,024 字元） |
| `fingerprint.ts` | 純函式：每天內容的正規化 JSON → SHA-256；比對 `sentDays`，找出異動日期 |
| `store.ts` | `dutyNotifyState` 交易：發送前登記、成功標記、失敗與待確認紀錄 |
| `service.ts` | `runNotify(deps, month, mode)` 核心流程；時鐘、同步、store、繪圖與 Telegram 用戶端都以依賴注入傳入 |
| `http.ts` | 排程與 Firestore trigger adapter |

Telegram 用戶端：把 `functions/src/jsm-weekly-report/delivery.ts` 的 `TelegramClient` 移到 `functions/src/shared/telegram.ts`，新增 `sendPhoto(png, caption)`。錯誤分類沿用現有規則：HTTP 4xx 且 `ok: false` 視為「確定未送出」，其餘失敗一律視為「不確定」。JSM 週報改為引用新位置，行為不變。

### 選取規則（`select.ts`）

- 每天的人員來源：
  - DM 等其他職能：`other[].resolved[]` 中 `jobTitle` 在指定職能清單內的人員。
  - Infrastructure：`infraPeople` 中姓名在 `infraOnCall` 內、且 `jobTitle` 在清單內的人員（初始清單不含，保留通用性）。
- 指定職能只用來挑人：挑出後合成一份不分職能的名單，依顯示文字（`localeCompare(..., "zh-Hant")`）排序；同一人同一天出現在多個事件只列一次（以 `uid` 去重）。`NoticeDay` 不保留 `jobTitle`，避免繪圖或說明文字不小心帶出職能。
- 未對應（沒有 `uid`），或已對應但沒有 `jobTitle` 的 on-call 人員計入 `unlistedCount`，Infrastructure 與 DM 都算；同一天同一人只算一次。`unlistedCount` 只寫進 `dutyNotifyState.lastAttempt` 與 Function log，不進入圖片或說明文字。
- 顯示文字：主行為 `userNickname`／`nickname`，有暱稱時副行為姓名；沒有暱稱時主行為姓名、沒有副行為。與 015「人員顯示」一致。

### 圖片繪製（`layout.ts`／`image.ts`／`rasterize.ts`）

- 版面參數以 `design.html` 的 `noticeSvg` 為準：寬 1200px、邊距 36、格距 10、每人 50px（暱稱 24px 粗體＋姓名 17px）、每格最多 6 人、格高最少 120px，週列高度取該週最高的一格。
- 不畫職能名稱、職能色條或圖例；每格只有日期與人員名單。頁尾只有「同步於 YYYY/MM/DD HH:mm」。
- 整月名單為空時先套用就緒檢查。可發送時各格畫「—」，月曆上方置中顯示「目前班表未列出 on-call 人員」。
- 以字型量測行寬。超過 6 人時畫前 5 人與「另 N 位」，名稱超寬時加「…」。將受影響日期去重、排序，在 caption 逐日列出全員完整顯示名。先保留標題與所有異動日期，合計超過 1,024 字元時移除全部補充行，改在圖內展開對應格、長名換行，依最高格重算週高。異動日期過多時標題區另起行。

- 重發：標題上方加「【更新】」、標題右側列出異動日期；`date < today` 的格子不透明度 0.35；異動日描 4px 琥珀色外框並加「異動」標籤。
- 字型：以 Noto Sans TC Regular／Bold（SIL OFL 授權）放在 `functions/assets/fonts/`，部署時一起上傳，並附 OFL 授權檔；實作時確認部署包大小與冷啟動時間。`new Resvg(svg, { font: { fontFiles, loadSystemFonts: false, defaultFontFamily: "Noto Sans TC" } })`，不依賴執行環境的系統字型。
- 套件：只新增 `@resvg/resvg-js`（預先編譯的原生模組，支援 Cloud Functions 的 linux x64）。不用 Puppeteer 或 Chromium，避免數百 MB 的部署包與冷啟動成本，也符合「外部套件維持最少」。
- PNG 送出前檢查實際大小與尺寸（10 MB、寬高合計 10,000、長寬比 20 以內）。展開後仍超限時停止送出，記錄 `LAYOUT_LIMIT` 告警，不送殘缺名單。

### 指紋與異動判定（`fingerprint.ts`）

- 每日指紋為 SHA-256，輸入為依穩定順序排列的完整顯示文字陣列 `[{main, sub}]` 的正規化 JSON。先依 UID 去重，再依主行與副行排序，保留同名不同人的筆數。使用截斷前文字，涵蓋說明文字補列的人員。UID、職稱、假日、同步時間及未列入人數不參與雜湊。
- 比較台北今天起至該月底的每日指紋與最近確認送達的 `sentDays`。A → B → A 要送出恢復 A 的更新。日文件缺漏時不得推斷該日無人。

## Firestore 資料模型

### `dutyNotifyState/{YYYY-MM}`（新增）

```ts
{
  month: "2027-01",
  initial: "pending" | "retryPending" | "skippedNotReady" | "sent" | "unknown", // 到期不另存，依日期計算
  retryDate?: string,              // 已決定當日補試結果或已登記投遞的台北日期
  status: "idle" | "preparing" | "sending" | "sent" | "failed" | "unknown",
  pendingCheck: boolean,            // 忙碌期間有手動同步
  leaseExpiresAt?: Timestamp,       // 準備 10 分鐘（含等待同步鎖），投遞 3 分鐘
  runId?: string,                   // 本次持有者
  candidateDays?: Record<string, string>, // 送達不明時供核對

  sentAt?: Timestamp,               // 最近一次確認送達
  sentDays?: Record<string, string>,// 最近一次確認送達的每日指紋
  sentMessageId?: number,
  sendCount?: number,               // 首次加重發的次數
  lastAttempt?: {                    // 最近一次嘗試；失敗不覆蓋 sent* 欄位
    at: Timestamp,
    mode: "initial" | "retry" | "resend",
    result: "sent" | "noChange" | "notReady" | "failed" | "unknown" | "skippedNoInitial" | "expired",
    errorCode?: string,             // 只存代碼，不存訊息原文、token 或回應內容
    unlistedCount?: number,         // 無法辨識職能而未列入的人數，僅供管理員追查
  },
}
```

### 月份狀態與執行狀態

`initial` 控制首次通知資格，`status` 描述當次執行。缺文件視為 pending／idle。`lastAttempt` 僅供診斷，不能以 failed 判斷補試資格。

| initial | 可執行的工作與轉移 |
| --- | --- |
| pending | 僅原定月底排程與其同日重試可執行 initial。未就緒轉 skippedNotReady；已就緒但確定未送出（Telegram 明確拒收、`RENDER_FAILED`、`LAYOUT_LIMIT`、`TELEGRAM_CONFIG`）一律轉 retryPending |
| retryPending | 原定日可隨該排程重試。進入通知月後每天一次 retry，含月底。同步未就緒或再次確定未送出均保留資格 |
| skippedNotReady | 原定首次未就緒的終態，保留原因，不以手動同步或其他月份的重試重開 |
| sent | 首次或補試成功，只容許 resend。重發失敗不改首次結論 |
| unknown | 首則送達不明，禁止自動投遞。重發不明則維持 initial=sent、status=unknown，同樣封鎖 |

**到期**：以台北實際日期判斷。超過通知月底不啟動任何新投遞，僅記錄到期原因，不另存到期狀態或掃描歷史月份。待核對時保留原嘗試與候選指紋。

### 授權與事件來源

- Rules 拒絕前端讀寫 `dutyNotifyState/{id}`，既有 `dutySyncState` 禁止前端寫入。Admin SDK 不受 Rules 約束，不能由此推論事件一定由特定函式寫入。
- 部署時核對三項 IAM：
  - `notifyDutyOnCallDaily` 只允許 Firebase 建立的 Cloud Scheduler 身分呼叫，不開放公開呼叫。
  - `onDutySyncStateWritten` 僅由指定 Eventarc 投遞身分呼叫，不開放公開存取。兩個通知入口都明確指定執行身分，部署時分別核對呼叫權與執行權。
  - 兩支通知函式使用 `DUTY_RUNTIME_SERVICE_ACCOUNT`，沿用 015 的 Firestore 讀寫與 Google Sheets 試算表、DM Calendar 唯讀分享設定。另授予兩個 Telegram Secret 的讀取權。驗收時以排程執行身分實讀兩個來源，確認月份同步與密鑰綁定。
- 手動同步仍由 callable 驗證 Auth 與管理員角色。
- 手動事件的來源檢查統一見 [onDutySyncStateWritten](#ondutysyncstatewritten)。
- **同步版本**：本文件的「同步版本」指 `dutySyncState/{month}.lastSyncedAt`；每次成功同步都會更新，用來判斷讀到的日文件是否為最新一次同步的結果。

## 核心流程 `runNotify`

### 首次與重發

1. 先讀取月份狀態。遇到 unknown 停止並告警。遇到有效的 preparing／sending，手動事件在交易內確認最新同步仍為手動且仍忙碌才設 `pendingCheck=true` 後返回。若交易時已完成則繼續檢查。必須先做此判斷再檢查首次是否成功。過期 preparing 尚未投遞，可重新取得準備權。若 `sending` 租約過期，保留候選指紋，停止自動重送，依投遞類型更新狀態。
   - 首次發送或首次補試：將 `initial` 與 `status` 都設為 `unknown`。
   - 異動重發：維持 `initial=sent`，只將 `status` 設為 `unknown`。
2. 原定 initial 與每日 retry 均以交易確認日期、資格、租約與當日是否已處理，再寫 preparing、runId、10 分鐘租約。initial 指向下月，retry 指向當月。原定日重試已取得補試資格的月份仍用 initial 模式，保留 retryPending。手動事件不能啟動這兩種模式。
3. initial 與 retry 呼叫 `runMonthlySync(deps, month, SCHEDULE_ACTOR, mode === "retry" ? "current" : "next")`，只接受 synced。遇到 SYNC_IN_PROGRESS 每 20 秒再取鎖，等滿 160 秒最後一次取鎖仍失敗、來源錯誤或 skipped 才按未就緒處理，不讀舊班表。pending 轉 skippedNotReady，retryPending 保留資格。已取得資格後遇未就緒則結束當日嘗試，寫 retryDate 封鎖同日再次嘗試。
4. resend 僅適用 initial=sent 且仍在期限內的月份。三種模式均用同一快照讀取同步版本及日文件。缺日或整月名單空且 unlistedCount 大於零，分別記 INCOMPLETE_MONTH 或 UNRESOLVED_EMPTY。首次與補試依步驟 3 收尾，重發保留 sentDays。重發無異動即返回。
5. 準備圖片與說明文字。投遞前的失敗記錄 `errorCode`（`RENDER_FAILED`、`LAYOUT_LIMIT`、`TELEGRAM_CONFIG`）並釋放自己的租約；它們和 Telegram 明確拒收一樣屬於「確定未送出」：首次轉 retryPending，重發保留 sentDays 等下次檢查。僅限 handler 已啟動、確認資料就緒並可成功提交狀態交易。部署、初始化或狀態寫入失敗由部署檢查與執行錯誤告警追蹤，不假設已取得補試資格。
6. retry 在登記 sending 的交易寫 retryDate，未就緒或製圖等投遞前失敗則在收尾交易寫入。原定日 initial 確定未送出時可同日重試，不寫 retryDate，只有步驟 3 明定停止當日嘗試時才寫。登記前須重新檢查工作日期與 retryDate。retryDate 不限制 resend。

### 登記與結果交易

1. 登記交易重讀月份狀態及同步版本，重新套用忙碌、終態、期限與持有者檢查。若實際台北日期已超過通知月底，停止新投遞。手動事件若最新同步已改為排程則直接結束，交給 09:00。若快照或上次送達基準已變，丟棄舊圖並重算。直接在交易內以最新 sentDays 比對候選指紋，相同則取消。首次與補試都須仍持有自己的 preparing。確認可送才寫 sending、runId、候選指紋與租約。交易回呼內不呼叫外部 API。
2. 提交後僅登記成功者呼叫一次 `sendPhoto`，逾時 45 秒。結果交易核對 sending 與 runId，換手即停止。成功寫 initial=sent、status=sent、整張圖的 sentDays、sentAt、sentMessageId 與累加 sendCount。明確拒收寫 failed 並保留 sentDays。首則轉 retryPending（與步驟 5 的投遞前失敗相同），原定日可要求同日重試，通知月內則等下一日。更新遭拒只保留異動，依重發規則處理。逾時、5xx 或無法判讀依狀態表寫 unknown 並告警。結果寫入失敗只重試寫入，禁止再次呼叫 Telegram。
3. 成功交易重讀同步版本。已有 pendingCheck 或版本改變時保留 pendingCheck，提交後若最新同步為手動就立即重查，最新為排程則交由 09:00 檢查。重查完成且交易確認版本未再改變才清除旗標。中斷時由後續手動事件或每日排程重查，不能以旗標繞過 unknown、補試資格或到期限制。
4. 管理員核對群組後，使用操作手冊提供的維運腳本。以月份與待核對的 runId 在交易中重讀狀態，僅當 status=unknown、runId 相符且尚未過期時才可更新。重複核對、已換手或過期只記錄原因。腳本不呼叫 Telegram，不清除 retryDate，核對結果寫入維運紀錄。
   - 確認已送達：首則與更新均寫 `initial=sent`、`status=sent`，以該次 candidateDays 補登 sentDays 並只累加一次 sendCount。缺少候選指紋時保持封鎖，不用當前名單推測。
   - 確認未送達：`initial=unknown` 的首則改寫 `initial=retryPending`、`status=failed`，下次符合資格時重新同步。`initial=sent` 的更新只寫 `status=failed`，保留原 sentDays 供下次比較。
   - 仍無法確認時維持原狀，繼續封鎖投遞。

## Trigger adapter（`http.ts`）

### `notifyDutyOnCallDaily`

```ts
onSchedule({
  schedule: "0 9 * * *",
  timeZone: "Asia/Taipei",
  region: "asia-east1",
  serviceAccount: DUTY_RUNTIME_SERVICE_ACCOUNT,
  secrets: [telegramToken, telegramChatId],
  timeoutSeconds: 1800,     // 月底兩個月份共用同一次執行
  memory: "1GiB",          // resvg 繪圖與兩套 CJK 字型
  retryCount: 2,
  minBackoffSeconds: 660,  // 大於 preparing 租約 10 分鐘，被中斷留下的租約在重試前一定已過期
}, handler)
```

- 部署後核對函式 timeoutSeconds 與 Cloud Scheduler 的 attemptDeadline 均為 1,800 秒。若部署工具未同步設定，明確調整並重新核對，避免 Scheduler 提早逾時。

#### 工作順序

1. 以排程事件時間決定台北工作日，實際時鐘決定是否仍可投遞；跨日的舊事件不補跑。每輪讀當月與下月狀態，排除已過期、skippedNotReady 與任一狀態為 unknown 的月份，同一月份每輪只做一種工作：
   - initial：只在月底處理下月，限 pending 或 retryPending，且今天尚未寫 retryDate。
   - retry：當月 retryPending（含最後一天），且今天尚未寫 retryDate。
   - resend：initial=sent 的月份，依最新指紋決定是否投遞，不因 sent 或 retryDate 跳過。
2. 依 initial → retry → resend 順序處理，各月份獨立捕捉錯誤。保守容量估算為 1,040 秒，包含兩個月份各等鎖 160 秒與處理 240 秒，另預留投遞期間發生修改時兩次重查與重發各 120 秒。這是容量估算，持續異動或交易重試可能延長執行時間。
3. 全部處理完後，若有可重試的失敗（原定日確定未送出、排程重發確定未送出），才拋錯讓排程重試。重試時照第 1 點重新讀取狀態，已完成或今天已補試的工作自動跳過，所以只會重做未完成的部分。重試耗盡仍未完成則寫 log 告警；不跨月補送。

### `onDutySyncStateWritten`

```ts
onDocumentWritten({ document: "dutySyncState/{month}", region: "asia-east1", serviceAccount: DUTY_RUNTIME_SERVICE_ACCOUNT, memory: "1GiB", secrets: [...] }, handler)
```

- 只驗證三件事：月份為有效 YYYY-MM、after.lastSyncedAt 為 Timestamp 且與 before 不同（首次建立文件時允許沒有 before）、after.syncedBy 為非空 UID 且不是 schedule；不符就寫 log 後結束。
- 處理時讀取最新的 dutySyncState/{month}：最新同步者是 schedule 就結束，交給 09:00；是手動就以最新日文件檢查，不比對事件本身的版本。重複或延遲的手動事件由指紋去重。設定 pendingCheck 與登記投遞的交易內再確認一次最新同步仍為手動。
- 手動事件確定未送出時記錄 failed，由下一次手動同步或有效期限內的 09:00 排程重查，避免事件無限重試。月底最後一次若再無檢查機會，保留失敗原因與上次送達基準，不跨月補送。
- default Firestore 位於 `asia-east1`，trigger 與資料庫同區域。

## 設定與密鑰

| 名稱 | 類型 | 說明 |
| --- | --- | --- |
| `JSM_WEEKLY_TELEGRAM_TOKEN` | 既有 Secret | 與 JSM 每週報表共用同一個 bot；另外綁定到兩支新函式 |
| `JSM_WEEKLY_TELEGRAM_CHAT_ID` | 既有 Secret | 與 JSM 每週報表相同群組 |
| `DUTY_NOTIFY_JOB_TITLES` | `defineList`，預設 `Quality Assurance,Project Manager` | 指定職能；職稱 trim 後完全比對；只用來挑人，不出現在通知內容 |
| `DUTY_NOTIFY_ENABLED` | `defineBoolean`，預設 `false` | 分階段上線用；關閉時只寫 log，不發送 |

- 共用 Secret 的影響：輪替 bot token 或更換群組時，JSM 週報與本功能會一起改變；runbook 要註明。要停用本功能時只把 `DUTY_NOTIFY_ENABLED` 改回 `false`，不輪替 token。如果日後要分開群組，再新增 `DUTY_NOTIFY_*` Secret，不改程式結構。
- 開關從關閉改為開啟：沒有狀態文件的月份照常視為 pending／idle，不需手動建立。首次通知從開啟後的下一個月底開始；開啟時已過原定月底的月份不補發首次通知，也因此不會重發。
- token 不寫入 Git、前端 environment 或 Firestore；log 與 `errorCode` 不能包含 token、請求 URL（URL 內含 token）或回應原文（沿用 `TelegramClient` 的作法）。
- `sendPhoto` 不帶 `parse_mode`，說明文字以純文字送出。補列名單只容許顯示名，移除換行與控制字元，阻擋網址與 @ 提及，必要時改在圖片內展開，SVG 內所有文字一律 XML escape（AC-23）。
- 通知內容不含職能、EIP 網址、內部提醒或 Telegram 帳號；接收群組可能包含我方以外的人員，新增欄位前須先更新 spec。
- Telegram 只是通知投遞用的外部 API，地位與 011／013 呼叫 Google／Jira API 相同；所有資料與狀態仍只存在 Firestore，不違反「後端只用 Firebase」原則。

## 成本

- 每日 09:00：初查最多 2 份通知狀態文件；已經發送過的月份，各讀最多 31 份日文件。月底另有下月首次同步。當月 retryPending 每天最多一次補試，另計一次來源同步、使用者查詢、日文件讀寫及產圖投遞。月底兩種同步可能同時需要。
- trigger：每次符合條件的手動事件先讀同步狀態，通過後再讀通知狀態與最多 31 份日文件，另計交易內的版本複核。
- 每筆同步等待 160 秒最多額外 8 次取鎖交易，另計交易衝突重讀、同日最多兩次排程重跑與等待執行時間。
- 一般無異動時不寫入、不繪圖。另計同步版本讀取、交易重讀、租約與待查旗標寫入及競爭時重算成本。

## 手機版 /Duty：迷你月曆（前端）

- 範圍：`src/app/duty/duty-monthly.component.*` 中手機版（`@media (max-width: 767px)`）的 `.m-list` 逐日清單與 `.back-to-list` 按鈕。桌機月曆、`duty-view.ts` 的資料轉換與 `DutyMonthlyService` 都不變，也不新增 Firestore 讀取。
- 版面（以 `design.html`「一、手機版 /Duty」為準）：
  - `.m-list` 換成 7 欄迷你月曆：週一到週日的表頭，月份前後的空格留白；格寬約 46px、高 50px。
  - 每格：日期數字（放假日紅字）＋人數徽章。人數重用桌機格子既有的篩選結果，計算符合目前篩選的 on-call 人員（同一天以 `uid`／原文去重）；0 人時不顯示徽章。
  - 狀態樣式沿用既有 token：放假日 `--app-dayoff-bg`、今天 `--app-tonal`、選取中 2px 主色內框。
  - 當日詳情固定顯示在月曆下方，沿用現有手機詳情的 template 與人員 chip；移除 `.back-to-list` 與 `backToList()`。
  - 套用職能篩選且不含 Infrastructure 時，詳情隱藏早班與中班；只改手機模板，桌機差異另案追蹤。
- 選取：沿用現有 `selectedDate` signal。開啟當月時預設今天，切換到其他月份時預設 1 日（若現況不同，以此為準）。
- 無障礙：
  - 月曆為 `role="grid"`、每週一列 `role="row"`、日期為 `role="gridcell"` 的按鈕，以 `aria-selected` 取代目前的 `aria-pressed`。
  - roving tabindex：只有焦點所在的日期 `tabindex="0"`。左右鍵移動一天、上下鍵移動一週、Home／End 移到該週頭尾，超出月份範圍時停在月初或月底；方向鍵只移動焦點，Enter／Space 或點選才選取並更新詳情，避免 `aria-live` 每移動一格就朗讀。
  - 每格的 `aria-label` 為「12 月 11 日 星期五，今天，放假日，on-call 8 人」，不適用的部分省略；詳情容器使用 `aria-live="polite"`。
- 不新增外部套件。

## 測試策略

- 單元測試（`functions/test/duty-notify/`）：
  - `scheduledMonths`：12/24 沒有下月、12/25 有、2/22（28 天）有、閏年 2/23 有、閏年 2/22 沒有、11/24（30 天）有、11/23 沒有；同步更新 `functions/test/duty-roster.test.cjs` 中依賴「只在最後一天預同步」的既有斷言。
  - `select`：職能篩選、合併為不分職能的名單並排序、同一人多個事件去重、`NoticeDay` 不含 `jobTitle`、未對應與未設定職能計數。
  - `layout`：週列切分（1 日落在週日、月份跨 6 週）、6 人上限與「另 N 位」、文字寬度估算與截斷、整月無人時的版面。
  - `image`：XML escape（`&`、`<`、`"`）、重發淡化與異動標示、整月無人的提示、SVG 中不出現任何職能名稱；以固定輸入產生 SVG snapshot。
  - `rasterize`：以中英混合內容繪出 PNG，檢查 PNG 標頭、寬度 1200，字型檔可以讀取。
  - `caption`：首次與重發格式；不含職能、網址或未列入提醒。驗證長名、多日補列、字數邊界、展開後超限告警。
  - `fingerprint`：只比對今天以後、缺日停止投遞、名單改變才算異動（職稱改成非指定職能的人員消失算異動；`unlistedCount` 單獨變動不算）。
  - `shared/telegram`：`sendPhoto` multipart 欄位、錯誤分類；JSM 週報既有測試全部通過（重構回歸）。
- 整合測試（Firestore Emulator + 假的 Telegram 用戶端）：
  - 原定首次尚未取得補試資格：synced 才發送，skipped 即使留有舊資料也不發。撞鎖時等待並重新呼叫，鎖在等待期間釋放則照常發送，等滿 160 秒仍無法取鎖才記 skippedNotReady。來源錯誤、缺日、空名單仍有未辨識人員時禁止補發。可辨識的空名單正常投遞。
  - 補試與排程（AC-40–45）：以可控時鐘驗證月底同一次執行內依序處理兩個月份且失敗互不影響、原定日拒收後來源失敗、補試失敗隔日恢復、繪圖／尺寸／設定錯誤取得補試資格並在修正後送出、同日重跑依 retryDate 去重且只重做未完成部分、跨日截止、手動事件不能提前補試。
  - 首次補試：確定未送出後隔天 09:00 重新同步並發送；unknown 與 skippedNotReady 不重試；月份結束後不再嘗試（AC-39）。
  - 重發重試（AC-46）：已首次送達的更新遭拒後同日重跑，分別測試仍有異動、名單已復原、已由手動同步送達；retryDate 不阻擋重發。
  - 人工核對（AC-47）：分別驗證首則與重發的兩個狀態欄位、sentDays、sendCount、retryDate。測試未送達後恢復補試、已送達只補登一次、仍不明、過期、重複核對及 runId 換手，確認腳本不呼叫 Telegram。
  - 延遲事件（AC-48）：最新同步為排程時手動事件不投遞，09:00 有差異才送一次；最新同步為手動時以最新名單投遞，重複事件只送一次；繪圖期間或 pendingCheck 重查時最新同步改為排程則取消。
  - trigger 輸入驗證：`{month}` 格式錯誤、`lastSyncedAt` 型別不符或未改變、`syncedBy` 為空或為 schedule 時只寫 log。
  - 併發：兩次首次競爭、排程與手動同時比較、舊圖晚登記、投遞中多次修改、A → B → A、跨月任一工作失敗與整批重試。驗證次數、最新名單與終態（AC-31–38）。
  - 重發：手動同步觸發後立即重發、內容不變不發、連續觸發只發一次、排程同步不經 trigger 發送、沒有首次就不重發、月份結束後不重發。
  - 發送交易：確定失敗後回復並可重試、逾時進入 `unknown` 且不重送、租約過期的 `sending` 轉為 `unknown`、`runId` 換手時放棄寫入。
  - `DUTY_NOTIFY_ENABLED=false`：只寫 log，不呼叫 Telegram，也不改 `dutyNotifyState`。
  - Rules：前端讀寫 `dutyNotifyState` 一律拒絕。
- 前端先改寫 `duty-monthly.component.spec.ts` 中依賴 `.m-list .m-row` 與 `.back-to-list` 的測試，保留詳情和職能篩選斷言。Angular 單元／元件測試涵蓋迷你月曆週列切分與前後空格、人數依篩選計算且 0 人不顯示、預設選取今天／1 日、點選更新詳情、篩選不含 Infrastructure 時隱藏早中班、方向鍵與 Home／End 移動及邊界、`aria-selected` 與 `aria-label`、`.back-to-list` 已移除、桌機版不受影響。
- 手動驗收：核對部署 IAM 並確認未授權身分不能呼叫排程與事件入口。在隔離測試專案使用虛構名單、專用測試 bot 與群組，綁定該專案獨立 Secret，以相同參數名稱驗證首次及重發。不得變更正式 JSM Secret 或寫入正式通知狀態；驗收截圖附在 PR。

## 部署

- 實作時新增 `docs/runbooks/duty-oncall-telegram.md`，內容包括：確認 bot 已在群組、把既有 Secret 綁到新函式、`DUTY_NOTIFY_ENABLED=false` 先部署、核對 09:00 log 後再開啟、`unknown` 狀態的人工核對與復原方式、補試資格與到期判讀（含錯誤代碼對照）、排程重試耗盡告警、IAM 三項核對。
- 部署順序：先部署修改後的 `syncMonthlyDutyDaily`（月底前 7 日預同步），再部署兩支新函式；前端精簡版可以獨立部署。若在某月最後 7 天內上線，當天 09:00 前須確認開關狀態。

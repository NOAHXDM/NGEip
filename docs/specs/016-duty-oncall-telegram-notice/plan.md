---
title: "下月 On-call 班表 Telegram 通知與手機月班表精簡實作計畫"
type: plan
id: "016"
status: active
updated: 2026-12-15
related:
  - functions/src/duty-roster/
  - functions/src/duty-notify/
  - functions/src/shared/telegram.ts
  - functions/src/jsm-weekly-report/delivery.ts
  - functions/src/index.ts
  - src/app/duty/
  - firestore.rules
---

# 下月 On-call 班表 Telegram 通知與手機月班表精簡實作計畫

**版本**：v10.1

需求見 [spec.md](spec.md)，設計稿見同目錄 `design.html`。本計畫沿用 [015 實作計畫](../015-monthly-duty-roster/plan.md) 的 `runMonthlySync`、月級鎖與 `dutyRosterDays` 資料，不另寫同步邏輯。

## 設計原則：對帳，不用狀態機

首次通知、補試與更新通知都是同一件事：讓群組最後收到的名單（`sentDays`）與目前名單一致。因此不存任何狀態值，每次執行只依「今天日期＋有沒有送達紀錄＋指紋差異」推導要做什麼：

| 條件 | 動作 |
| --- | --- |
| 通知月份已結束，或尚未到首次通知日（下月只在月底當天檢查） | 不做事 |
| 未就緒（同步失敗或忙碌、缺日、空名單且有未辨識人員） | 記錄原因，今天不發；明天自然再試 |
| 沒有 `sentAt` | 送首次通知 |
| 有 `sentAt`，今天起的指紋與 `sentDays` 不同 | 送更新通知 |
| 其他 | 不做事 |

只有 `notifyDutyOnCallDaily` 一個寫入者，沒有 Firestore trigger、租約、`runId` 或待查旗標。送達成功才寫 `sentDays`；送達不明視為失敗、隔天再送（at-least-once），接受極少數重複訊息。可接受的重複來源只有兩種：Telegram 逾時但實際已送達，以及 Cloud Scheduler 偶發的重複觸發（at-least-once）造成兩次執行重疊；兩者都不加鎖或條件寫入防護，因為條件寫入也擋不住已呼叫的 `sendPhoto`。逾時以 ERROR 記錄並觸發告警，連續發生時由管理員處理。

**沒有當天重試**：任何失敗都等隔天 09:00。月底沒送成的下月，隔天已成為當月且沒有 `sentAt`，依對帳表自動以首次格式補送，不需要額外機制；業務確認隔月初補送可以接受。因此函式不拋錯、不設 `retryCount`，也不會有兩次執行重疊的問題。

## 架構總覽

```
syncMonthlyDutyDaily（既有，00:05）   同步當月；月底前 7 日另外同步下月 ← 本期只改判斷
notifyDutyOnCallDaily（新增，09:00）
  ├─ 月底：同步下月 → reconcile(下月)
  └─ 每天：同步當月 → reconcile(當月)
```

手動同步（015 callable）只更新 `dutyRosterDays`，不觸發通知；異動由下一次 09:00 處理。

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
| `caption.ts` | 純函式：說明文字，標題、異動日期及必要的完整名單（≤ 1,024 字元，以 UTF-16 code unit 計算，對中文與 emoji 較保守） |
| `fingerprint.ts` | 純函式：每天內容的正規化 JSON → SHA-256；比對 `sentDays`，找出異動日期 |
| `decide.ts` | 純函式：`decide(today, month, state, days)` → `skip`／`notReady`／`initial`／`update`／`noChange`，對應上方對帳表；台北日期、月底與下月判斷重用 `duty-roster/month.ts` 的 `taipeiDate`／`taipeiMonth`／`daysOfMonth`／`addMonths`，不另寫日期邏輯 |
| `service.ts` | `reconcile(deps, month, today)`：同步 → 讀日文件 → `decide` → 繪圖 → 發送 → 寫結果；時鐘、同步、Firestore、繪圖與 Telegram 用戶端都以依賴注入傳入 |
| `http.ts` | 排程 adapter |

Telegram 用戶端：把 `functions/src/jsm-weekly-report/delivery.ts` 的 `TelegramClient` 移到 `functions/src/shared/telegram.ts`，新增 `sendPhoto(png, caption)`。JSM 週報改為引用新位置，行為不變。本功能不區分「確定未送出」與「不確定」，任何失敗都只記錄錯誤代碼。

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
- 首次與更新通知都畫整月，`date < today` 的格子不透明度 0.35。更新通知標題上方加「【更新】」、標題右側列出異動日期；異動日描 4px 琥珀色外框並加「異動」標籤。
- 字型：以 Noto Sans TC Regular／Bold（SIL OFL 授權）放在 `functions/assets/fonts/`，部署時一起上傳，並附 OFL 授權檔；實作時確認部署包大小與冷啟動時間。`new Resvg(svg, { font: { fontFiles, loadSystemFonts: false, defaultFontFamily: "Noto Sans TC" } })`，不依賴執行環境的系統字型。`loadSystemFonts: false` 時字型路徑錯誤只會畫出缺字而不報錯，因此繪圖前先確認字型檔存在且可讀，否則記 `RENDER_FAILED`；部署時確認 functions 的 ignore 設定不排除 `assets/fonts/`。
- 套件：只新增 `@resvg/resvg-js`（預先編譯的原生模組，支援 Cloud Functions 的 linux x64）。不用 Puppeteer 或 Chromium，避免數百 MB 的部署包與冷啟動成本，也符合「外部套件維持最少」。
- PNG 送出前檢查實際大小與尺寸（10 MB、寬高合計 10,000、長寬比 20 以內）。展開後仍超限時不送出，記錄 `LAYOUT_LIMIT`，不送殘缺名單。

### 指紋與異動判定（`fingerprint.ts`）

- 每日指紋為 SHA-256，輸入為依穩定順序排列的完整顯示文字陣列 `[{main, sub}]` 的正規化 JSON。名單人員必有 UID（未對應者已計入 `unlistedCount`，不列入），因此一律以 UID 去重、不退回以顯示文字去重；再依主行與副行排序，保留同名不同人的筆數。使用截斷前文字，涵蓋說明文字補列的人員。UID、職稱、假日、同步時間及未列入人數不參與雜湊。
- 比較台北今天起至該月底的每日指紋與 `sentDays`。A → B → A 時，只要群組最後收到的是 B，就送出恢復 A 的更新。日文件缺漏時視為未就緒，不得推斷該日無人。

## Firestore 資料模型

### `dutyNotifyState/{YYYY-MM}`（新增）

```ts
{
  month: "2027-01",
  sentAt?: Timestamp,                // 最近一次送達；沒有代表尚未送達首次通知
  sentDays?: Record<string, string>, // 最近一次送達的每日指紋
  sentMessageId?: number,
  sendCount?: number,                // 首次加更新的次數
  lastAttempt?: {                    // 僅供診斷，不參與判斷
    at: Timestamp,
    result: "sent" | "noChange" | "notReady" | "failed",
    errorCode?: string,              // 只存代碼，不存訊息原文、token 或回應內容
    unlistedCount?: number,          // 無法辨識職能而未列入的人數
  },
}
```

- 沒有狀態值欄位；缺文件即「尚未送達」。
- 送達成功後以一次 `set(..., { merge: true })` 寫入 `sentAt`、`sentDays`、`sentMessageId`、`sendCount: FieldValue.increment(1)`、`lastAttempt`。其他結果只更新 `lastAttempt`。只有單一寫入者，不需要交易。
- 發送成功但寫入失敗時，下次執行會再送一次；與送達不明同屬可接受的重複。

### 授權

- `firestore.rules` 新增 `match /dutyNotifyState/{id} { allow read, write: if false; }`，拒絕前端讀寫；既有 `dutySyncState` 禁止前端寫入。
- 部署時核對 IAM：
  - `notifyDutyOnCallDaily` 只允許 Firebase 建立的 Cloud Scheduler 身分呼叫，不開放公開呼叫。
  - 使用 `DUTY_RUNTIME_SERVICE_ACCOUNT` 執行，沿用 015 的 Firestore 讀寫與 Google Sheets 試算表、DM Calendar 唯讀分享設定，另授予兩個 Telegram Secret 的讀取權。驗收時以排程執行身分實讀兩個來源，確認月份同步與密鑰綁定。
- 手動同步仍由 015 callable 驗證 Auth 與管理員角色；本功能不新增任何對外入口。

## 核心流程 `reconcile(month, today)`

1. 依對帳表判斷月份是否在有效期間（下月只在月底當天、當月到月底為止）；不在就跳過。
2. 呼叫 `runMonthlySync(deps, month, SCHEDULE_ACTOR, month === current ? "current" : "next")`，只接受 synced。
   - `SYNC_IN_PROGRESS`（記 `SYNC_BUSY`）、來源錯誤或 skipped：記錄 `notReady` 與原因，明天再檢查，不讀舊班表。
3. 讀取該月日文件，缺日記 `INCOMPLETE_MONTH`；整月名單為空且 `unlistedCount > 0` 記 `UNRESOLVED_EMPTY`。兩者皆視為未就緒，保留既有 `sentDays`。
4. `decide` 結果為 `noChange` 時只寫 `lastAttempt` 後結束；為 `initial` 或 `update` 時繪圖與產生說明文字。
5. 呼叫一次 `sendPhoto`，逾時 45 秒。成功即寫入送達紀錄；任何失敗寫 `failed` 與錯誤代碼，明天再檢查。錯誤代碼區分 `TELEGRAM_REJECTED`（4xx）、`TELEGRAM_TIMEOUT`（逾時，可能已送達）、`TELEGRAM_SERVER`（5xx 或無法判讀）、`RENDER_FAILED`、`LAYOUT_LIMIT`、`TELEGRAM_CONFIG`，供事後判讀重複訊息是否來自逾時。

## Trigger adapter（`http.ts`）

### `notifyDutyOnCallDaily`

```ts
onSchedule({
  schedule: "0 9 * * *",
  timeZone: "Asia/Taipei",
  region: "asia-east1",
  serviceAccount: DUTY_RUNTIME_SERVICE_ACCOUNT,
  secrets: [telegramToken, telegramChatId],
  timeoutSeconds: 540,      // 月底兩個月份：各同步 120 秒＋繪圖發送約 60 秒，另留餘裕
  memory: "1GiB",           // resvg 繪圖與兩套 CJK 字型
  // 不設 retryCount：任何失敗都等隔天 09:00
}, handler)
```

- 以執行當下的台北日期為工作日。
- 月底先處理下月，再處理當月；各月份獨立捕捉錯誤。
- handler 捕捉所有錯誤後正常結束，不拋錯，所以不會觸發排程重試；不需要執行鎖。
- `notReady` 與 `failed` 以 ERROR 等級記錄月份與 `errorCode`（不含 token 或回應原文），供 log-based alert 篩選。
- `DUTY_NOTIFY_ENABLED=false` 時只寫 log，不同步、不發送、不寫 `dutyNotifyState`。

## 設定與密鑰

| 名稱 | 類型 | 說明 |
| --- | --- | --- |
| `JSM_WEEKLY_TELEGRAM_TOKEN` | 既有 Secret | 與 JSM 每週報表共用同一個 bot；另外綁定到新函式 |
| `JSM_WEEKLY_TELEGRAM_CHAT_ID` | 既有 Secret | 與 JSM 每週報表相同群組 |
| `DUTY_NOTIFY_JOB_TITLES` | `defineList`，預設 `Quality Assurance,Project Manager` | 指定職能；職稱 trim 後完全比對；只用來挑人，不出現在通知內容 |
| `DUTY_NOTIFY_ENABLED` | `defineBoolean`，預設 `false` | 分階段上線用；關閉時只寫 log，不發送 |

- 共用 Secret 的影響：輪替 bot token 或更換群組時，JSM 週報與本功能會一起改變；runbook 要註明。要停用本功能時只把 `DUTY_NOTIFY_ENABLED` 改回 `false`，不輪替 token。如果日後要分開群組，再新增 `DUTY_NOTIFY_*` Secret，不改程式結構。
- 開關從關閉改為開啟：不需手動建立狀態文件。下一次 09:00 對當月對帳時沒有 `sentAt`，會送出當月首次通知；下月照常在月底送出。
- token 不寫入 Git、前端 environment 或 Firestore；log 與 `errorCode` 不能包含 token、請求 URL（URL 內含 token）或回應原文（沿用 `TelegramClient` 的作法）。
- `sendPhoto` 不帶 `parse_mode`，說明文字以純文字送出。補列名單只容許顯示名，移除換行與控制字元，阻擋網址與 @ 提及，必要時改在圖片內展開，SVG 內所有文字一律 XML escape（AC-25）。
- 通知內容不含職能、EIP 網址、內部提醒或 Telegram 帳號；接收群組可能包含我方以外的人員，新增欄位前須先更新 spec。
- Telegram 只是通知投遞用的外部 API，地位與 011／013 呼叫 Google／Jira API 相同；所有資料與狀態仍只存在 Firestore，不違反「後端只用 Firebase」原則。

## 成本

- 每日 09:00：當月一次來源同步（月底再加下月），讀 1–2 份通知狀態文件與最多 31 份日文件；`lastAttempt` 每月份每天寫一次。
- 無異動時不繪圖、不呼叫 Telegram。
- 與 v9 相比，移除 Firestore trigger 後，手動同步不再產生任何通知相關讀寫。

## 手機版 /Duty：迷你月曆（前端）

- 範圍：`src/app/duty/duty-monthly.component.*` 中手機版（`@media (max-width: 767px)`）的 `.m-list` 逐日清單與 `.back-to-list` 按鈕。桌機月曆、`duty-view.ts` 的資料轉換與 `DutyMonthlyService` 都不變，也不新增 Firestore 讀取。
- 版面（以 `design.html`「一、手機版 /Duty」為準）：
  - `.m-list` 換成 7 欄迷你月曆：週一到週日的表頭，月份前後的空格留白；格寬約 46px、高 50px。
  - 每格：日期數字（放假日紅字）＋人數徽章。人數重用桌機格子既有的篩選結果，計算符合目前篩選的 on-call 人員（同一天以 `uid`／原文去重）；0 人時不顯示徽章。
  - 狀態樣式沿用既有 token：放假日 `--app-dayoff-bg`、今天 `--app-tonal`、選取中 2px 主色內框。
  - 當日詳情固定顯示在月曆下方，沿用現有手機詳情的 template 與人員 chip；移除 `.back-to-list` 與 `backToList()`。
  - 套用職能篩選且不含 Infrastructure 時，詳情隱藏早班與中班：沿用 `duty-view.ts` 的 `dayDetail` 既有行為（有篩選時只留有命中的班別），桌機與手機一致，不需修改。
- 選取：沿用現有 `selectedDate` signal。開啟當月時預設今天，切換到其他月份時預設 1 日（與現有 `shiftMonth` 行為相同，不需修改）。
- 無障礙：
  - 月曆為 `role="grid"`、每週一列 `role="row"`、日期為 `role="gridcell"` 的按鈕，以 `aria-selected` 取代目前的 `aria-pressed`。
  - roving tabindex：只有焦點所在的日期 `tabindex="0"`。左右鍵移動一天、上下鍵移動一週、Home／End 移到該週頭尾，超出月份範圍時停在月初或月底；方向鍵只移動焦點，Enter／Space 或點選才選取並更新詳情，避免 `aria-live` 每移動一格就朗讀。
  - 每格的 `aria-label` 為「12 月 11 日 星期五，今天，放假日，on-call 8 人」，不適用的部分省略；詳情容器使用 `aria-live="polite"`。
- 不新增外部套件。

## 測試策略

- 單元測試（`functions/test/duty-notify/`）：
  - `scheduledMonths`：12/24 沒有下月、12/25 有、2/22（28 天）有、閏年 2/23 有、閏年 2/22 沒有、11/24（30 天）有、11/23 沒有、台北跨日邊界（UTC 12/24 15:59 沒有、16:00 有）；同步更新 `functions/test/duty-roster.test.cjs` 中依賴「只在最後一天預同步」的既有斷言。
  - `decide`：以表格測試涵蓋對帳表每一列——下月在月底前一天跳過、月底當天首次、當月無 `sentAt` 送首次（補試與開關開啟）、有差異送更新、無差異不送、只差過去日期不送、A → B → A、月份結束後跳過、未就緒保留 `sentDays`。
  - `select`：職能篩選、合併為不分職能的名單並排序、同一人多個事件去重、`NoticeDay` 不含 `jobTitle`、未對應與未設定職能計數。
  - `layout`：週列切分（1 日落在週日、月份跨 6 週）、6 人上限與「另 N 位」、文字寬度估算與截斷、整月無人時的版面。
  - `image`：XML escape（`&`、`<`、`"`）、過去日期淡化與異動標示、整月無人的提示、SVG 中不出現任何職能名稱；以固定輸入產生 SVG snapshot。
  - `rasterize`：以中英混合內容繪出 PNG，檢查 PNG 標頭、寬度 1200，字型檔可以讀取；字型檔缺漏時拋出 `RENDER_FAILED`，不輸出缺字圖片。
  - `caption`：首次與更新格式；不含職能、網址或未列入提醒。驗證長名、多日補列、字數邊界、展開後超限記錄 `LAYOUT_LIMIT`；暱稱含 `<`、`&`、`@`、全形 `＠`、網址、不帶協定的 `t.me/…` 連結、換行與控制字元時正確清除或阻擋。
  - `fingerprint`：同一 UID 同日多筆只算一筆、不同 UID 同名保留兩筆（與 `select` 去重結果一致）；只比對今天以後、名單改變才算異動（職稱改成非指定職能的人員消失算異動；`unlistedCount` 單獨變動不算）。
  - `shared/telegram`：`sendPhoto` multipart 欄位、錯誤代碼；JSM 週報既有測試全部通過（重構回歸）。
- 整合測試（Firestore Emulator＋假的 Telegram 用戶端＋可控時鐘）：
  - 首次：月底 synced 才發送；來源未建立、來源錯誤、缺日、空名單有未辨識人員時不發送，隔天就緒後以首次格式送出（AC-05–06、AC-23）。
  - 同步忙碌：`SYNC_IN_PROGRESS` 記 `SYNC_BUSY`、不拋錯，隔天同步成功則送出（AC-07）。
  - 失敗：Telegram 拒收、逾時、5xx、繪圖失敗都寫 `failed`，handler 不拋錯；隔天再送（尚未送達首次通知者用首次格式），已送達且無異動的月份不重送（AC-08–09、AC-27）。
  - 月底未就緒 → 1 日補送：12/31 下月未就緒，1/1 09:00 以當月身分、首次格式送出整月班表。
  - 更新：手動同步不觸發發送，下一次 09:00 才送；內容不變不送；連續同步只送一次；A → B → A；月份結束後不送（AC-10–17）。
  - 月底兩個月份：一方失敗不影響另一方，隔天只補送未完成的月份（AC-28）。
  - `DUTY_NOTIFY_ENABLED=false`：只寫 log，不呼叫同步與 Telegram，也不改 `dutyNotifyState`；改為 `true` 後隔天送出當月首次通知（AC-29）。
  - Rules：前端讀寫 `dutyNotifyState` 一律拒絕。
- 前端先改寫 `duty-monthly.component.spec.ts` 中依賴 `.m-list .m-row` 與 `.back-to-list` 的測試，保留詳情和職能篩選斷言。Angular 單元／元件測試涵蓋迷你月曆週列切分與前後空格、人數依篩選計算且 0 人不顯示、預設選取今天／1 日、點選更新詳情、篩選不含 Infrastructure 時隱藏早中班、方向鍵與 Home／End 移動及邊界、`aria-selected` 與 `aria-label`、`.back-to-list` 已移除、桌機版不受影響。
- 手動驗收：核對部署 IAM 並確認未授權身分不能呼叫排程入口。在隔離測試專案使用虛構名單、專用測試 bot 與群組，綁定該專案獨立 Secret，以相同參數名稱驗證首次與更新通知。不得變更正式 JSM Secret 或寫入正式通知狀態；驗收截圖附在 PR。

## 部署

- 操作步驟見 [值班 On-call Telegram 通知部署與操作](../../runbooks/duty-oncall-telegram.md)，內容包括：確認 bot 已在群組、把既有 Secret 綁到新函式、`DUTY_NOTIFY_ENABLED=false` 先部署、核對 09:00 log 後再開啟（開啟後下一次 09:00 會送出當月首次通知，開啟前先確認群組預期收到）、錯誤代碼對照、IAM 核對，以及沿用 JSM 週報的 Email notification channel，為本函式的 ERROR log 建立 log-based alert（作法同 [JSM 週報 runbook](../../runbooks/jsm-weekly-report.md)），避免設定錯誤時整月沒發出卻無人發現。
- 部署順序：先部署修改後的 `syncMonthlyDutyDaily`（月底前 7 日預同步），再部署 `notifyDutyOnCallDaily`；前端精簡版可以獨立部署。開關開啟後的下一次 09:00 即會送出當月首次通知，開啟前先確認時機。

## 正式部署紀錄（2026-12-15，v4.10.0）

- 依 runbook 完成：兩個 Telegram Secret 授權給 `duty-roster-sync@`、Rules、`syncMonthlyDutyDaily`、`notifyDutyOnCallDaily`（停用）與前端 Hosting。
- 核對結果：Scheduler `0 9 * * *` Asia/Taipei、OIDC 為 `duty-roster-sync@`；Cloud Run 執行帳號 `duty-roster-sync@`、540 秒、1 GiB；invoker 只有 `duty-roster-sync@`。停用狀態下手動執行 job 回 HTTP 200，log 為「值班通知未啟用」。
- 告警：新增「NGEIP－值班通知 Function 失敗」「NGEIP－值班通知 Scheduler 失敗」兩條 log-based alert，沿用「NGEIP 管理者」Email channel。同時發現既有「NGEIP－週報 Function 失敗」的 `service_name` 誤填完整資源路徑而從未比對到，已改為 `sendjsmweeklyreport` 並以近 30 天 log 驗證。
- 部署時踩到：`.env` 未預寫 `DUTY_NOTIFY_JOB_TITLES` 時 CLI 會詢問並附加到檔尾，檔尾無換行會與前一行相連；runbook 已補註。
- 尚未完成：隔離專案驗收（runbook「驗收」四項）與開啟通知。

## 實作紀錄（2026-12-14）

與上文設計的差異與補充，以程式為準：

- 模組：另有 `model.ts`（`RosterDay`／`NoticeDay`／`NoticeError`）、`text.ts`（控制字元清理、說明文字安全檢查、寬度估算、XML escape）與 `store.ts`（`FirestoreNotifyStore`）；圖片與說明文字的組合（補列名單、超過 1,024 字元或名單含 @／網址時改圖內展開、`LAYOUT_LIMIT` 檢查）放在 `caption.ts` 的 `composeNotice`。兩個 Telegram Secret 定義移到 `functions/src/shared/telegram-params.ts`，JSM 週報與本功能共用同一組宣告。
- 行寬：未在 Functions 內載入字型度量，改用保守寬度表（全形 1em；半形依字形 0.3／0.6／0.7／0.92em），寧可多估而截斷或補列名單。
- 說明文字的補列名單：任一人名含 `@`／`＠`、網址或網域樣式（含 `t.me/…`）時，該日不列入說明文字，直接在圖內展開。
- JSM 週報：`delivery.ts` 保留 `TelegramClient.send(artifact)` 介面，內部改用共用用戶端；錯誤對應回週報既有代碼（拒收 `TELEGRAM_REJECTED`，逾時與 5xx 為 `DELIVERY_UNKNOWN`），行為不變。
- 錯誤代碼另有 `SOURCE_NOT_READY`（下月來源尚未建立）、`SYNC_FAILED`（非預期同步錯誤）與 `NOTICE_FAILED`（讀寫 Firestore 等非預期錯誤）；完整對照見 runbook。
- 測試位置：單元測試在 `functions/test/duty-notify.test.cjs`（SVG snapshot 在 `functions/test/snapshots/`），Emulator 整合測試在 `tools/duty-notify-emulator-tests.cjs`，併入 `npm run test:duty-roster`。
- 冪等：AGENTS.md 要求事件 trigger 可冪等重試；本函式不設 `retryCount`，排程重試不會發生，但 Cloud Scheduler 偶發的重複觸發仍可能送出兩則相同通知。此為上文「設計原則」明列可接受的重複來源，不另加鎖或條件寫入。
- 圖片高度：`LAYOUT_LIMIT` 只檢查 Telegram API 上限（寬高合計 10,000、長寬比 20、10 MB）。Telegram 會把照片長邊壓到約 2,560px，名單大量展開時圖片仍會送出但文字縮小；一般月份（每格最多 6 人）高度約 2,400px 以內。
- 下月工作表已建立但沒有任何日期時，沿用 015 記 `SOURCE_EMPTY`（用來抓格式錯誤），不視為尚未建立；改為月底前 7 日預同步後，這種情況每天都會記一次失敗，直到排班者填入日期。
- 版本釘選：`@resvg/resvg-js` 釘 `2.6.2`（不用 `^`）。它是預先編譯的原生模組，換版可能改變排版與換行結果；固定版本讓 SVG／PNG 輸出與 snapshot 測試穩定，升級時需重跑測試並目視確認範例圖。

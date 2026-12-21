---
title: 值班來源驗證操作手冊
type: runbook
id: "015"
status: active
updated: 2026-12-14
---

# 值班來源驗證操作手冊

目標是在正式專案 `noahxdm-eip` 的第二代 Firebase Function（Node.js 22、asia-east1）驗證實際對外連線、執行帳號授權與整月解析。本庫只有這一個 Firebase 專案，正式同步器也會在此以同一執行帳號運作，因此直接在正式環境驗證，結果即為上線條件。實驗只讀兩個來源，回傳彙總數字。以下使用暫時函式名稱 `verifyDutyRosterSources`。2026-12-13 已完成一次驗證並刪除該函式，結果與選定的讀取方式見[計畫的來源驗證結果](../specs/015-monthly-duty-roster/plan.md#來源驗證結果)；來源或授權方式變更時，依本手冊重建並重跑。正式同步、排程與資料寫入見[後端交付清單](../specs/015-monthly-duty-roster/plan.md#後端交付清單)。

## 正式環境的影響控制

暫時函式部署在正式專案，必須同時符合下列條件：

- 部署一律加 `--only functions:verifyDutyRosterSources`，只新增這支函式，不更新、不刪除既有 JSM 函式，也不部署 Firestore、Storage Rules 或 Hosting。
- 函式設為 `invoker: "private"` 且只接受 POST，只有具 Cloud Run Invoker 權限的測試身分能呼叫。
- 函式只讀外部來源，不讀寫 Firestore、Storage，也不呼叫其他函式。回應與日誌只含彙總數字與錯誤代碼。
- 暫時函式放在不合併的實驗分支；驗證結束立即刪除雲端函式，暫時匯出不進入 `main`。
- `SHEET_ID`、`DM_CALENDAR_ID` 寫入 `functions/.env.noahxdm-eip`。此檔已被 `.gitignore` 排除，正式同步器沿用同一組值。

## 1. 備妥授權與來源

1. 以下指令一律明確指定 `--project noahxdm-eip`，不依賴 CLI 目前選取的專案。
2. 在 Google Cloud Console「IAM 與管理 → 服務帳戶」建立 `duty-roster-sync`（完整名稱 `duty-roster-sync@noahxdm-eip.iam.gserviceaccount.com`），作為 runtime service account。建立精靈的三個步驟：
   - 權限：只授予 `Logs Writer`（`roles/logging.logWriter`）。Calendar 不是 IAM 角色，靠第 4 步的日曆分享授權；`Cloud Datastore User` 等正式同步器上線時再加。
   - 具備存取權的主體：將部署者加入「服務帳戶使用者角色」（`roles/iam.serviceAccountUser`），部署時才能指定此帳號執行函式。
   - 不建立金鑰。
3. 在「API 和服務 → 程式庫」搜尋並啟用 `Google Calendar API` 與 `Google Sheets API`。API 是以專案為單位啟用，不在服務帳戶的角色清單裡。測試呼叫者的 Cloud Run Invoker 權限在部署後授予，見第 3 節。
4. 試算表維持「知道連結的人可檢視」時，服務帳號不需個別分享即可用 Sheets API 讀取；若已改為非公開，請試算表擁有者以檢視者分享給上述帳號。DM 日曆擁有者從「設定和共用」將「查看所有活動詳細資料」分享給上述帳號，並從「整合日曆」取得日曆 ID。從現行 DutyRosterService 使用的試算表取得試算表 ID。在 `functions/.env.noahxdm-eip` 填入 `DM_CALENDAR_ID`、`SHEET_ID`。使用執行環境的 ADC，不下載服務帳號金鑰。
5. 先在來源端記下核對基準與時間。2026-12-13 記錄的 2026/12 基準為 31 個日期、9 位班表成員、每天 3 組 DM、共 93 個事件與 19 個不同暱稱。若來源已異動，先由來源擁有者確認並記錄當次基準。

## 2. 準備暫時的 Function

重跑時從 `main` 開不合併的實驗分支，依本節規格重建暫時函式（2026-12-13 使用的實驗分支未推送，已於驗證後刪除）。程式放在 `functions/src/duty-roster-spike/`，由 `functions/src/index.ts` 匯出。函式為第二代 HTTPS `onRequest`，設定 `invoker: "private"`、上述服務帳號、150 秒逾時與單一實例，只接受 POST。實驗月份固定為 2026-12，來源 ID 從部署參數讀取。每次呼叫同時執行以下兩項讀取並分別記錄結果，不讀寫 Firestore。

請求內容（JSON）可選擇：`{}` 或 `{"sheetSource":"sheetsApi"}` 以 Sheets API 讀試算表（正式同步器採用的方式）；`{"sheetSource":"gviz"}` 改用 gviz 作耗時對照；`{"skipCalendar":true}` 只測試算表。服務帳號的存取權杖同時申請 Calendar 與 Sheets 唯讀 scope，切換讀取方式不需重新部署。

| 來源 | 實際請求與解析 | 每次回傳的核對數字 |
| --- | --- | --- |
| 試算表 | 以 ADC 搭配 `spreadsheets.readonly` 呼叫 Sheets `spreadsheets.values.get`，範圍為整張 `'2026/12_班表'`（工作表名稱以單引號包住），`valueRenderOption=UNFORMATTED_VALUE`、`dateTimeRenderOption=SERIAL_NUMBER`。A 欄日期序號以 1899-12-30 為 0 換算，C/D 欄取 On-call、G 欄起取成員與班別，略過非日期列與彙總列。對照用的 gviz 以無憑證 fetch 讀 `https://docs.google.com/spreadsheets/d/{SHEET_ID}/gviz/tq`（`headers=0`、`sheet=2026/12_班表`、`tqx=out:json`），驗證回呼外殼後 JSON.parse，日期取 `Date(y,m-1,d)` | 有效日期列數、不同日期數、成員數、重複或缺少日期數。確認日期為 12/1 至 12/31，並抽核一天的兩格 On-call 與班別 |
| DM 日曆 | 以 ADC 搭配 `calendar.readonly` 呼叫 Calendar `events.list`。日曆 ID 作為單一路徑區段編碼，時間範圍從 `2026-12-01T00:00:00+08:00` 至 `2027-01-01T00:00:00+08:00`，`singleEvents=true`、`orderBy=startTime`、每頁 250 筆，循 `nextPageToken` 讀完。略過取消事件，再依台北開始日過濾跨月資料。以半形斜線切出一至兩位成員，暱稱按同步規則正規化後去重 | 頁數、月內事件數、有效事件數（一至兩人）、逐日組數、不同暱稱數、略過原因與筆數 |

每次保留來源方式、耗時、成功或錯誤代碼，依計畫套用外呼逾時與整月時間預算。回應與日誌只記彙總，不輸出事件原文、人名、憑證或原始回應。[讀取與解析規則](../specs/015-monthly-duty-roster/plan.md#後端同步-cloud-function) · [Sheets values.get](https://developers.google.com/workspace/sheets/api/reference/rest/v4/spreadsheets.values/get) · [Calendar events.list](https://developers.google.com/workspace/calendar/api/v3/reference/events/list)

## 3. 部署並獨立呼叫兩次

準備好上節的函式後，從實驗分支的工作副本根目錄執行。部署設定檔的 predeploy 會自動建置 Functions。

```bash
DUTY_PROJECT=noahxdm-eip
firebase deploy --config firebase.prod.json --project "$DUTY_PROJECT" --only functions:verifyDutyRosterSources
gcloud functions describe verifyDutyRosterSources --gen2 --region=asia-east1 --project="$DUTY_PROJECT" --format='value(serviceConfig.serviceAccountEmail)'
DUTY_URL=$(gcloud functions describe verifyDutyRosterSources --gen2 --region=asia-east1 --project="$DUTY_PROJECT" --format='value(serviceConfig.uri)')
for run in 1 2; do
  curl -sS -X POST "$DUTY_URL" \
    -H "Authorization: Bearer $(gcloud auth print-identity-token)" \
    -H 'Content-Type: application/json' -d '{}' \
    -w '\nHTTP %{http_code}\n' | tee "duty-source-$run.json"
done
```

每次回應包含 `runtime.serviceAccountEmail`（應為 `duty-roster-sync@…`）、`sheet` 與 `calendar` 兩段結果；成功時 HTTP 200，任一來源失敗時 HTTP 502 並附 `errorCode`。結果檔只含彙總數字，不提交到版本庫，記錄後刪除。需要 gviz 耗時對照時，將請求內容改為 `{"sheetSource":"gviz","skipCalendar":true}` 再呼叫兩次。

測試呼叫者若是專案 Owner 或 Editor，已具呼叫權限；其他身分需先授予 Invoker。`invoker: "private"` 在每次重新部署時會移除手動授權，重新部署後要重新授予：

```bash
gcloud functions add-invoker-policy-binding verifyDutyRosterSources --region=asia-east1 --project="$DUTY_PROJECT" --member='user:<測試者 email>'
```

先核對 describe 顯示的執行帳號，再以已獲授權的測試身分呼叫同一部署版本兩次，逐次保存結果。若呼叫本身收到 403 且沒有函式執行紀錄，先檢查呼叫者的 Invoker 權限。若函式已執行但 Calendar 回報 403／404，依錯誤原因核對 API 啟用狀態、日曆 ID、分享對象與權限；若為 scope 不足，檢查 runtime 取得的 OAuth scope，修正後重測。[gcloud functions call](https://docs.cloud.google.com/sdk/gcloud/reference/functions/call)

## 4. 判讀與收尾

以 2026-12-13 記錄的 2026/12 基準逐欄核對（來源已異動時改用第 1 節第 5 步記下的基準）：

| 欄位 | 通過條件 |
| --- | --- |
| `runtime.serviceAccountEmail` | `duty-roster-sync@noahxdm-eip.iam.gserviceaccount.com` |
| `sheet.ok`、`sheet.headerFound` | 皆為 `true` |
| `sheet.distinctDateCount`、`sheet.dateRowCount` | 皆為 31；`duplicateDates`、`missingDates` 為空，`firstDate`／`lastDate` 為 12-01／12-31 |
| `sheet.memberCount` | 9 |
| `sheet.sample` | 與試算表 12/1 列人工比對：On-call 兩格有值，各班別代碼人數一致 |
| `calendar.ok` | `true`，`pageCount` 不超過 10 |
| `calendar.inMonthEventCount`、`calendar.validPairEventCount` | 皆為 93；`invalidTitleCount`、`missingStartCount` 為 0 |
| `calendar.daysWithEvents`、`calendar.pairsPerDayHistogram` | 31 天，直方圖為 `{"3":31}` |
| `calendar.distinctNicknameCount` | 19；`invalidNicknameKeyCount` 為 0 |

### 判讀後的處理

- **通過條件**：Sheets API 與 Calendar API 皆須同一部署版本連續兩次成功、筆數與來源一致。gviz 只作耗時對照，結果不影響判定。
- **Sheets API 授權失敗**：回應 403 時，先確認專案已啟用 Sheets API，再確認試算表是否仍為連結可檢視；已改為非公開時，請擁有者以檢視者分享給服務帳號後重測。
- **仍有差異**：逐一定位來源、日期、標題格式或授權問題，修正後重測。兩個來源皆通過才進入正式同步器實作。
- **留存結果**：在 `main` 開小 PR，更新[計畫的來源驗證結果](../specs/015-monthly-duty-roster/plan.md#來源驗證結果)：日期、基準 commit、專案與部署版本、指令、兩次各來源筆數／耗時、錯誤與最終選用方式。2026-12-13 的結果已記錄；重跑時以新結果覆寫並保留未驗證項目。
- **移除暫時入口**：留存結果後，以 `firebase functions:delete verifyDutyRosterSources --region asia-east1 --project "$DUTY_PROJECT"` 刪除本次暫時函式，核對 CLI 提示的專案與函式名稱，以 `gcloud functions list --regions=asia-east1 --project="$DUTY_PROJECT"` 確認已不存在，再刪除實驗分支（本地與遠端）與結果檔。測試者的 Invoker 手動綁定隨函式刪除一併消失。部署者對服務帳號的 `roles/iam.serviceAccountUser` 與服務帳號本身保留，正式同步器部署時仍需要。正式同步器沿用已驗證的服務帳號、日曆分享與參數。

# v10 程式驗證

日期：2026-11-17（Asia/Taipei）。分支：`codex/implement-v10-design`。基準：`0a31fb3`。

## 自動驗證

| 檢查 | 結果 |
| --- | --- |
| `npm test -- --watch=false` | 379 通過、87 跳過；ChromeHeadlessNoSandbox |
| `npx ng test --watch=false --browsers=ChromeHeadlessNoSandbox --include='src/app/evaluation/testing/*.spec.ts' --karma-config=karma.evaluation-integration.conf.cjs` | 使用既有本機Firestore Emulator，77通過；部分既有規則案例有no expectations警告 |
| `npm run build` | 通過，產物 dist/angular-eip |
| `git diff --check` | 通過 |
| 165 SVG XML解析與本地圖面SHA256 | 通過 |

正式編譯警告：initial 2.51 MB，超出2.50 MB警告預算10.99 kB；attribute-report樣式4.21 kB，超出4 kB警告預算206 bytes。未提高預算或改套件版本。一般測試的87個跳過案例不算通過；考評77個整合案例另外啟用執行，其他整合套件未在此驗證。

新增測試覆蓋登入／註冊輸入與錯誤保留、防重送、授權待載入、篩選草稿取消隔離／日期邊界、餐費失敗保留草稿、同仁排序方向、月結算防重送／錯誤復原、四種快捷日期與自訂日期。

## 瀏覽器驗證

Chrome，桌面1440×1000、手機390×900；考評表單追加320×800。使用本機Auth／Firestore／Storage Emulator及合成帳號與資料。主畫面逐路由檢視，不代表每一個業務分支都人工重走。

- 登入／註冊：桌面雙欄及手機單欄；錯誤與輸入保留由單元測試補足。
- 首頁：六筆合成申請、頁籤、實際日期摘要；手機底部導覽與新增操作。
- 篩選：不完整／反向日期不可套用，取消保留原清單；取消焦點回到篩選按鈕。手機底部面板重取截圖。
- 統計：手機完整11種時數項目、CSV／結算入口；本月結算禁止。結算非同步失敗／重送由回歸測試驗證。
- 同仁：詳情可開啟；降冪後切到到職日期，兩控制項仍為startDate／desc。
- 考評：已填預覽含11個唯讀區塊、0輸入，關閉後焦點回原按鈕；320px無水平溢出，分數按鈕約48.8×48px。
- 餐費：唯讀詳情沒有儲存／匯入操作；四個補助／餐費手機頁面scrollWidth均390。
- 值班：桌面可見、手機可展開（aria-expanded=true）及關閉。此服務仍讀既有Google班表；含真實班表的證據僅保存在本機暫存給審查，不加入版本庫。首頁提交截圖為關閉值班後狀態。

## 重現環境

1. `npx firebase emulators:start --config firebase.local.json --only auth,firestore,storage --project noahxdm-eip`
2. `node tools/v10-seed-emulator.cjs`，再執行 `node tools/v10-seed-route-fixtures.cjs`。腳本強制loopback emulator；只建立合成測試資料。固定資料日期2026-11-17，其他日期驗證可使用自訂區間。
3. `npx ng serve --host 127.0.0.1 --port 4200`
4. 本機帳號 `v10-admin@example.test`，密碼 `V10-test-only-2026`；僅測試用，非正式憑證。

## 限制

- 未宣稱163張設計板逐張像素相等；未執行comp-diff或自動設計偵測器。
- 未做真實螢幕閱讀器、所有路由200%縮放、所有角色與失敗分支的人工驗證。
- 本次未部署、未推送或合併分支。無資料庫規則與後端算法變更。
- 最終設計系統見根目錄 DESIGN.md；核定規格與設計來源見 docs/design/v10。

## 截圖索引

以下圖片為本機開發版驗證證據，並非設計稿。
- [codelab-desktop](codelab-desktop.jpg)
- [codelab-mobile](codelab-mobile.jpg)
- [cycles-desktop](cycles-desktop.jpg)
- [cycles-mobile](cycles-mobile.jpg)
- [evaluation-form-320](evaluation-form-320.jpg)
- [evaluation-form-desktop](evaluation-form-desktop.jpg)
- [evaluation-form-mobile](evaluation-form-mobile.jpg)
- [evaluation-preview-mobile](evaluation-preview-mobile.jpg)
- [filter-mobile](filter-mobile.jpg)
- [home-desktop](home-desktop.jpg)
- [home-mobile](home-mobile.jpg)
- [login-desktop](login-desktop.jpg)
- [login-mobile](login-mobile.jpg)
- [meal-stats-desktop](meal-stats-desktop.jpg)
- [meal-stats-mobile](meal-stats-mobile.jpg)
- [meals-desktop](meals-desktop.jpg)
- [meals-mobile](meals-mobile.jpg)
- [overview-desktop](overview-desktop.jpg)
- [overview-mobile](overview-mobile.jpg)
- [profile-desktop](profile-desktop.jpg)
- [profile-mobile](profile-mobile.jpg)
- [register-desktop](register-desktop.jpg)
- [register-mobile](register-mobile.jpg)
- [report-desktop](report-desktop.jpg)
- [report-mobile](report-mobile.jpg)
- [stats-mobile](stats-mobile.jpg)
- [subsidy-desktop](subsidy-desktop.jpg)
- [subsidy-mobile](subsidy-mobile.jpg)
- [subsidy-stats-desktop](subsidy-stats-desktop.jpg)
- [subsidy-stats-mobile](subsidy-stats-mobile.jpg)
- [system-desktop](system-desktop.jpg)
- [system-mobile](system-mobile.jpg)
- [tasks-desktop](tasks-desktop.jpg)
- [tasks-mobile](tasks-mobile.jpg)
- [users-desktop](users-desktop.jpg)
- [users-mobile](users-mobile.jpg)
- [users-sort-mobile](users-sort-mobile.jpg)

## 獨立審查結果

初次 disposition: fix，指出日期摘要、排序方向同步、結算操作狀態及證據範圍四項問題。修正後由同一獨立審查者重新評分，四項均 resolved，最終 disposition: ship。此結論僅涵蓋上述四項修正，不代表全部路由的所有互動／可及性分支或像素精確度驗收。DESIGN.md 與 .impeccable/design.json 已保存最終系統。

[視窗寬度量測](viewport-measurements.json) 是部分路由的DOM量測紀錄；截圖索引才是完整主畫面清單。值班桌面證據為載入失敗及重試狀態，手機證據為成功展開；未將任何真實班表姓名加入截圖提交。

## 後續程式審查修正（2026-11-17）

- 頭像：導覽列與同仁卡片在姓名缺漏、null 或空字串時顯示「人」，避免 CodeLab 建立的未完整帳號造成模板例外。
- 自訂日期：以日比較起訖與允許範圍，避免最早可選日因 minDate 保留時分秒而無法套用；測試涵蓋含時間的邊界、邊界當天與越界日期。
- 手機排序：餐費清單及補助四個頁籤新增排序欄位與方向選單，欄位與各表原有可排序欄位一致。每張表連接自己的 MatSort，桌面表頭與手機控制共用狀態，資料更新時重新連接。
- `npm test -- --watch=false`：383 通過、87 跳過。新增頭像實際模板與資料列排序回歸測試，驗證升降冪、原始順序、表頭同步、資料替換及表格間隔離。
- `NG_BUILD_MAX_WORKERS=2 npx ng build`：沙箱外執行通過；initial 2.51 MB，超出警告預算11.04 kB；attribute-report樣式仍超出206 bytes。先前沙箱內建置以exit 134中止，未視為成功。
- `git diff --check`：通過。本輪未重新執行瀏覽器逐路由截圖或考評 Emulator 整合測試。


## 後續待辦完成（2026-11-17）

- 補助申請人排序改以顯示姓名使用 `Intl.Collator('zh-TW')` 比較；姓名資料載入及改名時重新建立排序來源，缺漏姓名使用與畫面相同的 `-`。全部／我的／待審核／筆電分期四個來源均使用相同邏輯。
- 移除出勤清單已無模板對應的 ViewChild、舊日期事件、欄位清單與未使用 Material 模組；月統計的舊 chip 狀態一併移除。兩個屬性報告元件移除已停用的自動捲動計時器及 hover 事件，保留切換週期後回到評語頂端的行為。
- 合併報告重複樣式、移除無效及未使用選擇器。維持原預算：最終 production build 通過且沒有預算警告，initial 2.48 MB，報告樣式低於4 kB；沒有提高 angular.json 的預算。
- `npm test -- --watch=false`：384 通過、87 跳過。新增測試涵蓋四個資料來源的姓名升降冪、日期排序不受影響、原始順序、延遲載入姓名、改名與缺漏姓名。
- `NG_BUILD_MAX_WORKERS=2 npx ng build` 與 `git diff --check`：通過。此次未重跑考評 Emulator 整合套件；以上是本輪結果，前述歷史驗證數字保留供追溯。

### 手機與鍵盤回歸

本機 Chrome／Auth、Firestore Emulator，390×900及320×800。先執行既有 `tools/v10-seed-emulator.cjs`，再執行 `node tools/v10-seed-sort-fixtures.cjs`（強制loopback，加入當月合成資料；UID與姓名順序刻意相反）。本機Emulator另有既存資料，本次截圖僅保存合成餐費資料。

- 全部申請：申請人升降冪可正確反轉 Amy／Zoe 的順序，沒有依UID排序。
- 我的申請：日期升冪由11月10日排列至11月11日。
- 待審核：可獨立選擇申請人排序；不沿用其他表格的排序器。
- 筆電分期未領完：可載入並依姓名降冪排序，Zoe在Amy之前；原篩選停用行為保留。
- 餐費：當日合計升冪100→110、降冪110→100。
- 鍵盤：Enter開啟／選取、方向鍵及Home／End切換、Tab移到排序方向、Escape關閉選單；頁籤可用方向鍵及Enter切換。
- 補助與餐費兩頁在320px及390px的document scrollWidth均等於視窗寬，沒有水平溢出；驗證後已還原瀏覽器視窗設定。
- [餐費手機排序截圖](meals-sort-mobile.jpg)。此回歸範圍不等同所有路由或所有角色的完整可及性驗收。


## 2026-11-17 使用者五項版面覆核修正

- 首頁 grid 第一列固定依標題內容高度排列，避免側欄高度分配到標題列，導致空資料工作區下移。1440×1000 實測上個月 0 筆與月統計 2 位同仁時，工作區頂端皆為 216px。
- 月統計期數欄位改為動態 subscript 高度；期數、下載 CSV、結算三個控制項中心皆為 y=317px。
- 同仁桌面表與手機卡直接顯示生日、離職日期；保留原有離職者生日遮蔽規則。排序欄位與方向改用 Material select，統一箭頭與內距。此為使用者要求的設計適配，原始 SVG 不變。
- 個人資料依 profile.svg 調整為置中內容、膠囊分頁、左側頭像與更換入口、桌面雙欄表單；320px 實測為 288px 單欄，頁面 scrollWidth=320px。
- 考核週期依 cycles.svg 改為桌面摘要表／手機卡片，原指派、截止日、發布入口整合至每列週期選單。已確認選單三項入口。
- 評核總覽依 overview.svg 改為完成率、摘要表與按需展開明細；原始分數、排名及重算操作保留。未載入考評表時明示異常資訊待展開檢視，避免誤報無異常。390px 實測 scrollWidth=390px；展開後可見六項分數及原型資訊，亦可收合。

驗證使用本機 Firebase emulator 合成帳號與資料；沒有執行結算、發布或重算。此次未另實測已關閉週期的選單狀態及所有表單提交流程。

- 最終單元測試：384 通過、87 跳過。
- 正式建置：成功；無編譯警告。
- `git diff --check`：通過。
- 畫面證據：[同仁](users-fields-desktop.jpg)、[個人資料](profile-layout-desktop.jpg)、[考核週期](cycles-layout-desktop.jpg)、[評核總覽桌面](overview-layout-desktop.jpg)、[評核總覽手機](overview-layout-mobile.jpg)。

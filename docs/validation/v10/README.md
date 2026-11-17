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

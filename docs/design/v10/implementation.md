# v10 實作與驗證

> 本文件記錄 v10 當時的實作。之後的差異設計與實作見 [v11](../v11/v11-spec.md)（補助申請、餐費、同仁等列操作與浮層）與 [v12](../v12/v12-spec.md)（個人資料、使用者歷程、個人餐費統計）；下表中被取代的描述以新版為準。

來源：Codex 對話 01a1da78-160c-7381-997e-94dd09ae6ffc。設計與程式基準 0a31fb3（4.6.1），範圍為完整 v10 含 13 項路由。

原始規格、決策、索引及 163 張 SVG 保存在本目錄。SVG 內重複的原羽毛 logo 改為相對 assets/logo.png，圖面內容不變。PNG 為相同 SVG 的渲染，不重複存入。

## Direction contract

THESIS：Operate；讓同仁一次完成一件工作，使用分頁與詳情降低首屏負擔。
OWN-WORLD：Material 3 Expressive、Azure & Blue、羽毛 LOGO、白色工作區、48px 操作。
STORY：辨識目前頁面與條件，處理申請、查閱資訊，保留權限與狀態回饋。
FIRST VIEWPORT：桌面 48px 共用邊界、主工作區與值班／同仁側欄；手機 24px 邊界、值班摘要及底部三項導覽。登入／註冊桌面雙欄，手機聚焦表單。
FORM：seed: none (pinned)；使用者指定「根據最後的 v10 版本」。
FINISH：unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance

## 實作決策

- 不升級套件、不改資料庫或新增路由。
- 使用 Material 的 tab、menu、dialog 保持鍵盤與焦點行為。
- 桌面／手機共用真實資料與服務；設計樣本不進入產品。
- 每筆 commit 訊息包含「改動範圍」與「驗證結果」。
- 未追蹤的 .agents/ 是既有使用者檔案，不納入提交。

## 最終實作範圍

| 路由／工作區 | 實作與保留行為 |
| --- | --- |
| 首頁 | 申請／月統計、桌面側欄、手機值班摘要、三項底部導覽；原服務、歷程、附件及權限保留 |
| Login／Register | 核定插圖、雙欄／單欄、驗證與忙碌／錯誤狀態、授權載入區分 |
| CodeLab | 登入／註冊／重設分頁、忙碌／結果回饋；已登入時顯示登出 |
| Users | 桌面摘要與手機標籤卡、完整詳情、共同欄位／方向排序狀態 |
| SystemConfig | 兩欄欄位與 48px 選項列、載入／失敗狀態、欄位錯誤與忙碌回饋，原授權與出勤規則；路由加上 adminGuard |
| MyProfile | 置中內容、膠囊分頁、桌面雙欄／手機單欄表單、可操作頭像 |
| Subsidy/List | 表單與歷程保留、手機卡、篩選區及無資料狀態 |
| Subsidy/Stats | 年度與我的／系統統計，手機重排 |
| Subsidy/Meals | 桌面表／手機卡、匯入確認與錯誤說明、儲存防重送 |
| Subsidy/Meals/MyStats | 個人年度餐費統計與手機明細 |
| evaluation/tasks | 待填／已填、唯讀完整預覽、原焦點還原 |
| evaluation/tasks/:assignmentId/form | 十題及整體回饋保留；手機評分兩列、至少48px觸控高度 |
| evaluation/my-report | 六項0–10分數及精確值、歷史數值表、手動閱讀評語 |
| evaluation/admin/cycles | 已改為 v11：狀態 chip、完成率進度條、列「⋯」選單、發布確認 Dialog、手機 Extended FAB |
| evaluation/admin/overview | 已改為 v11：頁首 outlined 週期操作選單、完成率進度條、Segmented 分數模式、整列展開明細（v10 overview-detail）、確認 Dialog，沿用權限 |

## 實作適配決策

- Angular Material 元件負責焦點、選單、分頁及彈窗；不以靜態設計板替代互動控制項。
- 評分在窄手機使用5欄×2列，避免10欄按鈕被壓縮；320px實測按鈕48.8×48px。
- 手機資料表保留語意標籤、改為卡片排列；歷史比較表可在自身區域橫向捲動。
- 篩選草稿僅按套用後生效；快捷日期顯示實際起訖，週一為每週起點，與既有查詢邊界一致。
- 依 2026-11-17 使用者覆核，同仁簡表直接顯示生日與離職日期，讓排序結果可直接檢視；其他資料仍保留完整詳情。排序欄位與方向使用 Material 選單，維持同步。
- 月結算保留本月禁止規則，增加入口防重送與失敗提示；不變更統計算法。
- 對話框最大寬為視窗減32px、高90dvh。手機篩選採底部面板。
- 原始SVG的logo引用去重；來源原雜湊與本地雜湊分開保存。登入／註冊插圖直接取核定SVG向量，不新增第三方素材。
- 原始 verification.md 是設計階段紀錄；程式結果以 ../../validation/v10/README.md 為準。

## 驗收界線

所有路由已有實作與桌面／手機主畫面截圖，但不等同163張設計狀態逐張像素驗收。詳細測試結果、獨立審查範圍、編譯警告與未覆蓋項目見 [程式驗證報告](../../validation/v10/README.md)。

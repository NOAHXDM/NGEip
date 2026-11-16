# v10 實作與驗證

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

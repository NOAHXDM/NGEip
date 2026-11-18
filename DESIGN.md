---
name: NGEip Azure & Blue（v10–v12）
description: 依 v10 基礎與 v11／v12 差異設計實作的企業工作介面
colors:
  primary: "#005cbb"
  tonal: "#d8e8ff"
  background: "#f3f7fd"
  surface: "#ffffff"
  text: "#172b46"
  secondary: "#52647b"
  outline: "#748399"
  divider: "#dce5f1"
  error: "#ba1a1a"
typography:
  body:
    fontFamily: '"Noto Sans TC", "PingFang TC", sans-serif'
    fontSize: "16px"
    lineHeight: 1.55
rounded:
  input: "12px"
  dialog: "24px"
spacing:
  small: "8px"
  compact: "16px"
  content: "24px"
  desktop: "48px"
components:
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.surface}"
    height: "48px"
---

## Overview

以核定的 Material 3 Expressive、Azure & Blue 和原羽毛標誌為視覺基礎。目標是讓同仁辨識條件、完成申請、查看狀態與資料。設計來源依 [v12 規格](docs/design/v12/v12-spec.md) > [v11 規格](docs/design/v11/v11-spec.md) > [v10 規格](docs/design/v10/v10-spec.md) 的順序適用；v10 路由實作記錄於 [實作文件](docs/design/v10/implementation.md)。

## Colors

**狀態可讀規則。** 主色用於操作與選取，淡藍用於選取底色；白色承載工作內容。核准、待審及錯誤同時提供文字，不只靠顏色。

## Typography

中文正文使用前述系統字體堆疊；未新增遠端中文字型依賴。頁面標題通常桌面 36px、手機 30px。次要說明使用 14px 或 16px，保持文字對比。

## Layout

桌面共用邊界 48px，手機 24px，寬度小於 360px 時工作區縮為 16px。手機導覽切換點為 767px；首頁於 1199px 以下改為單欄。底部導覽及新增申請浮動按鈕保留安全區和內容空間。

首頁以申請／統計分頁組織主工作區，桌面值班／同仁側欄位於右側；手機值班可展開。登入與註冊桌面雙欄、手機表單單欄。資料表在手機保留欄位標籤；適合比較的歷史數據保留可橫向捲動表格。

## Elevation & Depth

白色卡片搭配細邊界，卡片不依賴大陰影。Material 選單與對話框保留浮層層級。避免將固定浮層遮住頁尾及主要操作。

## Shapes

輸入框使用小圓角，對話框使用較大的圓角。主要按鈕採 Material 膠囊形狀，標準操作高度 48px。評分按鈕在手機採兩列，每個實際按鈕至少 48px 高。

## Components

- 首頁出勤篩選使用草稿：取消不套用，確認才變更清單。補助申請與每日餐費的篩選沿用原即時套用，桌面在列內下拉，手機以底部面板呈現並以「完成」關閉。
- 列操作（v11）：一列有兩個以上操作時使用錨定的「⋯」選單，表頭重述對象，順序為檢視 → 修改 → 分隔線 → 決策；會開確認的項目名稱加「…」，危險項目用錯誤色。列的主要檢視以整列點擊＋尾端箭頭呈現（同仁、餐費、個人餐費月份）。
- 浮層（v11）：確認型 Dialog 只有「取消」＋一個主要動作、不放 ✕；閱讀型 Dialog 只有右上 ✕。手機底部面板共用 `app-bottom-sheet-panel`。
- 對話框限制為視窗寬減 32px，最大高度 90dvh；沿用 Material 焦點陷阱與關閉後焦點還原。
- 狀態一律以圖示＋文字 chip 呈現（待審核、已核准、已拒絕等），金額與數字靠右並使用 tabular 數字；tonal 底色只用於可操作或已選取元素。
- 表單（v12）：未修改時停用「儲存變更」，修改欄位標示「已修改」，「取消變更」還原至最後儲存值；手機有修改時儲存列固定於底部導覽上方。管理員專屬操作集中在帶框的「管理員工具」區。
- 登入、註冊、餐費及系統設定儲存顯示忙碌狀態，失敗保留輸入。授權載入、失敗與未啟用分開呈現。
- 屬性報告提供六項 0–10 橫條及精確數值；評語、歷史趨勢與使用者歷程按需展開，文字回饋由使用者捲動，不自動移動。使用者歷程為單欄時間軸、依年份分組並可依來源篩選。
- 預覽考評呈現十題與整體回饋，唯讀、不提供可編輯輸入。

## Do's and Don'ts

**資料完整規則。** 摘要可減少首屏欄位，但完整內容、歷程與權限操作必須能從詳情到達。

保持可見焦點、表單標籤、錯誤文字與減少動態效果偏好。不得以設計假資料取代真實服務。原 logo 保持不變；登入／註冊插圖來自核定 SVG 的原有向量圖形，保存在 public/illustrations，未使用外部生成圖片。

本文件描述已實作設計。v11 的考核週期管理與評核總覽稿尚未實作，仍為 v10 版面。v10 的測試及未涵蓋項目以 [驗證報告](docs/validation/v10/README.md) 為準。

---
name: NGEip v10 Azure & Blue
description: 依已核定完整 v10 實作的企業工作介面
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

以核定的 Material 3 Expressive、Azure & Blue 和原羽毛標誌為視覺基礎。目標是讓同仁辨識條件、完成申請、查看狀態與資料。來源與完整決策保留於 [v10 規格](docs/design/v10/v10-spec.md)，路由與調整記錄於 [實作文件](docs/design/v10/implementation.md)。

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

- 篩選對話框使用草稿；取消不套用，確認才變更清單。手機以底部面板顯示。
- 對話框限制為視窗寬減 32px，最大高度 90dvh；沿用 Material 焦點陷阱與關閉後焦點還原。
- 登入、註冊、餐費及系統設定儲存顯示忙碌狀態，失敗保留輸入。授權載入、失敗與未啟用分開呈現。
- 屬性報告提供六項 0–10 刻度及精確數值，文字回饋由使用者捲動，不自動移動。
- 預覽考評呈現十題與整體回饋，唯讀、不提供可編輯輸入。

## Do's and Don'ts

**資料完整規則。** 摘要可減少首屏欄位，但完整內容、歷程與權限操作必須能從詳情到達。

保持可見焦點、表單標籤、錯誤文字與減少動態效果偏好。不得以設計假資料取代真實服務。原 logo 保持不變；登入／註冊插圖來自核定 SVG 的原有向量圖形，保存在 public/illustrations，未使用外部生成圖片。

本文件描述已實作設計；測試及未涵蓋項目以 [驗證報告](docs/validation/v10/README.md) 為準。

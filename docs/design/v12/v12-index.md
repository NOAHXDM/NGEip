# 第十二版：差異畫面索引

交付日期 2026-11-18。共 **8 張設計板**：7 張畫面（桌面 1440＋手機 390）與 1 張總覽。未列出的畫面沿用 [v11](../v11/v11-index.md)；v11 未涵蓋的沿用 [v10](../v10/v10-index.md)。

[可搜尋圖庫](gallery.html) · [本版規格與互動決策](v12-spec.md) · [審視總覽](v12-changes.svg)

## /MyProfile

| 畫面 | 觸發 | 返回與行為 | 取代 v10 |
|---|---|---|---|
| [基本資料](profile.svg) | 進入頁面 → 修改欄位 | 儲存變更／取消變更；未修改時停用儲存 | profile、profile-avatar 的按鈕層級 |
| [特休](profile-leave.svg) | 切換「特休」 | 管理員工具僅管理員；年度結算沿用 profile-settle 確認 | profile-leave |
| [補助額度](profile-limits.svg) | 切換「補助額度」 | 唯讀；缺少到職日沿用 profile-no-start-date | profile-limits |
| [通知](profile-notifications.svg) | 切換「通知」 | 五種狀態僅換 chip 與動作（見規格表） | profile-notifications-* 的版面 |

## /evaluation/my-report

| 畫面 | 觸發 | 返回與行為 | 取代 v10 |
|---|---|---|---|
| [使用者歷程](report-timeline.svg) | 展開「使用者歷程」面板 | 唯讀；附件下載；載入更早歷程 | report-timeline |

## /Subsidy/Meals/MyStats

| 畫面 | 觸發 | 返回與行為 | 取代 v10 |
|---|---|---|---|
| [個人餐費統計](meal-my-stats.svg) | 進入頁面 | 返回連結回 /Subsidy/Meals；年度下拉即時切換 | meal-my-stats |
| [月明細](meal-month.svg) | 點擊月份列 | ✕／Escape 關閉，焦點回到該列 | meal-month |

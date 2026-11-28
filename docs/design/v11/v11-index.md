# 第十一版：差異畫面索引

依據分支 `codex/implement-v10-design`（v10 實作），交付日期 2026-11-17。共 **14 張設計板**：12 張畫面（桌面 1440＋手機 390）與 2 張規範／總覽。未列出的畫面沿用 [v10 索引](../v10/v10-index.md)。

[可搜尋圖庫](gallery.html) · [本版規格與互動決策](v11-spec.md) · [審視總覽](v11-changes.svg) · [列操作與浮層規範](v11-menu-spec.svg)

## 規範

| 畫面 | 內容 | 取代 v10 |
|---|---|---|
| [v10 審視與修正總覽](v11-changes.svg) | 7 項問題（P1–P3）與修正方向 | — |
| [列操作與浮層規範](v11-menu-spec.svg) | 選單結構、浮層選擇表、補助選單權限矩陣 | — |

## /Subsidy/List

| 畫面 | 觸發 | 返回與行為 | 取代 v10 |
|---|---|---|---|
| [補助申請](subsidy-list.svg) | 進入頁面（所有申請） | 狀態 chip、列內篩選、「⋯」；Tab 權限不變 | subsidy-list-all／mine／pending／outstanding 的版面 |
| [申請列操作選單](subsidy-row-menu.svg) | 點擊當筆「⋯」 | Escape／點擊外部關閉，焦點回「⋯」；項目依權限顯示 | subsidy-actions |
| [篩選補助](subsidy-filter.svg) | 點擊類型下拉（桌面）／篩選（手機） | 選值立即生效；手機「完成」關閉面板 | subsidy-filter、subsidy-types 的觸發位置 |
| [核准補助申請](subsidy-approve.svg) | 選單 → 核准… | 取消回列表；核准成功出現 Snackbar | subsidy-approve |
| [拒絕補助申請](subsidy-reject.svg) | 選單 → 拒絕… | 取消回列表；不新增原因欄位 | subsidy-reject |
| [稽核記錄](subsidy-history.svg) | 選單 → 查看歷史 | ✕／Escape 關閉 | subsidy-history |
| [筆電分期記錄](subsidy-installments.svg) | 選單 → 分期記錄 | ✕ 關閉；自訂金額沿用 subsidy-installment-custom | subsidy-installments |

## /Subsidy/Meals

| 畫面 | 觸發 | 返回與行為 | 取代 v10 |
|---|---|---|---|
| [每日餐費記錄](meals.svg) | 進入頁面 → 點擊當日「⋯」（管理員） | 整列點擊進入詳情；「⋯」僅管理員 | meals、meals-actions、meals-filter 的期間切換 |

## /evaluation/admin/cycles

| 畫面 | 觸發 | 返回與行為 | 取代 v10 |
|---|---|---|---|
| [考核週期管理](cycles.svg) | 進入頁面 → 點擊週期「⋯」 | 各項沿用原 Dialog；已關閉週期停用修改截止日期與發布 | cycles、cycles-actions、cycles-closed 的選單 |

## /evaluation/admin/overview

| 畫面 | 觸發 | 返回與行為 | 取代 v10 |
|---|---|---|---|
| [評核總覽](overview.svg) | 進入頁面 | 整列展開明細；Segmented 切換分數模式 | overview、overview-ranking 的工具列 |
| [週期操作](overview-operations.svg) | 點擊「週期操作」 | 各項沿用 overview-confirm-* | overview-operations |

## /Users

| 畫面 | 觸發 | 返回與行為 | 取代 v10 |
|---|---|---|---|
| [同仁](users.svg) | 進入頁面 | 整列進入 users-detail | users |

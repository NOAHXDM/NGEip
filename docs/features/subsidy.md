---
title: 補助
type: feature
status: shipped
updated: 2026-12-12
related:
  - src/app/subsidy/
---

# 補助

## Training + AI Tool 補助額度

- Training 與 AI Tool 依員工到職日週年期間共用一個 24,000 額度池。
- 兩種類型皆無個別子上限，任一類型都可使用尚未被另一類型占用的全部剩餘額度。
- 額度只計入該週年期間內狀態為 `approved` 的 `approvedAmount`；pending 與 rejected 申請不占用額度。
- 個人資料的「補助額度」頁籤僅顯示一張「Training + AI Tool」卡片，以雙色區分兩類已使用金額。
- 「補助額度」內所有補助進度條統一使用 8px 高度，與 Training + AI Tool 共用池進度條維持一致的視覺粗度。
- 共用剩餘額度公式為 `max(0, 24,000 − Training 已核准金額 − AI Tool 已核准金額)`。

## 筆電補助分期追蹤

- 管理員可在 `/Subsidy/List` 的「筆電分期未領完」Tab 集中查看已核准、但尚未完成所有預定分期的筆電補助申請。
- 清單依發票金額計算既有筆電補助分期計畫，並即時監聽各申請的 `installments` 子集合；完成最後一期後，該筆申請會自動移出清單。
- 此 Tab 固定呈現全體待領完紀錄，不套用補助類型或日期條件；切換進入時會停用並關閉篩選面板，但保留原篩選值，返回其他 Tab 後可繼續使用。
- 每筆紀錄保留申請歷史與分期記錄入口，方便管理員直接檢視稽核軌跡或登錄下一期款項。

## 相關規格

- [004 Training + AI Tool 共用補助池](../specs/004-training-ai-shared-pool/spec.md)

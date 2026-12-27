---
title: 補助
type: feature
status: shipped
updated: 2026-12-27
related:
  - src/app/subsidy/
---

# 補助

## Training + AI Tool 補助額度

- Training 與 AI Tool 依員工到職日週年期間共用一個額度池：2027-01-01 起為 48,000（之前為 24,000），生效當下的週年期間直接套用新上限，已核准金額照常計入。
- 兩種類型皆無個別子上限，任一類型都可使用尚未被另一類型占用的全部剩餘額度。
- 額度只計入該週年期間內狀態為 `approved` 的 `approvedAmount`；pending 與 rejected 申請不占用額度。
- 個人資料的「補助額度」頁籤僅顯示一張「Training + AI Tool」卡片，以雙色區分兩類已使用金額。
- 「補助額度」內所有補助進度條統一使用 8px 高度，與 Training + AI Tool 共用池進度條維持一致的視覺粗度。
- 共用剩餘額度公式為 `max(0, 共用上限 − Training 已核准金額 − AI Tool 已核准金額)`。

## Health Check 補助額度

- 終身累計制（水桶模型）：每滿一年（到職週年日）增加額度，可用餘額超過上限的部分拋棄。
- 2027-01-01 起每年增加 7,500、餘額上限 15,000（之前為 6,000／12,000），並從到職日起全部依新規則重算。
- 額度政策依生效日自動切換，定義於 `SUBSIDY_LIMIT_POLICIES`（`src/app/services/subsidy-limit.service.ts`）。

## 補助申請建立

- 補助申請只能以 `pending` 建立（管理員亦同），由 Firestore Rules 驗證；可代其他同仁申請。

## 餐費紀錄與統計

- 每日一筆紀錄（`mealSubsidies/{yyyy-MM-dd}`），僅管理員可寫；新增或改日期時若該日已有紀錄則拒絕，須改為編輯該日紀錄。
- 儲存紀錄與個人月統計（`userMealStats/{uid}_{yyyy-MM}`）在同一交易完成：先扣回該紀錄原有餐點，再加入新餐點；改日期時刪除原紀錄。
- 餐數以餐點筆數計算，同一人同一天可有多筆，0 元餐點也計入；當月沒有餐點時刪除該月統計。

## 筆電補助分期追蹤

- 管理員可在 `/Subsidy/List` 的「筆電分期未領完」Tab 集中查看已核准、但尚未完成所有預定分期的筆電補助申請。
- 清單依發票金額計算既有筆電補助分期計畫，並以一個 collection group 監聽取得接近完成的 `installments`（期數 ≥ 最短計畫期數 − 1）；完成最後一期後，該筆申請會自動移出清單。
- 結清與否以已記錄筆數判斷。由於只讀最後幾期，筆數由期數推算：兩人同時記錄同一期而重號時結果仍正確；連續多次同時記錄、或在 Console 直接改刪分期資料時可能誤判。
- 系統統計與筆電排行以 `receivedDate` 年度範圍的 collection group 查詢計算；與餐費年度統計相同，開啟期間會即時更新，排行榜沿用同一份監聽，不重複讀取。
- 此 Tab 固定呈現全體待領完紀錄，不套用補助類型或日期條件；切換進入時會停用並關閉篩選面板，但保留原篩選值，返回其他 Tab 後可繼續使用。
- 每筆紀錄保留申請歷史與分期記錄入口，方便管理員直接檢視稽核軌跡或登錄下一期款項。
- 上述查詢依賴 `firestore.indexes.json` 的 `installments` 單一欄位索引，須先於前端部署，見[正式部署檢查清單](../runbooks/deployment.md)。
- `installments` 在職同仁皆可讀取（含跨申請的 collection group 查詢），僅管理員可新增，不可修改或刪除。

## 相關規格

- [004 Training + AI Tool 共用補助池](../specs/004-training-ai-shared-pool/spec.md)
- [017 2027 年補助上限調整](../specs/017-subsidy-limits-2027/spec.md)

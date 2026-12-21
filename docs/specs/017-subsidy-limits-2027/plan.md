---
title: "2027 年補助上限調整實作計畫"
type: plan
id: "017"
status: active
updated: 2026-12-21
related:
  - src/app/services/subsidy-limit.service.ts
supersedes: []
---

# 2027 年補助上限調整實作計畫

## 技術設計

在 `subsidy-limit.service.ts` 新增依生效日排序的 `SUBSIDY_LIMIT_POLICIES` 與 `getSubsidyLimitPolicy(at)`，每筆政策包含：

- `effectiveFrom`：生效日（本地時間 00:00，含當日）
- `trainingAiSharedLimit`
- `healthCheckYearlyIncrement`
- `healthCheckMaxAvailable`

`getSubsidyLimitPolicy` 回傳 `effectiveFrom <= at` 的最後一筆政策。

`SubsidyLimitService` 原本的固定欄位 `subsidyLimits` 改為 `buildSubsidyLimits(policy)`。`getUserSubsidyLimitStatus` 在資料到達時取得當下政策，並傳給：

- `calculateTrainingAiSharedQuota(training, aiTool, totalLimit)`：新增 `totalLimit` 參數，預設為當下政策值。
- `calculateHealthCheckBalance(..., yearlyIncrement, maxAvailable, today)`：新增 `today` 參數，讓計算基準日可測試；水桶模型以當下政策從到職日起全部重算（FR-003）。

移除原本的 `TRAINING_AI_SHARED_LIMIT` 常數；卡片說明文字改用計算結果的 `totalLimit`。`profile-view.ts` 的 `limitRuleNote` 本來就讀取 `totalLimit`／`annualLimit`，不需修改。

## 生效時間

政策依使用者裝置的本地時間切換，部署時間不影響數值，在 2026-12-31 或更早部署皆可。限制如下：

- 部署前已開啟的頁面要重新整理才會載入新版程式。
- 政策在每次統計資料送達時重新取得；頁面跨過 2027-01-01 00:00 持續開啟且期間資料沒有變動時，會維持舊數值，直到資料更新或重新整理。
- 裝置時區或時鐘設定錯誤時，切換時間會跟著偏移；額度只用於顯示，不影響寫入權限。

## Firebase 影響

- 不新增或修改集合與欄位，不需資料遷移。
- 不增加 Firestore 讀寫次數，查詢與索引不變。
- Security Rules 不需變更：額度只在前端讀取後計算，寫入權限不變，也不做超額阻擋（FR-005）。

## 測試策略

單元測試（`subsidy-limit.service.spec.ts`）：

- `getSubsidyLimitPolicy` 在 2026-12-31 23:59:59.999 與 2027-01-01 00:00 的邊界。
- Training + AI Tool 在 24,000 與 48,000 下的共用池計算。
- 健檢水桶模型在新舊政策下的未使用餘額、已使用後的重算，以及生效後首個週年日加額。

服務層整合測試：mock Firestore 統計服務並以 `jasmine.clock().mockDate` 固定時間，驗證 `getUserSubsidyLimitStatus` 在 2026-12-31 與 2027-01-01 回傳的卡片總額、可用額度、說明文字與資格。

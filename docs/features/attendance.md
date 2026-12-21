---
title: 出勤申請與審核
type: feature
status: shipped
updated: 2026-12-19
related:
  - src/app/attendance/
  - src/app/utils/attendance-permission.ts
  - firestore.rules
---

# 出勤申請與審核

## 申請類型與加班原因

- 申請表、列表及相關設定統一以繁體中文顯示 11 種申請類型與 5 種加班原因優先序。
- 加班原因依序為「線上系統緊急事故」、「臨時交辦事項」、「緊急例行工作」、「補足工時」、「創新與改善工作」。
- 統計表與 CSV 使用中文欄名；既有資料值、排序及工時抵扣計算維持不變，歷史資料不需轉換。

## Attendance 審核權限

- 任一已登入使用者可變更所有 attendance 申請的 `status`（`pending`／`approved`／`rejected`），但該操作只能單獨更新狀態，不可混入原因、類型、時間、時數、`userId` 或附件異動。
- 加班（Overtime）例外：建立或編輯內容時「加班通報」必填，通報人須為系統中存在、不同於申請人的使用者；新增或改派只能選在職者（離職日有值即視為離職，含未來日期；空值仍為在職），歷史離職通報人可保留。
- 加班核准僅限 Admin 或該筆申請現任且在職的通報人，必須從 pending 單獨核准，Admin 也不可混合內容更新或略過缺通報人的補正；拒絕與退回待審仍開放所有已登入者。規格見 [`specs/014-overtime-callout-approval/`](../specs/014-overtime-callout-approval/)。
- 缺通報人的歷史加班申請不自動回填：approved／rejected 維持原狀，pending 於內容編輯或下次核准前人工補正；純附件異動不要求補正。
- Attendance 內容維持較嚴格邊界：申請人本人與該申請的代理人可編輯 pending 申請。代理人不可改派代理人、變更申請人或管理附件。
- 已核准／已拒絕的申請不提供編輯入口，須先退回待審再編輯。這同時保證特休餘額正確：退回待審會退還原時數，重新核准再依新時數扣除。Rules 層的 admin 權限不受狀態限制，但畫面一律走「退回待審 → 編輯 → 重新核准」。
- 附件邊界比內容更窄：僅申請人本人（pending）與管理員可管理附件，代理人為唯讀。
- AnnualLeave 從 pending 核准時會扣除申請人的剩餘特休時數，從 approved 退回 pending 時會補回；這項餘額異動必須與同一筆 attendance status transition 原子提交，並由 Firestore Rules 驗證。

## 申請紀錄期間篩選

- 快選期間為「今天」、「本週」（週一起算）、「本月」、「上個月」，以使用者當地日期計算；頁面停留跨日或跨月時自動改查新的期間。
- 「自訂日期範圍…」只在系統設定勾選「時間篩選範圍」（`systemConfig/license.timeFilterRange`）後出現，未勾選時選單與篩選面板皆不提供。
- 自訂範圍可選任何起訖日期，不限前後月數；只要求起訖都有值，且開始日不晚於結束日（以日為單位比較）。查詢列出與該期間重疊的所有申請。
- 自訂範圍不保留到下次進入頁面，重新進入時回到「今天」。
- 期間限制僅在畫面層，Firestore Rules 不限制查詢期間；選取很長的期間會讀回並監聽期間內所有重疊的申請，讀取量隨之增加。

## 相關規格

- [007 Attendance 更新與審核權限](../specs/007-attendance-permission-hardening/spec.md)
- [010 出勤申請代理人代改](../specs/010-attendance-proxy-editing/spec.md)
- [014 加班通報人與核准權限](../specs/014-overtime-callout-approval/spec.md)

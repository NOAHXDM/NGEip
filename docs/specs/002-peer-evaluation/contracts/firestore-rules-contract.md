---
title: "Firestore Security Rules 契約：評量考核系統"
type: reference
id: "002"
status: shipped
updated: 2026-12-06
---

# Firestore Security Rules 契約：評量考核系統

**分支**：`002-peer-evaluation` | **日期**：2026-03-17

> 本文件定義新增集合的完整 Security Rules 規格，作為實作前的正式契約。  
> **匿名性設計原則**：`evaluationForms` 集合對 evaluatee 完全阻斷讀取，確保評核者身份在 DB 層面無法被受評者查詢。

---

## 新增規則概要

| 集合 | Read | Create | Update | Delete |
|------|------|--------|--------|--------|
| `evaluationCycles` | 已登入使用者 | Admin only | Admin only（#50：完成數改由指派即時計算） | Admin only |
| `evaluationAssignments` | 相關評核者 or Admin | Admin only | 評核者（僅經正常提交流程：pending→completed 且同 batch 表單存在）or Admin | Admin only |
| `evaluationForms` | **本人評核者** or Admin（**受評者拒絕讀取**） | 已存在指派的評核者（本人、受評者與週期一致，禁止自評；表單 ID＝assignmentId、指派須 pending、週期未截止） | Admin 或仍符合指派的評核者本人（僅截止日前、且不可改關聯欄位） | 禁止 |
| `userAttributeSnapshots` | 本人受評者 or Admin | 評核者（建立預覽）or Admin | 評核者（更新預覽）or Admin | 禁止 |

---

## 詳細規則規格

### `evaluationCycles`
```
match /evaluationCycles/{cycleId} {
  // 所有已登入使用者可讀（需要看週期清單）
  allow read: if isSignedIn();

  // 僅管理者可建立/刪除
  allow create, delete: if isAdmin();

  // 管理者可修改任何欄位；評核者提交表單的 batch 寫入可原子性遞增 completedAssignments
  allow update: if isAdmin() ||
    (isSignedIn() &&
     request.resource.data.diff(resource.data).affectedKeys().hasOnly(['completedAssignments']));
}
```

### `evaluationAssignments`
```
match /evaluationAssignments/{assignmentId} {
  // 寫入後（getAfter）ID 等於指派 ID 的表單必須存在且關聯一致（#42）。
  function submittedFormMatches(formId, evaluateeUid, cycleId) {
    let form = getAfter(/databases/$(database)/documents/evaluationForms/$(formId)).data;
    return form.assignmentId == formId &&
      form.evaluatorUid == request.auth.uid &&
      form.evaluateeUid == evaluateeUid &&
      form.cycleId == cycleId;
  }

  // 管理者可讀所有；評核者只能讀自己的指派
  allow read: if isAdmin() ||
    (isSignedIn() && resource.data.evaluatorUid == request.auth.uid);

  // 僅管理者可建立（指派評核關係）
  allow create: if isAdmin();

  // 一般評核者僅能透過正常提交流程完成指派：只能異動 status 與 completedAt、
  // 只能由 pending 轉為 completed，completedAt 必須為伺服器時間（服務以
  // serverTimestamp 寫入），且同 batch 須已建立對應表單（見 submittedFormMatches），
  // 避免在沒有表單的情況下自行標記完成（#42）。
  allow update: if isAdmin() ||
    (isSignedIn() &&
     resource.data.evaluatorUid == request.auth.uid &&
     request.resource.data.evaluatorUid == resource.data.evaluatorUid &&
     request.resource.data.evaluateeUid == resource.data.evaluateeUid &&
     request.resource.data.cycleId == resource.data.cycleId &&
     request.resource.data.diff(resource.data).affectedKeys()
       .hasOnly(['status', 'completedAt']) &&
     resource.data.status == 'pending' &&
     request.resource.data.status == 'completed' &&
     request.resource.data.completedAt == request.time &&
     existsAfter(/databases/$(database)/documents/evaluationForms/$(assignmentId)) &&
     submittedFormMatches(assignmentId, resource.data.evaluateeUid, resource.data.cycleId));

  // 僅管理者可刪除（刪除未提交的指派）
  allow delete: if isAdmin();
}
```

### `evaluationForms` ⚠️ 匿名性關鍵

```
match /evaluationForms/{formId} {
  // 信任已存在的管理者指派，不信任表單自行宣告的身分與關聯。
  // 使用寫入前的指派資料，允許正常 batch 同時將 pending 改為 completed。
  function matchesExistingAssignment(form) {
    let assignment = get(/databases/$(database)/documents/evaluationAssignments/$(form.assignmentId)).data;
    return form.evaluatorUid == request.auth.uid &&
      form.evaluateeUid != request.auth.uid &&
      assignment.evaluatorUid == request.auth.uid &&
      assignment.evaluateeUid == form.evaluateeUid &&
      assignment.cycleId == form.cycleId;
  }

  allow read: if isAdmin() ||
    (isSignedIn() && resource.data.evaluatorUid == request.auth.uid);

  // 建立表單（#42）：表單 ID 固定等於 assignmentId（同一指派只能有一份表單）、
  // 寫入前指派狀態必須為 pending、且週期尚未截止。
  // pending 檢查不放進 matchesExistingAssignment：該函式與 update 共用，
  // 而 completed 後的截止前編輯走 update，放進去會擋掉正常編輯。
  allow create: if isSignedIn() &&
    request.resource.data.assignmentId is string &&
    formId == request.resource.data.assignmentId &&
    matchesExistingAssignment(request.resource.data) &&
    get(/databases/$(database)/documents/evaluationAssignments/$(request.resource.data.assignmentId)).data.status == 'pending' &&
    // 反向綁定：同一 batch 必須一併把指派轉為 completed，避免留下
    // 「有表單但指派仍 pending」而快照與週期計數永遠不更新的狀態。
    getAfter(/databases/$(database)/documents/evaluationAssignments/$(request.resource.data.assignmentId)).data.status == 'completed' &&
    get(/databases/$(database)/documents/evaluationCycles/$(request.resource.data.cycleId)).data.deadline > request.time &&
    // 確保 10 道題分數值在合法範圍（1–10）
    isValidScores(request.resource.data.scores) &&
    // 確保整體評價字數在範圍內（20–500 字）
    request.resource.data.overallComment.size() >= 20 &&
    request.resource.data.overallComment.size() <= 500;

  // 管理者可更新；評核者可在截止日前更新自己提交的表單（不可改身分與關聯欄位）
  allow update: if isAdmin() ||
    (isSignedIn() &&
     request.resource.data.assignmentId is string &&
     matchesExistingAssignment(request.resource.data) &&
     resource.data.evaluatorUid == request.auth.uid &&
     request.resource.data.evaluatorUid == resource.data.evaluatorUid &&
     request.resource.data.evaluateeUid == resource.data.evaluateeUid &&
     request.resource.data.cycleId == resource.data.cycleId &&
     request.resource.data.assignmentId == resource.data.assignmentId &&
     request.resource.data.anomalyFlags == resource.data.anomalyFlags &&
     isValidScores(request.resource.data.scores) &&
     request.resource.data.overallComment.size() >= 20 &&
     request.resource.data.overallComment.size() <= 500 &&
     get(/databases/$(database)/documents/evaluationCycles/$(resource.data.cycleId)).data.deadline > request.time);

  // 禁止任何人刪除考評表（資料完整性）
  allow delete: if false;
}

// 輔助函數：驗證 10 道題目分數範圍
function isValidScores(scores) {
  return scores.q1 >= 1 && scores.q1 <= 10 &&
         scores.q2 >= 1 && scores.q2 <= 10 &&
         scores.q3 >= 1 && scores.q3 <= 10 &&
         scores.q4 >= 1 && scores.q4 <= 10 &&
         scores.q5 >= 1 && scores.q5 <= 10 &&
         scores.q6 >= 1 && scores.q6 <= 10 &&
         scores.q7 >= 1 && scores.q7 <= 10 &&
         scores.q8 >= 1 && scores.q8 <= 10 &&
         scores.q9 >= 1 && scores.q9 <= 10 &&
         scores.q10 >= 1 && scores.q10 <= 10;
}
```

### `userAttributeSnapshots`

```
match /userAttributeSnapshots/{snapshotId} {
  // 受評者讀取自己的快照；管理者可讀所有
  allow read: if isAdmin() ||
    (isSignedIn() && resource.data.userId == request.auth.uid);

  // 管理者可隨時建立/更新（final 狀態由管理者寫入）
  allow create, update: if isAdmin();

  // 評核者可建立預覽快照（status 必須為 preview）
  allow create: if isSignedIn() &&
    request.resource.data.status == 'preview' &&
    request.resource.data.userId != request.auth.uid;  // 不能建立自己的快照

  // 評核者可更新預覽快照（append overallComment + 更新預覽分數）
  // 條件：只能更新 preview 狀態 → preview（不能升格為 final）
  allow update: if isSignedIn() &&
    resource.data.status == 'preview' &&
    request.resource.data.status == 'preview' &&
    request.resource.data.userId == resource.data.userId &&   // 不能換人
    request.resource.data.cycleId == resource.data.cycleId && // 不能換週期
    resource.data.userId != request.auth.uid;                 // 評核者不能更新自己的快照

  // 禁止刪除（歷史快照永久保留）
  allow delete: if false;
}
```

---

## Security Rules 驗證矩陣

| 操作 | Admin | 評核者（自己任務） | 受評者（自己） | 其他使用者 |
|------|-------|-------------------|--------------|-----------|
| 讀取 evaluationCycles | ✅ | ✅ | ✅ | ✅ |
| 建立 evaluationCycle | ✅ | ❌ | ❌ | ❌ |
| 修改 evaluationCycles（任意欄位） | ✅ | ❌ | ❌ | ❌ |
| 遞增 evaluationCycles.completedAssignments（僅此欄位） | ✅ | ❌（#50 移除） | ❌ | ❌ |
| 讀取 evaluationAssignments（自己） | ✅ | ✅ | ❌ | ❌ |
| 讀取自己的 evaluationForm | ✅ | ✅ | **❌（關鍵）** | ❌ |
| 建立 evaluationForm | ✅ | ✅ | ❌ | ❌ |
| 讀取 userAttributeSnapshot（自己） | ✅ | ❌（除非也是受評者） | ✅ | ❌ |
| 更新 userAttributeSnapshot preview | ✅ | ✅（非自己）| ❌ | ❌ |
| 將 snapshot 改為 final | ✅ | ❌ | ❌ | ❌ |

---

## 完整 firestore.rules 新增區塊（整合至現有規則中）

```
// === 評量考核系統 ===

match /evaluationCycles/{cycleId} {
  allow read: if isSignedIn();
  allow create, delete: if isAdmin();
  allow update: if isAdmin() ||
    (isSignedIn() &&
     request.resource.data.diff(resource.data).affectedKeys().hasOnly(['completedAssignments']));
}

match /evaluationAssignments/{assignmentId} {
  // 寫入後（getAfter）ID 等於指派 ID 的表單必須存在且關聯一致（#42）。
  function submittedFormMatches(formId, evaluateeUid, cycleId) {
    let form = getAfter(/databases/$(database)/documents/evaluationForms/$(formId)).data;
    return form.assignmentId == formId &&
      form.evaluatorUid == request.auth.uid &&
      form.evaluateeUid == evaluateeUid &&
      form.cycleId == cycleId;
  }

  allow read: if isAdmin() ||
    (isSignedIn() && resource.data.evaluatorUid == request.auth.uid);
  allow create: if isAdmin();
  // 一般評核者僅能透過正常提交流程完成指派：只能異動 status 與 completedAt、
  // 只能由 pending 轉為 completed，completedAt 必須為伺服器時間（服務以
  // serverTimestamp 寫入），且同 batch 須已建立對應表單（見 submittedFormMatches），
  // 避免在沒有表單的情況下自行標記完成（#42）。
  allow update: if isAdmin() ||
    (isSignedIn() &&
     resource.data.evaluatorUid == request.auth.uid &&
     request.resource.data.evaluatorUid == resource.data.evaluatorUid &&
     request.resource.data.evaluateeUid == resource.data.evaluateeUid &&
     request.resource.data.cycleId == resource.data.cycleId &&
     request.resource.data.diff(resource.data).affectedKeys()
       .hasOnly(['status', 'completedAt']) &&
     resource.data.status == 'pending' &&
     request.resource.data.status == 'completed' &&
     request.resource.data.completedAt == request.time &&
     existsAfter(/databases/$(database)/documents/evaluationForms/$(assignmentId)) &&
     submittedFormMatches(assignmentId, resource.data.evaluateeUid, resource.data.cycleId));
  allow delete: if isAdmin();
}

match /evaluationForms/{formId} {
  // 信任已存在的管理者指派，不信任表單自行宣告的身分與關聯。
  // 使用寫入前的指派資料，允許正常 batch 同時將 pending 改為 completed。
  function matchesExistingAssignment(form) {
    let assignment = get(/databases/$(database)/documents/evaluationAssignments/$(form.assignmentId)).data;
    return form.evaluatorUid == request.auth.uid &&
      form.evaluateeUid != request.auth.uid &&
      assignment.evaluatorUid == request.auth.uid &&
      assignment.evaluateeUid == form.evaluateeUid &&
      assignment.cycleId == form.cycleId;
  }

  allow read: if isAdmin() ||
    (isSignedIn() && resource.data.evaluatorUid == request.auth.uid);

  // 建立表單（#42）：表單 ID 固定等於 assignmentId（同一指派只能有一份表單）、
  // 寫入前指派狀態必須為 pending、且週期尚未截止。
  // pending 檢查不放進 matchesExistingAssignment：該函式與 update 共用，
  // 而 completed 後的截止前編輯走 update，放進去會擋掉正常編輯。
  allow create: if isSignedIn() &&
    request.resource.data.assignmentId is string &&
    formId == request.resource.data.assignmentId &&
    matchesExistingAssignment(request.resource.data) &&
    get(/databases/$(database)/documents/evaluationAssignments/$(request.resource.data.assignmentId)).data.status == 'pending' &&
    // 反向綁定：同一 batch 必須一併把指派轉為 completed，避免留下
    // 「有表單但指派仍 pending」而快照與週期計數永遠不更新的狀態。
    getAfter(/databases/$(database)/documents/evaluationAssignments/$(request.resource.data.assignmentId)).data.status == 'completed' &&
    get(/databases/$(database)/documents/evaluationCycles/$(request.resource.data.cycleId)).data.deadline > request.time &&
    // 確保 10 道題分數值在合法範圍（1–10）
    isValidScores(request.resource.data.scores) &&
    // 確保整體評價字數在範圍內（20–500 字）
    request.resource.data.overallComment.size() >= 20 &&
    request.resource.data.overallComment.size() <= 500;

  // 管理者可更新；評核者可在截止日前更新自己提交的表單（不可改身分與關聯欄位）
  allow update: if isAdmin() ||
    (isSignedIn() &&
     request.resource.data.assignmentId is string &&
     matchesExistingAssignment(request.resource.data) &&
     resource.data.evaluatorUid == request.auth.uid &&
     request.resource.data.evaluatorUid == resource.data.evaluatorUid &&
     request.resource.data.evaluateeUid == resource.data.evaluateeUid &&
     request.resource.data.cycleId == resource.data.cycleId &&
     request.resource.data.assignmentId == resource.data.assignmentId &&
     request.resource.data.anomalyFlags == resource.data.anomalyFlags &&
     isValidScores(request.resource.data.scores) &&
     request.resource.data.overallComment.size() >= 20 &&
     request.resource.data.overallComment.size() <= 500 &&
     get(/databases/$(database)/documents/evaluationCycles/$(resource.data.cycleId)).data.deadline > request.time);

  // 禁止任何人刪除考評表（資料完整性）
  allow delete: if false;
}

match /userAttributeSnapshots/{snapshotId} {
  allow read: if isAdmin() ||
    (isSignedIn() && resource.data.userId == request.auth.uid);
  allow create: if isAdmin() ||
    (isSignedIn() &&
     request.resource.data.status == 'preview' &&
     request.resource.data.userId != request.auth.uid);
  allow update: if isAdmin() ||
    (isSignedIn() &&
     resource.data.status == 'preview' &&
     request.resource.data.status == 'preview' &&
     request.resource.data.userId == resource.data.userId &&
     request.resource.data.cycleId == resource.data.cycleId &&
     resource.data.userId != request.auth.uid);
  allow delete: if false;
}
```

---

## Firebase Emulator 驗證測試案例

實作時需以 Firebase Emulator + `@firebase/rules-unit-testing` 驗證：

| 測試案例 | 預期結果 |
|---------|---------|
| 受評者讀取自己的 evaluationForms | ❌ DENIED |
| 評核者讀取他人的 evaluationForms | ❌ DENIED |
| 評核者讀取自己提交的 evaluationForms | ✅ ALLOWED |
| Admin 讀取任何 evaluationForms | ✅ ALLOWED |
| 受評者讀取自己的 userAttributeSnapshot | ✅ ALLOWED |
| 受評者讀取他人的 userAttributeSnapshot | ❌ DENIED |
| 評核者更新受評者的 snapshot（preview → preview） | ✅ ALLOWED |
| 評核者更新受評者的 snapshot（preview → final） | ❌ DENIED |
| 受評者更新自己的 snapshot | ❌ DENIED |
| 已登入使用者遞增 evaluationCycles.completedAssignments | ❌ DENIED（#50） |
| 已登入使用者修改 evaluationCycles 其他欄位（如 name） | ❌ DENIED |
| 未登入使用者讀取任何集合 | ❌ DENIED |

## 2026-11-07 指派一致性修正

- 建立表單與一般評核者修改表單，皆驗證 `assignmentId` 指向既有指派，且指派的 `evaluatorUid` 等於登入者、`evaluateeUid` 與 `cycleId` 等於表單；禁止自評。管理者既有更新權限保留，不新增管理者建立表單的 bypass。
- 讀取寫入前的指派資料，允許服務的四筆 batch 同時寫表單／快照／completed 狀態／完成計數。實測合法首次提交與完成後修改皆通過。
- 缺失／已刪除或關聯不一致的歷史指派將阻止一般使用者修改對應表單；管理者可維護歷史資料，不自動補造指派。
- 本次只收緊表單與指派關聯，不更改新建表單的截止日／指派狀態政策、計數與快照 Rules。
- 發布時需包含 `firestore.rules`，建議先部署 Rules 再前端；只部署 Hosting 不會生效。Hosting rollback 不會回復 Rules，前端回復時仍保留本權限修正。

## 2026-12-06 重複提交／截止日／指派收斂修正（#42）

- `evaluationForms` create 新增三項檢查：表單文件 ID 必須等於 `assignmentId`（同一指派至多一份表單）、寫入前指派狀態必須為 `pending`、週期 `deadline` 必須晚於 `request.time`。`EvaluationFormService.submitForm` 的新建路徑同步改用 `assignmentId` 作為文件 ID（不再 auto-id）。
- `evaluationAssignments` 一般評核者 update 收斂為：僅可異動 `status`／`completedAt`、僅 `pending → completed`、`completedAt` 必須等於 `request.time`（服務以 `serverTimestamp()` 寫入），且 `getAfter()` 顯示 ID 等於指派 ID 的表單存在且關聯一致（`submittedFormMatches` helper）——即只能透過與表單建立同 batch 的正常提交流程完成，無法單獨竄改狀態或計數相關欄位。表單 create 亦反向綁定：同 batch 必須一併把指派轉為 `completed`，避免「有表單但指派仍 pending」造成快照與週期計數永遠不更新。
- 歷史相容性：ID 限制僅加於 create，update 不檢查文件 ID；既有隨機 ID 表單的讀取與截止前編輯不受影響，不需遷移。服務的 completed 編輯路徑維持以欄位查詢既有表單、再依其既有 ID 更新。
- 指派 update 分支本身不直接檢查週期截止日：其截止保護來自雙向綁定——轉 completed 必須同 batch 建立表單，而表單 create 有 deadline 檢查。日後若放寬此綁定（例如允許無表單完成），必須同步在指派 update 補上 deadline 檢查，否則截止後仍可竄改完成狀態。
- 不支援的流程（明列）：管理者將指派由 completed 重設為 pending 讓評核者重評——目前系統沒有此流程（`pending` 僅由新建指派寫入），且表單禁止任何人刪除、create 又不能覆寫既有文件，重設後重送會產生同一指派兩份表單或被規則擋下。若未來需要重評流程，須另行設計（例如刪除舊表單的管理者例外＋計數回退），不在 #42 範圍。
- 驗證：`firestore-rules.spec.ts` 新增第二份表單被拒、重複提交被拒、截止後建立被拒、指派狀態竄改（無表單標 completed／completed 改回 pending／標 overdue／異動其他欄位）被拒案例，以及完整 batch 正常提交成功案例；`us2-integration.spec.ts` 同步改為 batch 模擬並反轉舊有「Rules 不檢查截止日」案例。
- 發布順序：先部署 Firestore Rules、後部署 Hosting。注意 Rules 上線後、Hosting 更新前，舊版前端（auto-id 建立表單）提交會被拒；發布時應提醒使用者重新整理頁面，並盡量縮短兩者間隔。

---

## 2026-12-06 #50 修正：計數與快照綁定

本節為最新決議，與先前章節牴觸之處以本節為準。

- **evaluationCycles.completedAssignments 不再由提交流程維護**：Rules 移除「已登入者可單獨 +1」的例外，週期 update 僅限管理者；EvaluationFormService 的提交 batch 不再寫入週期文件。完成數改以 evaluationAssignments 中 status == 'completed' 的文件數即時計算（EvaluationCycleService.getCompletedAssignmentCount，管理端清單、總覽與發布確認對話框皆改用此值）。週期文件上的 completedAssignments 欄位保留僅為相容既有文件，不得再以此值呈現或決策。
- **userAttributeSnapshots 評核者寫入改為綁定＋白名單**（先前章節的 create／update 條款由下述取代）：快照 ID 必須等於 {cycleId}_{userId}；欄位限於 service 實際寫入集合（cycleId、userId、status、computedAt、attributes、totalScore、rawAttributes、rawTotalScore、careerArchetypes、validEvaluatorCount、overallComments、feedbackInsights；rankingScore 等不在其內）。評核者寫入須符合其一：
  - (a) 首次提交同 batch：表單於同 batch 新建（提交前不存在，否則已完成者可反覆 +1 灌水）且指派於同 batch 轉 completed（getAfter 驗證），validEvaluatorCount 恰為新建 1 或原值 +1；
  - (b) 編輯／評語清理：不異動 validEvaluatorCount，且本人指派已為 completed（get 驗證；僅驗指派不驗表單，以相容 #42 前隨機 ID 的歷史表單）。
  - 形狀 (b) 另須週期未截止（與表單建立／更新的截止檢查一致）；形狀 (a) 已由同 batch 表單建立繼承此限制。關閉後快照為 final，寫入亦被 preview 狀態檢查擋下。
  - 存取上限：完整首次提交 batch（表單＋快照＋指派）由整合案例 12d 實測通過，同路徑存取於單次請求評估內去重，遠低於 batch 20 次上限。
  無指派或無表單者不得再建立或竄改任何人的 preview 快照（含灌入 overallComments 假評語）。
- 殘留（已知且接受）：合法評核者在自己合法的編輯寫入中仍可扭曲 preview 屬性數值（Rules 無法重算跨評核者平均）；最終結果於關閉週期時由表單重算，不受 preview 竄改影響（無表單者例外，其 final 沿用 preview 值，但該等使用者本無任何合法提交）。
- 相容前提：快照綁定的路徑推導要求指派 ID 維持複合鍵格式 {evaluatorUid}_{cycleId}_{evaluateeUid}（指派建立一律經 EvaluationAssignmentService.buildAssignmentKey，格式自功能上線以來未變）；#42 前的隨機 ID 僅存在於表單文件，已由形狀 (b) 只驗指派的設計涵蓋。

---
title: 附件孤兒稽核與 cleanup 重試
type: runbook
status: active
updated: 2026-12-11
related:
  - tools/request-attachment-orphan-audit.js
  - tools/journey-event-attachment-orphan-audit.js
---

# 附件孤兒稽核與 cleanup 重試

申請附件（attendance／subsidy）與使用者歷程事件附件各有一支稽核 worker，結構相同，只差在 collection 與 Storage prefix。預設只回報，加上旗標才會變更資料。

| Domain | 指令 | 本機 fixture |
| --- | --- | --- |
| 申請附件 | `npm run audit:request-attachments` | `npm run audit:request-attachments:local` |
| 使用者歷程附件 | `npm run audit:journey-attachments` | `npm run audit:journey-attachments:local` |

## 前置

- 設定 `GOOGLE_APPLICATION_CREDENTIALS`，使用 Firebase Admin SDK 存取正式專案。
- 在無人操作時段執行：每次執行會全量讀取三個 collection 並列出 Storage 全部物件，讀取數約等於文件與物件總數。

## 旗標

以申請附件為例（歷程附件改用 `tools/journey-event-attachment-orphan-audit.js`）：

```bash
node tools/request-attachment-orphan-audit.js                     # 只回報分類結果
node tools/request-attachment-orphan-audit.js --delete-orphans    # 刪除孤兒物件
node tools/request-attachment-orphan-audit.js --process-cleanup   # 重試 cleanup queue
```

- `--delete-orphans`：只刪建立逾 24 小時的孤兒物件；缺 `timeCreated` 者跳過。
- `--process-cleanup`：逐筆先刪 Storage 物件、再刪 queue 文件；兩段失敗分別寫回 `storage-delete-failed`／`queue-delete-failed`，並跳過同一份快照內仍被正式 parent 或 upload session 參照的 path。
- 兩個旗標同時指定時共用同一份快照。

## Exit code

- 正式模式：只回報孤兒時為 0；刪除失敗為 1。
- `--fixture` 模式：發現孤兒時為 2。兩者語意不同，排程判斷請勿混用。

## 相關文件

- [申請附件](../features/request-attachments.md)
- [使用者歷程時間軸](../features/user-journey-timeline.md)

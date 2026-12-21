---
title: 申請附件
type: feature
id: "005"
status: shipped
updated: 2026-12-12
related:
  - src/app/attachments/
  - storage.rules
  - storage.cors.json
  - tools/request-attachment-orphan-audit.js
---

# 申請附件

- Attendance 與 subsidy 新增／編輯表單可選填附件，每筆申請最多 5 個，每檔最多 3 MiB（`3 × 1024 × 1024 bytes`）。
- 僅接受 PDF、JPEG、PNG、WebP；client 會同時檢查副檔名、MIME 與 magic bytes。
- 所有已登入使用者可在既有表單與審核狀態 dialog 內預覽圖片及 PDF；列表不新增獨立附件入口。
- 遠端 PDF 下載後會依附件 metadata 正規化 Blob MIME，再建立預覽 URL，避免 Storage 回應型別缺失或錯誤時將 PDF 二進位內容顯示成文字亂碼。
- 申請人僅能管理自己 pending 申請的附件；管理員可在既有可開啟的表單中處理任意狀態。Subsidy list 不新增 approved／rejected 的任意編輯入口。
- 替換附件時先上傳新檔再標記移除舊檔；最終仍須不超過 5 個。新檔上傳或 transaction 失敗時，舊檔與原 metadata 保持不變。
- 每次新增／刪除都記錄實際操作者。實體檔必須由 parent request、upload session 或 cleanup queue 持有，並可用 `npm run audit:request-attachments` 進行 dry-run 稽核。

## 相關規格

- [005 申請附件管理](../specs/005-request-attachments/spec.md)
- [附件孤兒稽核與 cleanup 重試](../runbooks/attachment-orphan-audit.md)

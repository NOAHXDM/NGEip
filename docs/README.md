---
title: 文件總索引
type: index
status: active
updated: 2026-12-27
---

# 文件總索引

NGEip 所有文件的入口。代理人查詢任何文件前，請先從這裡找到正確位置。
撰寫與存放規範見 [文件撰寫規範](conventions/documentation.md)。

## 規範

| 文件 | 用途 |
| --- | --- |
| [AGENTS.md](../AGENTS.md) | 代理人唯一規範：技術原則、Firebase 使用方式、測試要求、Git 工作流程 |
| [文件撰寫規範](conventions/documentation.md) | 文件存放位置、命名、frontmatter、維護流程 |
| [架構約束](conventions/architecture.md) | 使用者資料、資料儲存、安全規則、Cloud Functions、前端套件與圖示字型的細部約束 |
| [測試要求](conventions/testing.md) | 單元／整合測試門檻、CI 範圍、Emulator 整合測試注意事項 |
| [README.md](../README.md) | 專案介紹、快速開始、常用指令 |
| [CHANGELOG.md](../CHANGELOG.md) | 版本紀錄 |

## 產品與設計

| 文件 | 用途 |
| --- | --- |
| [PRODUCT.md](../PRODUCT.md) | 產品定位與使用對象 |
| [DESIGN.md](../DESIGN.md) | Design tokens（色彩、字型、圓角）與已實作設計說明 |

已實作設計以 [DESIGN.md](../DESIGN.md) 與現行程式為準。v10–v14 設計稿均已實作並移除，需要時可從 commit `ac14086` 取回（例如 `git show ac14086:docs/design/v14/v14-spec.md`）。

## 功能規格

每個資料夾包含 `spec.md`（需求與驗收標準）與 `plan.md`（技術實作），部分另有 `tasks.md`、`contracts/`、`data-model.md`。

> 規格是需求與實作當時的紀錄。與現況不一致時以程式與[功能操作說明](#功能操作說明)為準；已知差異列在「功能」欄。

| 編號 | 功能 | 路徑 |
| --- | --- | --- |
| 001 | 缺號（無規格文件） | — |
| 002 | 評量考核系統。⚠ 報告的雷達圖與自動捲動評語已於 v10 改為 0–10 橫條與按需展開面板；評核完成數改由指派狀態即時計算（issue #50） | [002-peer-evaluation](specs/002-peer-evaluation/spec.md) |
| 003 | 使用者頭像改用 Firebase Storage | [003-cloudinary-to-storage](specs/003-cloudinary-to-storage/spec.md) |
| 004 | Training + AI Tool 共用補助池 | [004-training-ai-shared-pool](specs/004-training-ai-shared-pool/spec.md) |
| 005 | 申請附件管理 | [005-request-attachments](specs/005-request-attachments/spec.md) |
| 006 | 使用者歷程時間軸 | [006-user-journey-timeline](specs/006-user-journey-timeline/spec.md) |
| 007 | Attendance 更新與審核權限。⚠ 加班核准已由 014 收斂為 Admin 或通報人；代理人編輯見 010 | [007-attendance-permission-hardening](specs/007-attendance-permission-hardening/spec.md) |
| 008 | 瀏覽器推播通知 | [008-web-push-notifications](specs/008-web-push-notifications/spec.md) |
| 009 | 缺號（筆電分期分頁未留下規格文件；功能說明見[補助](features/subsidy.md#筆電補助分期追蹤)） | — |
| 010 | 出勤申請代理人代改 | [010-attendance-proxy-editing](specs/010-attendance-proxy-editing/spec.md) |
| 011 | JSM 留言同步 Google Docs 純文字至描述 | [011-jsm-google-doc-description](specs/011-jsm-google-doc-description/spec.md) |
| 012 | 已移除：Telegram Web Clip webhook（功能於 06690f5 移除，規格可從 git 歷史查閱） | — |
| 013 | JSM 每週已完成工單報表 | [013-jsm-weekly-report](specs/013-jsm-weekly-report/spec.md) |
| 014 | 加班通報人與核准權限 | [014-overtime-callout-approval](specs/014-overtime-callout-approval/spec.md) |
| 015 | 每月值班／On-call。⚠ 下月預同步已由 016 改為月底前 7 日每天執行；手機逐日清單已由 016 改為迷你月曆 | [015-monthly-duty-roster](specs/015-monthly-duty-roster/spec.md) |
| 016 | 下月 On-call 班表 Telegram 通知與手機月班表精簡（迷你月曆） | [016-duty-oncall-telegram-notice](specs/016-duty-oncall-telegram-notice/spec.md) |
| 017 | 2027 年補助上限調整（Training + AI Tool 共用上限與 Health Check 加額，依生效日切換） | [017-subsidy-limits-2027](specs/017-subsidy-limits-2027/spec.md) |
| 018 | 管理員建立帳號，僅在職同仁可存取 | [018-admin-created-accounts](specs/018-admin-created-accounts/spec.md) |

## 功能操作說明

已上線功能的操作方式與業務規則，一個功能一份。

| 文件 | 相關規格 |
| --- | --- |
| [出勤申請與審核](features/attendance.md) | 007、010、014 |
| [補助](features/subsidy.md) | 004、017 |
| [申請附件](features/request-attachments.md) | 005 |
| [使用者歷程時間軸](features/user-journey-timeline.md) | 006 |
| [評量考核系統](features/peer-evaluation.md) | 002 |
| [每月值班／On-call 與今日值班面板](features/ops-duty.md) | 015、016 |
| [個人資料與帳號](features/user-profile.md) | 018 |
| [瀏覽器推播通知](features/web-push-notifications.md) | 008 |
| [Jira Google Docs 描述同步](features/jsm-google-doc-description.md) | 011 |
| [JSM 每週報表](features/jsm-weekly-report.md) | 013 |

## 操作手冊

| 文件 | 用途 |
| --- | --- |
| [每月值班部署與操作](runbooks/duty-roster.md) | 015 服務帳號、分階段部署、暱稱盤點、首次同步與排程核對 |
| [值班 On-call Telegram 通知部署與操作](runbooks/duty-oncall-telegram.md) | 016 共用 Secret、分階段開啟、錯誤代碼、告警與 IAM 核對 |
| [值班來源驗證操作手冊](runbooks/duty-roster-source-verification.md) | 015 在正式專案以暫時 Function 核對試算表與 DM 日曆，決定來源讀取方式 |
| [JSM 週報手動部署與操作](runbooks/jsm-weekly-report.md) | Secret 設定、政府行事曆匯入、人工補跑 |
| [Jira Google Docs 描述同步部署](runbooks/jsm-google-doc-description.md) | 只部署 `getGoogleDocPlainText` |
| [附件孤兒稽核與 cleanup 重試](runbooks/attachment-orphan-audit.md) | 申請附件與歷程附件的稽核 worker |
| [帳號管理與在職存取部署](runbooks/user-accounts.md) | 018 IAM、部署順序與退回、全新環境第一位管理員 |
| [正式部署檢查清單](runbooks/deployment.md) | 部署前確認項目 |

## 驗收紀錄

| 文件 | 用途 |
| --- | --- |
| [#43 發布驗收](validation/issue-43-acceptance.md) | v4.7.6 發布驗收 |

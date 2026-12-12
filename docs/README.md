---
title: 文件總索引
type: index
status: active
updated: 2026-12-12
---

# 文件總索引

NGEip 所有文件的入口。代理人查詢任何文件前，請先從這裡找到正確位置。
撰寫與存放規範見 [文件撰寫規範](conventions/documentation.md)。

> 過渡期：文件正分階段整理。下表列出**目前實際路徑**；規格（`specs/`）與技術計畫（`docs/plans/`）之後會分別搬到 `docs/specs/` 與 `docs/decisions/`，搬移時會同步更新本索引。

## 規範

| 文件 | 用途 |
| --- | --- |
| [AGENTS.md](../AGENTS.md) | 代理人唯一規範：技術原則、Firebase 使用方式、測試要求、Git 工作流程 |
| [文件撰寫規範](conventions/documentation.md) | 文件存放位置、命名、frontmatter、維護流程 |
| [README.md](../README.md) | 專案介紹、快速開始、架構約束、部署檢查清單 |
| [CHANGELOG.md](../CHANGELOG.md) | 版本紀錄 |

## 產品與設計

| 文件 | 用途 |
| --- | --- |
| [PRODUCT.md](../PRODUCT.md) | 產品定位與使用對象 |
| [DESIGN.md](../DESIGN.md) | Design tokens（色彩、字型、圓角）與已實作設計說明 |
| [v14](design/v14/README.md) | 差異版：遠距工作推薦關係雙向呈現 |
| [v13](design/v13/README.md) | 差異版 |
| [v12](design/v12/README.md) | 差異版 |
| [v11](design/v11/README.md) | 差異版 |
| [v10](design/v10/README.md) | 基礎版（整合 v8、v9 基礎），含實作決策與路由稽核 |

設計版本衝突時依 **v14 > v13 > v12 > v11 > v10 > v9 > v8** 處理；各版只描述與前一版的差異，未列出的畫面沿用前一版。

## 功能規格

每個資料夾包含 `spec.md`（需求與驗收標準）與 `plan.md`（技術實作），部分另有 `tasks.md`、`contracts/`、`data-model.md`。

| 編號 | 功能 | 路徑 |
| --- | --- | --- |
| 001 | 缺號（無規格文件） | — |
| 002 | 評量考核系統 | [specs/002-peer-evaluation](../specs/002-peer-evaluation/spec.md) |
| 003 | 使用者頭像改用 Firebase Storage | [specs/003-cloudinary-to-storage](../specs/003-cloudinary-to-storage/spec.md) |
| 004 | Training + AI Tool 共用補助池 | [specs/004-training-ai-shared-pool](../specs/004-training-ai-shared-pool/spec.md) |
| 005 | 申請附件管理 | [specs/005-request-attachments](../specs/005-request-attachments/spec.md) |
| 006 | 使用者歷程時間軸 | [specs/006-user-journey-timeline](../specs/006-user-journey-timeline/spec.md) |
| 007 | Attendance 更新與審核權限 | [specs/007-attendance-permission-hardening](../specs/007-attendance-permission-hardening/spec.md) |
| 008 | 瀏覽器推播通知 | [specs/008-web-push-notifications](../specs/008-web-push-notifications/spec.md) |
| 009 | 缺號（筆電分期分頁未留下規格文件；功能說明見 README「筆電補助分期追蹤」） | — |
| 010 | 出勤申請代理人代改 | [specs/010-attendance-proxy-editing](../specs/010-attendance-proxy-editing/spec.md) |
| 011 | JSM 留言同步 Google Docs 純文字至描述 | [specs/011-jsm-google-doc-description](../specs/011-jsm-google-doc-description/spec.md) |
| 012 | 缺號 | — |
| 013 | JSM 每週已完成工單報表 | [specs/013-jsm-weekly-report](../specs/013-jsm-weekly-report/spec.md) |
| 014 | 加班通報人與核准權限 | [specs/014-overtime-callout-approval](../specs/014-overtime-callout-approval/spec.md) |
| 015 | 每月值班／On-call | [specs/015-monthly-duty-roster](../specs/015-monthly-duty-roster/spec.md) |

## 功能操作說明

目前寫在 [README.md](../README.md) 的「主要功能」與「評量考核系統」段落，之後會拆到 `docs/features/`。

## 操作手冊

| 文件 | 用途 |
| --- | --- |
| [JSM 週報手動部署與操作](../specs/013-jsm-weekly-report/manual-deployment.md) | Secret 設定、政府行事曆匯入、人工補跑 |
| [README「一次性資料腳本」](../README.md#一次性資料腳本) | 薪資統計、薪資調整等一次性腳本 |
| [README「部署」](../README.md#部署) | 部署前檢查清單 |

## 技術決策

| 文件 | 用途 |
| --- | --- |
| [AngularFire 21 升級計畫](plans/2026-11-06-angularfire-21-upgrade.md) | 版本決策、升級步驟 |
| [AngularFire 21 審查紀錄](plans/2026-11-07-angularfire-21-review.md) | 審查與獨立驗證 |
| [AngularFire 21 實作驗證](plans/2026-11-07-angularfire-21-validation.md) | 實作後驗證結果 |

## 驗收紀錄

| 文件 | 用途 |
| --- | --- |
| [v10 程式驗證](validation/v10/README.md) | v10 設計實作的測試與驗證結果 |
| [#43 發布驗收](validation/issue-43-acceptance.md) | v4.7.6 發布驗收 |
| [AngularFire 21 依賴樹](validation/angularfire-21-dependencies.txt)、[模組比較](validation/angularfire-21-bundle-comparison.json) | 升級驗證的原始輸出 |

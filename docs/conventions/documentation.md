---
title: "文件撰寫規範"
type: convention
status: active
updated: 2026-12-12
---

# 文件撰寫規範

本文件定義 NGEip 所有文件的存放位置、命名、格式與維護方式，讓人與代理人都能用同一套規則找到並更新文件。
文件總索引見 [`docs/README.md`](../README.md)；代理人行為規範見 [`AGENTS.md`](../../AGENTS.md)。

## 1. 基本原則

1. **繁體中文（zh-TW）**：所有 spec、plan、使用者文件與操作手冊皆以繁體中文撰寫；程式識別字與技術名詞維持原文。
2. **單一真實來源**：同一件事只寫在一個地方，其他文件只放連結。例如：
   - 代理人規範與不可違反的技術原則 → `AGENTS.md`
   - 已實作設計 → `DESIGN.md`
   - 功能操作說明 → `docs/features/<功能>.md`

   功能規格（`docs/specs/`）是需求與實作當時的紀錄，上線後不再追著現況改寫；規格與功能文件或程式不一致時，以**程式與 `docs/features/`** 為準，並在索引的規格列註明差異。
3. **索引同步**：新增、搬移或刪除文件時，必須在同一個 PR 更新 [`docs/README.md`](../README.md)。
4. **文件只放文字紀錄**：驗收截圖、錄影等二進位證據附在 PR，不提交進 repo。可重現的文字輸出（JSON、TXT）可以保留。

## 2. 目錄配置

| 位置 | 用途 | 放什麼 |
| --- | --- | --- |
| `AGENTS.md` | 代理人唯一規範 | 技術原則、工作流程、文件查詢入口 |
| `CLAUDE.md` | 僅匯入 `AGENTS.md` | 只有一行 `@AGENTS.md`，不得另寫內容 |
| `README.md` | 給人看的入口 | 專案定位、快速開始、文件地圖連結 |
| `CHANGELOG.md` | 版本紀錄 | 依版本記錄對使用者可見的變更 |
| `PRODUCT.md`、`DESIGN.md` | 產品定位、design tokens | 保留在根目錄供設計工具讀取；`DESIGN.md` 是已實作設計的唯一依據 |
| `docs/README.md` | 文件總索引 | 所有文件的分類清單 |
| `docs/conventions/` | 規範 | 文件規範、架構約束、測試要求 |
| `docs/features/` | 已上線功能說明 | 一個功能一份，描述操作方式與業務規則 |
| `docs/specs/NNN-slug/` | 功能規格與技術計畫 | `spec.md`、`plan.md` 與附屬文件 |
| `docs/design/vNN/` | 進行中的設計稿 | 實作完成並併入 `DESIGN.md` 後刪除，需要時從 git 歷史取回 |
| `docs/runbooks/` | 操作手冊 | 部署、一次性腳本、資料遷移、外部資料匯入 |
| `docs/decisions/NNNN-slug/` | 跨功能技術決策 | 仍有效的架構決策；完成且不再需要參考的升級計畫直接刪除 |
| `docs/validation/` | 驗收紀錄 | 只放 md、json、txt |


## 3. 功能規格（`docs/specs/NNN-slug/`）

### 3.1 命名

- 資料夾：三位數編號＋英文 kebab-case，例如 `015-monthly-duty-roster`。
- 編號依建立順序遞增，不重複使用；放棄的編號在索引標註「缺號」與原因。
- 檔名一律英文；中文標題寫在檔案內的 H1 與 frontmatter 的 `title`。

### 3.2 檔案組成

| 檔案 | 必要性 | 內容 |
| --- | --- | --- |
| `spec.md` | 必備 | 產品需求、使用者情境、驗收標準；不寫技術實作 |
| `plan.md` | 必備 | 技術實作、架構決策、Firebase 設計、索引、安全規則、測試策略 |
| `tasks.md` | 選用 | 實作工作拆解 |
| `data-model.md` | 選用 | Firestore 集合、欄位與索引細節（篇幅大到不適合放在 `plan.md` 時才拆出） |
| `contracts/` | 選用 | Firestore／Storage rules 契約、Angular 介面、外部整合契約 |
| `review.md` | 選用 | 規格或實作審查紀錄 |

- 部署與操作步驟不放在規格資料夾，改放 `docs/runbooks/`，由 `plan.md` 連結。
- 既有的 `research.md`、`quickstart.md`、`checklists/` 保留為歷史紀錄，新功能不需要補齊。

## 4. Frontmatter

所有 `docs/` 下的 Markdown 都以 YAML frontmatter 開頭，並由 `npm run docs:check` 檢查：

```yaml
---
title: 每月值班表
type: spec            # spec | plan | tasks | reference | feature | runbook | decision | design | validation | convention | index
id: "015"             # 功能編號或決策編號；與功能無關的文件可省略
status: active        # draft | active | shipped | superseded
updated: 2026-12-10   # 最後一次實質修改日期（Asia/Taipei）
related:              # 相關程式與設定路徑，供代理人反查
  - src/app/duty/
  - firestore.rules
supersedes: []        # 被本文件取代的文件路徑
---
```

| 狀態 | 意義 |
| --- | --- |
| `draft` | 撰寫或審查中，尚未定案 |
| `active` | 定案，正在實作或持續有效 |
| `shipped` | 功能已上線，文件反映現況 |
| `superseded` | 已被其他文件取代，需在 `supersedes`／內文指向新文件 |

`title`、`type`、`status`、`updated` 為必填；`id`、`related`、`supersedes` 選填。`reference` 用於規格資料夾內的附屬文件（`data-model.md`、`contracts/`、`research.md`、`quickstart.md`、`checklists/`、`review.md` 等）。

## 5. 撰寫格式

- 每份文件只有一個 H1，與 frontmatter 的 `title` 一致。
- 文件之間一律使用**相對路徑**連結；引用程式碼時寫出路徑（必要時加行號）。
- 日期一律使用 `YYYY-MM-DD`，時區以 Asia/Taipei 為準。
- 驗收或驗證紀錄需寫明基準 commit、執行指令與結果；未執行的項目要明寫未執行。
- 截圖、錄影附在 PR，文件內以「見 PR #NN」引用。

## 6. 維護流程

1. 新功能：建立 `docs/specs/NNN-slug/spec.md` → 審查 → 補 `plan.md` → 實作。
2. 功能上線：把 spec 的 `status` 改為 `shipped`，並新增或更新 `docs/features/` 的說明。
3. 搬移或刪除文件：使用 `git mv`，修正所有相對連結與程式註解中的路徑，並更新索引。
4. 規範變更：修改本文件或 `AGENTS.md`，並在 PR 說明中列出影響範圍。
5. 提交前執行 `npm run docs:check`；CI 會在每個 PR 執行同一檢查。

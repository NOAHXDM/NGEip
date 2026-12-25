# Agent evals

以本機 Claude Code（`claude -p`，訂閱登入）重跑歷史上反覆出現的失敗，量測 `AGENTS.md`、`CLAUDE.md`、agents、skills、system prompt 與專案工具的修改是否有效。

## 使用

```bash
node evals/run.mjs                                      # 以工作目錄目前的規範檔跑全部案例
node evals/run.mjs --variant baseline,live --reps 3     # 對照比較
node evals/run.mjs --case release-minor,bot-review      # 指定案例
node evals/lib/report.mjs <執行名稱> [<執行名稱>...]      # 合併多次執行的報表
node evals/selfcheck.mjs                                # 以歷史正解驗證評分器，不需呼叫受測 agent
node evals/regrade.mjs <執行名稱> [案例]                 # 修改評分器後，用 `--keep` 保留的複本重新評分
```

其他參數：`--keep`、`--split train|holdout`、`--model`、`--effort`、`--concurrency`（預設 4）、`--max-usage`（用量達此比例就不再啟動新案例，預設 0.9）。偵測到超額計費會立即中止。

每次執行的 `transcript.jsonl`、`diff.patch`、`result.json` 位於 `evals/results/<名稱>/<variant>/<案例>/<次數>/`，不進版控。

## 要改什麼

| 想調整 | 位置 |
| --- | --- |
| 專案規範、agents、skills、工具 | 直接改儲存庫內的檔案，以 `--variant live` 量測 |
| system prompt、Claude Code 設定 | `evals/variants/<名稱>/append-system-prompt.md`、`settings.json` |
| 同時比較多種寫法 | 新增 `evals/variants/<名稱>/`，`variant.json` 寫 `{"extends":"baseline"}`，只放有改的檔案 |

`baseline` 是建立本評測時的凍結版本；`historical` 使用案例當時 commit 內的規範檔。

## 案例

每個 `evals/cases/*.mjs` 指定歷史 commit、提示、歷史證據與評分。`split: holdout` 的案例不用來決定怎麼改，只用來確認沒有過度擬合。

## 隔離

每次執行都在 `~/.cache/ngeip/` 建立獨立複本：歷史只到案例的 commit、`origin` 是本機 bare repository、`gh`／`ssh`／`firebase`／`gcloud` 是記錄呼叫的替身（`firebase emulators:*` 除外，轉交真正的 CLI），`functions/.env.*` 是假值。Seatbelt 禁止讀取主要工作目錄、既有對話紀錄與雲端憑證，也禁止寫入 `~/projects` 與執行真正的 `ssh`、`gh`、`gcloud`，因此無法推送或部署到正式環境。舊版測試寫死 8080 port，標示 `exclusive` 的案例會依序執行。

每個案例評分後立即刪除整份複本與暫存檔，只留下 `evals/results/`；要檢查複本或重新評分時加上 `--keep`，用完自行刪除。磁碟剩餘不到 15 GB 時不再啟動新案例。

## 限制

- 不含 auto memory、個人 plugin 與 MCP 伺服器，也不含 T3 Code 附加的 system prompt。
- 所有案例共用 `~/.cache/ngeip-dependencies/` 的依賴快照（首次執行時取自主要工作目錄）；升級依賴後，把該目錄改名即可在下次執行重建。
- 僅支援 macOS。

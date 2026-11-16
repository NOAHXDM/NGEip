# Commit → 第十版變動對照

目標 `0a31fb3a90b12736c6cfe85a86b51b811b68943b`（2026-11-16 10:23 +08:00），標題 `fix: localize attendance options and preview submitted evaluations (v4.6.1)`。
父commit `0eb152461b0b5a847f189360fb75f5e8de75a39f`。Git HEAD本輪未變更；工作目錄原有 `?? .agents/`，未納入設計修改。

比對第九版source-inventory：有變動的任務頁與QUESTIONS元件，其第九版SHA256均符合本次commit父版本內容；其餘已記錄的來源檔案hash未變。另直接檢視最新git diff及出勤／預覽服務。

| 程式差異 | 設計處置 | 畫面 |
|---|---|---|
| AttendanceService typeList中文化 | 選單使用11個精確中文label，enum不改 | attendance-type-options、attendance-overtime |
| 原因優先序中文化 | 原因下拉與抵銷checkbox同步 | attendance-reason-options、system-config |
| 月統計getColumnLabel／CSV | 畫面中文保持，補CSV順序與取值規格 | home-v10-stats、v10-stats-focus、attendance-export |
| 已完成任務新增查看內容 | 未截止仍另有編輯，已截止仍可看 | tasks-1 |
| 新增preview Dialog | 10題唯讀＋整體評語，長內容捲動 | evaluation-preview-1至5 |
| 新增loading/error/empty | 無資料不畫預設分數，失敗可重試 | evaluation-preview-loading／empty／error |
| QUESTIONS export | 填寫與預覽共用原題目文字 | evaluation-questions-*／evaluation-preview-* |
| 文件／版本／測試變動 | 更新設計版本依據，不新增產品行為 | 本文、verification.md |

新commit包含預覽元件測試，檢查目前評核者查詢、10題加評語、無input/textarea、空白不虛構分數與失敗重試。本輪讀取測試作為規格證據，沒有聲稱重新執行或通過這些產品測試。

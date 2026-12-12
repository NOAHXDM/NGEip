---
title: 薪酬歷程一次性匯入腳本
type: runbook
id: "006"
status: active
updated: 2026-12-12
related:
  - tools/seed-salary-summary-events.js
  - tools/seed-salary-adjustment-events.js
  - tools/data/
---

# 薪酬歷程一次性匯入腳本

兩支位於 `tools/` 的一次性腳本，可將歷史薪酬資料寫入使用者歷程時間軸（與前端 `JourneyEventService.create` 相同的文件＋稽核結構）。皆預設 dry-run、採確定性 doc id 冪等可重跑，並以 `--actor=<adminUid>`（須為 admin）作為事件建立者與稽核 actor；姓名以 `users.name` 對應 UID，查無或同名多筆者略過並警示。

薪酬原始資料屬敏感資訊，不提交至 Git。執行前請依 repository 內的 example schema 建立本機資料檔：

- `tools/data/salary-summary.json`（參考 `tools/data/salary-summary.example.json`）
- `tools/data/salary-adjustments.json`（參考 `tools/data/salary-adjustments.example.json`）

```bash
# 年度總薪酬統計（N = 12 + 該年度獎金發放比例總和）
node tools/seed-salary-summary-events.js --actor=<adminUid>            # dry-run 預覽
node tools/seed-salary-summary-events.js --actor=<adminUid> --apply    # 實際寫入

# 薪資調整核定（逐月本薪變動，調幅 =(新−舊)/舊）
node tools/seed-salary-adjustment-events.js --actor=<adminUid>         # dry-run 預覽
node tools/seed-salary-adjustment-events.js --actor=<adminUid> --apply # 實際寫入
```

> 兩支腳本透過 Functions workspace 已安裝的 Firebase Admin SDK 寫入；執行前需設定 `GOOGLE_APPLICATION_CREDENTIALS`。

---
title: Ops Duty 今日維運值班面板
type: feature
status: shipped
updated: 2026-12-12
related:
  - src/app/ops-duty/
---

# Ops Duty 今日維運值班面板

- 顯示於登入後的首頁，並依 `Asia/Taipei` 時區自動選取當月 Google Sheet（例如 `2026/7_班表`）與今日資料。
- 面板顯示今日日期、早班、中班與 On-call（班表 oncall 欄的兩格，空白略過），以及可另開分頁查看的原始班表連結（「開啟班表」）。
- 使用者可在基本資料的生日下方選填 Telegram 使用者名稱；班表姓名符合且帳號格式合法時，展開班表中的人員 chip 可直接開啟 `https://t.me/{username}` 聯繫。
- 首頁桌面版位於右側欄並預設展開；單欄版面（<1200px）預設為收合摘要卡，完整列出各班別姓名，可展開查看人員 chip 與資料來源。收合鈕只收合回摘要卡，不移除面板。
- 公開班表透過 Google Visualization callback 讀取，不需在前端固定每月工作表 gid；載入失敗時會顯示錯誤與重新載入操作。

## 相關規格

- [015 每月值班／On-call](../specs/015-monthly-duty-roster/spec.md)（後續擴充）
- Telegram 聯絡方式見 [個人資料](user-profile.md#telegram-聯絡資訊)

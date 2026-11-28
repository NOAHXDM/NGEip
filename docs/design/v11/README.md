# NGEip 第十一版

依據 v10 實作分支 `codex/implement-v10-design`。v11 是差異版，重新檢視 v10 不合理的設計並重繪受影響的畫面；其餘沿用 [v10](../v10/README.md)。

[開啟圖庫](gallery.html) · [差異索引](v11-index.md) · [設計規格](v11-spec.md) · [審視總覽](v11-changes.svg) · [列操作與浮層規範](v11-menu-spec.svg)

起因：補助申請點擊「查看操作」會開一個 760px 的 Modal，裡面只有四顆按鈕。審視後發現餐費、考核週期、評核總覽也有同樣問題，因此 v11 統一改為錨定的「⋯」下拉選單，並一併修正主要層級、狀態 chip、數字對齊與看似可點擊的元素。

14 張 SVG 由 `source/build_v11.py` 產生（`python3 docs/design/v11/source/build_v11.py`）；checksums.json 記錄本目錄 SVG 與 logo 的雜湊。

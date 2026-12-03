#!/usr/bin/env python3
"""NGEip 第十四版設計板產生器。

重用 v11 產生器的元件庫與 v12 個人資料外框，只新增遠距工作推薦關係的雙向呈現：
- 同仁清單 /Users：每位同仁的遠距資格與推薦人（新欄位、推薦人篩選）。
- 個人資料 /MyProfile › 基本資料：唯讀「我推薦的同仁」清單與空狀態。
所有姓名、日期與時數皆為示意資料。

用法：python3 docs/design/v14/source/build_v14.py
"""
from __future__ import annotations

import hashlib
import importlib.util
import json
import os
import shutil

HERE = os.path.dirname(__file__)
OUT = os.path.normpath(os.path.join(HERE, ".."))


def _load(name, rel):
    spec = importlib.util.spec_from_file_location(name, os.path.join(HERE, "..", "..", rel))
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


v11 = _load("build_v11", "v11/source/build_v11.py")
v12 = _load("build_v12", "v12/source/build_v12.py")  # 只取個人資料外框；不呼叫其 render
v11.OUT = OUT
v11.ICONS.update(v12.v11.ICONS)  # camera、shield 等 v12 圖示
v11.ICONS.update({
    "handshake": '<path d="M-9-1l4-4 4 2 3-2 3 1 4 3"/><path d="M-5-5v7l5 4 2-1 2 1 2-2"/><path d="M9-1v6l-3 1"/>',
})

Svg, Board, tw = v11.Svg, v11.Board, v11.tw
PRIMARY, TONAL, BG, TEXT, SECOND = v11.PRIMARY, v11.TONAL, v11.BG, v11.TEXT, v11.SECOND
OUTLINE, DIVIDER, HOVER, BOARD = v11.OUTLINE, v11.DIVIDER, v11.HOVER, v11.BOARD
MUTED = "#8A97A8"
TAG_LINE = "#B9C6D8"

ME = "陳怡君"
# (姓名, 職稱 · 職級, 入職, 生日, 離職, 特休, 遠距資格, 推薦人)
PEOPLE = [
    ("陳怡君", "產品設計 · M", "2023/05/01", "1990/04/12", None, "32", "WFH2", ["林子安"]),
    ("林子安", "前端工程師 · M", "2022/08/01", "1992/09/03", None, "40", "WFH4.5", ["陳怡君", "王柏宇"]),
    ("王柏宇", "後端工程師 · S", "2021/03/15", "1988/12/21", None, "56", "WFH2", ["陳怡君"]),
    ("吳欣怡", "測試工程師 · S", "2022/11/01", "1994/01/17", None, "16", "WFH2", ["李佳蓉", "林子安"]),
    ("張育誠", "UI 設計師 · J", "2024/02/19", "1996/06/30", None, "24", "N/A", []),
    ("李佳蓉", "專案經理 · M", "2020/07/01", "1991/02/08", "2026/06/30", "0", "N/A", ["陳怡君"]),
]
RESIGNED = {p[0] for p in PEOPLE if p[4]}
BY_ME = [p for p in PEOPLE if ME in p[7]]
# 我推薦的同仁：在職依姓名，已離職排最後
ENDORSED = sorted(BY_ME, key=lambda p: (bool(p[4]), p[0]))


# ---- 共用元件 ---------------------------------------------------------------
def avatar(s: Svg, cx, cy, r, name, exited=False):
    s.add(f'<circle cx="{cx}" cy="{cy}" r="{r}" fill="{"#EAEFF6" if exited else TONAL}"/>')
    s.text(cx, cy + r * 0.34, name[0], r * 0.8, SECOND if exited else PRIMARY, 600, "middle")


def elig_tag(s: Svg, x, y, value, size=13, h=24):
    """遠距資格：WFH 以中性外框標籤呈現（不用 tonal，tonal 保留給可操作元素）；N/A 為次要文字。"""
    if value == "N/A":
        s.text(x, y + h / 2 + size * 0.36, "N/A", size, SECOND, 500)
        return tw("N/A", size)
    w = tw(value, size) + 16
    s.rect(x, y, w, h, "white", 6, TAG_LINE, 1)
    s.text(x + 8, y + h / 2 + size * 0.36, value, size, TEXT, 600)
    return w


def dashed(s: Svg, x, y, w, h, rx):
    s.add(f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="{rx}" fill="white" stroke="{TAG_LINE}" '
          f'stroke-width="1.5" stroke-dasharray="6 5"/>')


def runs(s: Svg, x, y, parts, size=14):
    """依序繪製多段文字：parts = [(文字, 顏色, 字重)]。"""
    for t, c, wgt in parts:
        s.text(x, y, t, size, c, wgt)
        x += tw(t, size) - (size * 0.45 if t.endswith("）") else 0)  # 全形右括號字面偏窄
    return x


def rec_parts(recs, label="推薦 "):
    if not recs:
        return [("未設定推薦人", SECOND, 400)]
    out = [(label, SECOND, 400)]
    for i, r in enumerate(recs):
        if i:
            out.append(("、", TEXT, 400))
        if r == ME:
            out.append((f"{r}（我）", TEXT, 600))
        elif r in RESIGNED:
            out.append((f"{r}（已離職）", SECOND, 400))
        else:
            out.append((r, TEXT, 400))
    return out


def checkbox(s: Svg, cx, cy, on):
    if on:
        s.rect(cx - 9, cy - 9, 18, 18, PRIMARY, 4)
        s.icon("check", cx, cy, "white", 0.7, 2.4)
    else:
        s.rect(cx - 9, cy - 9, 18, 18, "white", 4, OUTLINE, 2)


def filter_pill(s: Svg, x, y, w, label, applied=False, open_=False, h=40, size=14):
    """沿用 v13 列內條件下拉：套用中外框＋粗體值；展開中外框＋向上箭頭。"""
    s.rect(x, y, w, h, TONAL, h / 2, PRIMARY if (applied or open_) else None, 1.5)
    s.text(x + 18, y + h / 2 + size * 0.36, label, size, PRIMARY, 600 if applied else 500)
    if open_:
        s.add(f'<g transform="translate({x + w - 24:.1f} {y + h / 2:.1f}) rotate(180)" fill="none" stroke="{PRIMARY}" '
              f'stroke-width="2" stroke-linecap="round" stroke-linejoin="round">{v11.ICONS["down"]}</g>')
    else:
        s.icon("down", x + w - 24, y + h / 2, PRIMARY, 0.9)


def remove_chip(s: Svg, x, y, label):
    w = tw(label, 14) + 72
    s.rect(x, y, w, 40, TONAL, 8)
    s.icon("users", x + 18, y + 20, PRIMARY, 0.7, 1.8)
    s.text(x + 34, y + 25, label, 14, PRIMARY, 500)
    s.icon("close", x + w - 20, y + 20, PRIMARY, 0.6)
    return w


# ---- 同仁清單（桌面） ---------------------------------------------------------
COLS = ((80, "姓名", None), (300, "職稱／職級", None), (488, "入職日期", None), (628, "生日", None),
        (768, "離職日期", None), (908, "遠距工作", None), (1300, "剩餘特休", "end"))
ROW_H = 80


def users_desktop(s: Svg, rows, filt="全部", applied=False, open_=False, hover=None):
    s.desktop_nav("同仁")
    s.page_head("同仁", "同仁基本資料與聯絡方式")
    card_h = 132 + ROW_H * len(rows) + 24
    s.rect(48, 220, 1344, card_h, "white", 20)
    s.select_pill(72, 244, 200, "排序 · 姓名 升冪")
    filter_pill(s, 284, 244, 232, f"遠距推薦人 · {filt}", applied=applied, open_=open_)
    if applied:
        s.button(1160, 248, 140, "清除推薦人篩選", "text", 32, size=13)
    s.text(1368, 270, f"{len(rows)} 人", 14, SECOND, 400, "end")
    s.rect(64, 304, 1312, 48, BG, 12)
    for cx, t, a in COLS:
        s.text(cx, 334, t, 14, SECOND, 600, a)
    y = 352
    for i, (n, role, start, bd, exitd, leave, elig, recs) in enumerate(rows):
        exited = exitd is not None
        c = SECOND if exited else TEXT
        if hover == i:
            s.rect(64, y + 2, 1312, ROW_H - 4, HOVER, 12)
        avatar(s, 100, y + 40, 18, n, exited)
        s.text(130, y + 46 if not exited else y + 34, n, 16, c, 600)
        if exited:
            s.text(130, y + 58, "已離職", 13, SECOND)
        s.text(300, y + 46, role, 16, c)
        s.text(488, y + 46, start, 16, c)
        s.text(628, y + 46, "—" if exited else bd, 16, c)
        s.text(768, y + 46, exitd or "—", 16, c)
        # 遠距工作：上行資格、下行推薦人
        elig_tag(s, 908, y + 14, elig)
        runs(s, 908, y + 62, rec_parts(recs), 14)
        s.text(1300, y + 46, f"{leave} 小時", 16, c, 400, "end")
        s.icon("right", 1340, y + 40, SECOND)
        if i < len(rows) - 1:
            s.line(76, y + ROW_H, 1364, y + ROW_H)
        y += ROW_H
    return card_h


def recommender_menu(s: Svg, x, y, w, checked=(ME,), focus=None):
    """桌面「遠距推薦人」多選選單：勾選立即套用（同仁清單為本機篩選，沿用補助／餐費的即時套用）。"""
    active = sorted({r for p in PEOPLE for r in p[7] if r != ME and r not in RESIGNED})
    gone = sorted({r for p in PEOPLE for r in p[7] if r in RESIGNED})
    items = [("所有推薦人", not checked), "-", (f"我（{ME}）", ME in checked), "-"]
    items += [(p, p in checked) for p in active]
    items += [(p, p in checked, "已離職") for p in gone]
    items += ["-", ("未設定推薦人", "未設定" in checked)]
    h = 8 + 64 + sum(9 if it == "-" else 44 for it in items) + 8
    s.rect(x, y, w, h, "white", 16, filt="menu")
    s.text(x + 16, y + 30, "遠距工作推薦人", 15, TEXT, 600)
    s.text(x + 16, y + 52, "列出由勾選者推薦的同仁", 13, SECOND)
    cy = y + 72
    s.line(x, cy - 1, x + w, cy - 1)
    cy += 8
    for it in items:
        if it == "-":
            s.line(x + 12, cy + 4, x + w - 12, cy + 4)
            cy += 9
            continue
        label, on = it[0], it[1]
        if label == focus:
            s.rect(x + 4, cy, w - 8, 44, HOVER, 8)
        checkbox(s, x + 28, cy + 22, on)
        s.text(x + 52, cy + 27, label, 15, TEXT, 600 if on else 500)
        if len(it) > 2:
            s.text(x + w - 16, cy + 27, it[2], 13, MUTED, 400, "end")
        cy += 44
    return h


# ---- 同仁清單（手機） ---------------------------------------------------------
M_ROW = 108


def users_mobile(s: Svg, H, rows, filt="全部", applied=False, chip=None):
    s.mobile_head()
    s.page_head("同仁", "同仁基本資料與聯絡方式", True)
    s.select_pill(24, 180, 170, "排序 · 姓名 升冪")
    filter_pill(s, 202, 180, 164, f"推薦人 · {filt}", applied=applied)
    y = 236
    if chip:
        remove_chip(s, 24, y, chip)
        s.text(366, y + 25, f"{len(rows)} 人", 14, SECOND, 400, "end")
        y += 56
    s.rect(24, y, 342, M_ROW * len(rows), "white", 16, DIVIDER)
    for i, (n, role, start, bd, exitd, leave, elig, recs) in enumerate(rows):
        exited = exitd is not None
        avatar(s, 60, y + 40, 20, n, exited)
        s.text(92, y + 32, n + ("（已離職）" if exited else ""), 16, SECOND if exited else TEXT, 600)
        s.text(92, y + 56, f"{role} · 特休 {leave} 小時", 14, SECOND)
        tw_ = elig_tag(s, 92, y + 68, elig, 12, 22)
        runs(s, 92 + tw_ + 8, y + 84, rec_parts(recs), 13)
        s.icon("right", 346, y + 40, SECOND)
        if i < len(rows) - 1:
            s.line(92, y + M_ROW, 366, y + M_ROW)
        y += M_ROW
    s.bottom_nav(H, "同仁")
    return y


def recommender_sheet(s: Svg, H, top, checked=(ME,)):
    s.scrim(390, H)
    s.rect(0, top, 390, H - top + 30, "white", 28)
    s.rect(179, top + 12, 32, 4, "#C3CEDC", 2)
    s.text(24, top + 58, "遠距工作推薦人", 22, TEXT, 600)
    s.text(24, top + 84, "勾選後立即更新清單；未勾選表示全部", 14, SECOND)
    active = sorted({r for p in PEOPLE for r in p[7] if r != ME and r not in RESIGNED})
    gone = sorted({r for p in PEOPLE for r in p[7] if r in RESIGNED})
    opts = [(f"我（{ME}）", None)] + [(p, None) for p in active] + [(p, "已離職") for p in gone] + \
        ["-", ("未設定推薦人", None)]
    cy = top + 104
    for o in opts:
        if o == "-":
            s.line(24, cy + 4, 366, cy + 4)
            cy += 9
            continue
        label, hint = o
        on = label.startswith("我") and ME in checked
        checkbox(s, 40, cy + 24, on)
        s.text(64, cy + 29, label, 16, TEXT, 600 if on else 400)
        if hint:
            s.text(366, cy + 29, hint, 13, MUTED, 400, "end")
        cy += 48
    s.button(24, H - 24 - 48, 120, "清除", "text")
    s.button(206, H - 24 - 48, 160, "完成", "filled")


# ---- 個人資料 › 基本資料 ------------------------------------------------------
def endorsed_rows_desktop(s: Svg, x, y, w, rows):
    s.rect(x, y, w, 64 * len(rows), "white", 12, DIVIDER)
    for i, (n, role, start, bd, exitd, leave, elig, recs) in enumerate(rows):
        exited = exitd is not None
        cy = y + i * 64
        if i == 0:
            s.rect(x + 4, cy + 4, w - 8, 56, HOVER, 10)
        avatar(s, x + 32, cy + 32, 18, n, exited)
        s.text(x + 62, cy + 38, n, 16, SECOND if exited else TEXT, 600)
        if exited:
            s.text(x + 62 + tw(n, 16) + 10, cy + 38, "已離職", 13, SECOND)
        s.text(x + 280, cy + 38, role, 15, SECOND)
        s.text(x + 560, cy + 38, "遠距資格", 13, SECOND)
        elig_tag(s, x + 624, cy + 20, elig)
        s.icon("right", x + w - 28, cy + 32, SECOND)
        if i < len(rows) - 1:
            s.line(x + 62, cy + 64, x + w - 16, cy + 64)


def endorsed_rows_mobile(s: Svg, x, y, w, rows):
    s.rect(x, y, w, 72 * len(rows), "white", 16, DIVIDER)
    for i, (n, role, start, bd, exitd, leave, elig, recs) in enumerate(rows):
        exited = exitd is not None
        cy = y + i * 72
        avatar(s, x + 36, cy + 36, 20, n, exited)
        s.text(x + 68, cy + 30, n + ("（已離職）" if exited else ""), 16, SECOND if exited else TEXT, 600)
        s.text(x + 68, cy + 54, role, 13, SECOND)
        tw_ = tw(elig, 12) + 16 if elig != "N/A" else tw("N/A", 12)
        elig_tag(s, x + w - 44 - tw_, cy + 25, elig, 12, 22)
        s.icon("right", x + w - 20, cy + 36, SECOND)
        if i < len(rows) - 1:
            s.line(x + 68, cy + 72, x + w, cy + 72)


def section_head(s: Svg, x, y, count, mobile=False):
    size = 15 if mobile else 16
    end = runs(s, x, y, [("我推薦的同仁", TEXT, 600)], size)
    s.text(end + 8, y, f"· {count} 人" if count else "", 14, SECOND)
    s.icon("lock", (366 if mobile else 1300) - 40, y - 5, SECOND, 0.7)
    s.text(366 if mobile else 1300, y, "唯讀", 13, SECOND, 500, "end")


HELP_D = "同仁在自己的個人資料把你選為「遠距工作推薦人」後會列在這裡；名單由對方維護，這裡無法新增或移除。"
HELP_M = ("同仁把你選為遠距工作推薦人後會列在這裡；", "名單由對方維護，這裡無法新增或移除。")


def profile_desktop(s: Svg, rows):
    card_h = 920 if rows else 860
    v12.profile_frame_desktop(s, 0, card_h)
    s.text(88, 432, "聯絡方式", 14, SECOND, 600)
    s.field(88, 452, 600, "姓名", ME)
    s.field(712, 452, 600, "電話", "0912 345 678")
    s.field(88, 548, 600, "生日", "1990/04/12", trail="calendar")
    s.field(712, 548, 600, "Telegram 使用者名稱", "chen_yijun")
    s.text(88, 652, "遠距工作", 14, SECOND, 600)
    s.field(88, 672, 600, "遠距工作資格", "WFH2", trail="down")
    s.field(712, 672, 600, "遠距工作推薦人", "林子安", trail="down")
    section_head(s, 88, 784, len(rows))
    s.text(88, 810, HELP_D, 14, SECOND)
    y = 830
    if rows:
        endorsed_rows_desktop(s, 88, y, 1224, rows)
        y += 64 * len(rows)
    else:
        dashed(s, 88, y, 1224, 116, 12)
        s.add(f'<circle cx="700" cy="{y + 38}" r="20" fill="{BG}"/>')
        s.icon("users", 700, y + 38, SECOND, 1)
        s.text(700, y + 84, "目前沒有同仁把你選為遠距工作推薦人", 15, TEXT, 500, "middle")
        y += 116
    s.line(48, y + 32, 1392, y + 32)
    s.text(88, y + 76, "尚未修改", 14, SECOND)
    v12.disabled_button(s, 1064, y + 48, 120, "取消變更")
    v12.disabled_button(s, 1192, y + 48, 176, "儲存變更")
    return y


def profile_mobile(s: Svg, H, rows):
    v12.profile_frame_mobile(s, 0)
    y = 326
    for label, val, trail in (("姓名", ME, None), ("電話", "0912 345 678", None), ("生日", "1990/04/12", "calendar"),
                              ("Telegram 使用者名稱", "chen_yijun", None)):
        s.field(24, y, 342, label, val, trail=trail)
        y += 76
    s.text(24, y + 8, "遠距工作", 14, SECOND, 600)
    y += 28
    for label, val in (("遠距工作資格", "WFH2"), ("遠距工作推薦人", "林子安")):
        s.field(24, y, 342, label, val, trail="down")
        y += 76
    y += 8
    section_head(s, 24, y + 8, len(rows), True)
    s.text(24, y + 34, HELP_M[0], 13, SECOND)
    s.text(24, y + 54, HELP_M[1], 13, SECOND)
    y += 70
    if rows:
        endorsed_rows_mobile(s, 24, y, 342, rows)
        y += 72 * len(rows)
    else:
        dashed(s, 24, y, 342, 132, 16)
        s.add(f'<circle cx="195" cy="{y + 40}" r="20" fill="{BG}"/>')
        s.icon("users", 195, y + 40, SECOND, 1)
        s.text(195, y + 84, "目前沒有同仁把你選為", 15, TEXT, 500, "middle")
        s.text(195, y + 106, "遠距工作推薦人", 15, TEXT, 500, "middle")
        y += 132
    s.text(24, y + 44, "尚未修改", 14, SECOND)
    v12.disabled_button(s, 112, y + 20, 116, "取消變更")
    v12.disabled_button(s, 236, y + 20, 130, "儲存變更")
    s.bottom_nav(H)
    return y


# ---- 設計板 -----------------------------------------------------------------
def board_users():
    H = 1000
    b = Board("users-remote", "同仁 · 遠距工作欄", "/Users", "進入頁面", 880, H)
    users_desktop(b.d, PEOPLE, hover=1)
    users_mobile(b.m, H, PEOPLE)
    b.dcall += [(892, 304, 1), (892, 432 + 14, 2), (892, 752 + 30, 3), (284, 244, 4)]
    b.mcall += [(76, 236 + 108 + 79, 5)]
    b.notes = [
        "① 新增「遠距工作」欄（離職日期與剩餘特休之間）：上行遠距資格、下行推薦人，同一人的資格與推薦人一起讀，不拆兩欄。表頭可排序，排序依資格 WFH4.5 → WFH2 → N/A。",
        "② 資格以中性外框標籤（WFH2／WFH4.5）呈現，N/A 為次要文字；不用 tonal 底色，因為 tonal 保留給可操作或已選取元素。推薦人全部列出、以頓號分隔並可換行，不截斷成「等 N 人」。",
        "③ 推薦人是自己時寫「陳怡君（我）」並加粗；已離職的推薦人保留並加註「（已離職）」、改次要色，避免關係無聲消失。沒有推薦人時顯示「未設定推薦人」。離職同仁列整列為次要色，沿用 v11。",
        "④ 工具列在排序右側新增「遠距推薦人」篩選（見 users-remote-filter）。整列點擊開啟詳情的行為不變；詳情 Dialog 的推薦人同樣加註「（已離職）」。",
        "⑤ 手機列表每列加第三行：資格標籤＋「推薦 姓名」；列高 76 → 108px，其餘沿用 v11 單卡分隔列表。示意資料；靜態設計，非可操作產品。",
    ]
    b.render()


def board_users_filter():
    H = 960
    b = Board("users-remote-filter", "同仁 · 依遠距推薦人篩選", "/Users",
              "點擊「遠距推薦人」並勾選「我」（桌面）／點擊「推薦人」（手機）", 860, H)
    users_desktop(b.d, BY_ME, filt="我", applied=True, open_=True)
    mh = recommender_menu(b.d, 284, 292, 300, focus=f"我（{ME}）")
    users_mobile(b.m, H, BY_ME, filt="我", applied=True, chip="推薦人：我")
    recommender_sheet(b.m, H, 470)
    b.dcall += [(284, 244, 1), (272, 292 + 36, 2), (272, 292 + 72 + 8 + 44 + 9 + 22, 3), (272, 292 + mh - 30, 4),
                (1160, 248, 5)]
    b.mcall += [(14, 236, 6), (372, 470 + 30, 7)]
    b.notes = [
        "① 「遠距推薦人」為列內多選下拉，沿用 v13 首頁篩選的觸發器語彙：展開或套用時加 1.5px 主色外框，套用後以粗體顯示值（1 人顯示姓名、2 人以上「N 人」、只選自己顯示「我」）。",
        "② 同仁清單是已載入資料的本機篩選，勾選即更新清單、選單不關閉（同補助與餐費的即時套用），不採首頁的草稿制；表頭說明「列出由勾選者推薦的同仁」。",
        "③ 「我（陳怡君）」置頂，回答「我推薦了誰」；其後為目前在名單中出現過的推薦人，已離職者以「已離職」附註並排在在職者之後。多選之間為 OR。",
        "④ 「未設定推薦人」放最後，用於找出尚未填推薦人的同仁；可與具名推薦人同時勾選。",
        "⑤ 套用中於工具列右側顯示「清除推薦人篩選」（text）；清除後焦點回到觸發器。篩選不寫入偏好，離開頁面即重設（與排序一致）。",
        "⑥ 手機在排序列下方顯示可移除條件 chip「推薦人：我 ✕」與人數；點 ✕ 立即清除。",
        "⑦ 手機點「推薦人」開啟共用底部面板（app-bottom-sheet-panel）：勾選即更新背後清單，「完成」關閉、「清除」清空。",
        "無符合資料時沿用清單空狀態位置，改寫為「沒有符合推薦人條件的同仁」＋「清除推薦人篩選」（text）。示意資料；靜態設計，非可操作產品。",
    ]
    b.render()


def board_profile():
    H = 1300
    b = Board("profile-endorsed", "個人資料 · 我推薦的同仁", "/MyProfile", "進入頁面（基本資料）", 1160, H)
    yd = profile_desktop(b.d, ENDORSED)
    ym = profile_mobile(b.m, H, ENDORSED)
    b.dcall += [(70, 779, 1), (1312, 764, 2), (88, 830, 3), (88, 830 + 128, 4), (1192, yd + 48, 5)]
    b.mcall += [(24, ym - 72 * len(ENDORSED), 3)]
    b.notes = [
        "① 「我推薦的同仁」放在基本資料 ›「遠距工作」群組，緊接在「遠距工作推薦人」之後：上面是誰推薦我（可編輯），下面是我推薦了誰（唯讀），同一組內雙向對照。",
        "② 標題右側以鎖頭＋「唯讀」標示，說明文字講清楚來源與調整方式：名單由對方在自己的資料中選擇，這裡無法新增或移除。不放編輯控制項，也不計入「已修改 N 個欄位」。",
        "③ 每列：頭像、姓名、職稱 · 職級、對方的遠距資格與尾端箭頭；整列點擊開啟該同仁的詳情 Dialog（與同仁清單同一入口），關閉後焦點回到該列。",
        "④ 已離職者保留、以次要色＋「已離職」標示並排在最後；在職者依姓名排序。人數含已離職者。",
        "⑤ 唯讀清單不影響表單：「取消變更／儲存變更」只管上方欄位，未修改時停用（v12 規則不變）。手機有修改時儲存列固定在底部導覽上方，不遮住清單最後一列。",
        "管理員「編輯同仁資料」Dialog 中標題改為「林子安推薦的同仁」，清單改為不可點擊（見 users-edit-endorsed）。示意資料；靜態設計，非可操作產品。",
    ]
    b.render()


def board_profile_empty():
    H = 1180
    b = Board("profile-endorsed-empty", "個人資料 · 我推薦的同仁（空狀態）", "/MyProfile",
              "沒有任何同仁把自己選為推薦人", 1080, H)
    yd = profile_desktop(b.d, [])
    profile_mobile(b.m, H, [])
    b.dcall += [(70, 830, 1)]
    b.notes = [
        "① 沒有人把你選為推薦人時，保留區塊與標題（不帶人數），以虛線外框內的圖示＋一句話說明；不提供動作按鈕，因為這份名單只能由同仁自己的資料產生。",
        "載入中：區塊內顯示兩列骨架列（同仁清單的載入樣式）；載入失敗：「暫時無法載入推薦名單」＋「重新載入」tonal 按鈕，不影響上方表單編輯與儲存。",
        "資料來源為頁面已訂閱的同仁清單（userService.list$）在前端反查，不新增 Firestore 查詢、索引或安全規則。示意資料；靜態設計，非可操作產品。",
    ]
    b.render()


EDIT_TABS = ["基本資料", "進階資料", "特休", "補助額度", "職場屬性報告"]
TARGET = "林子安"
BY_TARGET = sorted([p for p in PEOPLE if TARGET in p[7]], key=lambda p: (bool(p[4]), p[0]))
HELP_EDIT = (f"同仁在自己的個人資料把{TARGET}選為遠距工作推薦人後會列在這裡；", "名單由對方維護，這裡無法新增或移除。")


def endorsed_plain(s: Svg, x, y, w, rows, rh=64, mobile=False):
    """編輯 Dialog 內的唯讀清單：不可點擊、無尾端箭頭，避免在編輯中再疊一層詳情 Dialog。"""
    s.rect(x, y, w, rh * len(rows), BG, 12)
    for i, (n, role, start, bd, exitd, leave, elig, recs) in enumerate(rows):
        exited = exitd is not None
        cy = y + i * rh
        avatar(s, x + 32, cy + rh / 2, 18, n, exited)
        if mobile:
            s.text(x + 62, cy + 30, n + ("（已離職）" if exited else ""), 15, SECOND if exited else TEXT, 600)
            s.text(x + 62, cy + 52, role, 13, SECOND)
            tw_ = tw(elig, 12) + 16 if elig != "N/A" else tw("N/A", 12)
            elig_tag(s, x + w - 16 - tw_, cy + rh / 2 - 11, elig, 12, 22)
        else:
            s.text(x + 62, cy + 38, n, 16, SECOND if exited else TEXT, 600)
            s.text(x + 260, cy + 38, role, 15, SECOND)
            s.text(x + w - 120, cy + 38, "遠距資格", 13, SECOND)
            elig_tag(s, x + w - 56, cy + 20, elig)
        if i < len(rows) - 1:
            s.line(x + 62, cy + rh, x + w - 16, cy + rh)


def edit_section_head(s: Svg, x, y, right, count, size=16):
    end = runs(s, x, y, [(f"{TARGET}推薦的同仁", TEXT, 600)], size)
    s.text(end + 8, y, f"· {count} 人", 14, SECOND)
    s.icon("lock", right - 40, y - 5, SECOND, 0.7)
    s.text(right, y, "唯讀", 13, SECOND, 500, "end")


def board_edit():
    H = 1000
    b = Board("users-edit-endorsed", "編輯同仁資料 · 推薦的同仁", "/Users",
              "同仁列 → 詳情「編輯資料」（管理員）→ 修改遠距工作資格", H, 900)
    s = b.d
    users_desktop(s, PEOPLE)
    s.scrim(1440, H)
    x0, y0, w = 272, 70, 896
    s.rect(x0, y0, w, 860, "white", 28, filt="menu")
    s.text(x0 + 24, y0 + 48, "編輯同仁資料", 22, TEXT, 600)
    s.icon("close", x0 + w - 36, y0 + 40, SECOND)
    avatar(s, x0 + 56, y0 + 112, 32, TARGET)
    s.text(x0 + 104, y0 + 106, TARGET, 20, TEXT, 700)
    s.text(x0 + 104, y0 + 130, "前端工程師 · M · 到職 2022/08/01", 14, SECOND)
    tx = x0 + 8
    for i, t in enumerate(EDIT_TABS):
        tw_ = tw(t, 15) + 40
        s.text(tx + 20, y0 + 190, t, 15, PRIMARY if i == 0 else SECOND, 600)
        if i == 0:
            s.rect(tx + 10, y0 + 206, tw_ - 20, 4, PRIMARY, 2)
        if i == 1:
            s.icon("shield", tx + tw_ - 10, y0 + 185, SECOND, 0.5)
            tx += 8
        tx += tw_
    s.line(x0, y0 + 210, x0 + w, y0 + 210)
    lx, rx, fw = x0 + 24, x0 + 460, 412
    s.text(lx, y0 + 248, "聯絡方式", 14, SECOND, 600)
    s.field(lx, y0 + 268, fw, "姓名", TARGET)
    s.field(rx, y0 + 268, fw, "電話", "0933 222 111")
    s.field(lx, y0 + 344, fw, "生日", "1992/09/03", trail="calendar")
    s.field(rx, y0 + 344, fw, "Telegram 使用者名稱", "lin_zian")
    s.text(lx, y0 + 436, "遠距工作", 14, SECOND, 600)
    s.field(lx, y0 + 456, fw, "遠距工作資格", "WFH4.5", focused=True, trail="down")
    s.text(lx + 16, y0 + 532, "已修改", 12, PRIMARY, 500)
    s.field(rx, y0 + 456, fw, "遠距工作推薦人", "陳怡君、王柏宇", trail="down")
    edit_section_head(s, lx, y0 + 576, x0 + w - 24, len(BY_TARGET))
    s.text(lx, y0 + 602, HELP_EDIT[0] + HELP_EDIT[1], 14, SECOND)
    endorsed_plain(s, lx, y0 + 620, w - 48, BY_TARGET)
    ay = y0 + 620 + 64 * len(BY_TARGET) + 24
    s.line(x0, ay, x0 + w, ay)
    s.text(lx, ay + 44, "已修改 1 個欄位", 14, SECOND)
    s.button(x0 + w - 328, ay + 16, 120, "取消變更", "text")
    s.button(x0 + w - 200, ay + 16, 176, "儲存變更", "filled")
    day = ay

    m = b.m
    users_mobile(m, 900, PEOPLE[:4])
    m.scrim(390, 900)
    mx, my, mw, mh_ = 16, 45, 358, 810
    m.rect(mx, my, mw, mh_, "white", 28, filt="menu")
    m.text(mx + 24, my + 46, "編輯同仁資料", 20, TEXT, 600)
    m.icon("close", mx + mw - 32, my + 38, SECOND)
    m.line(mx, my + 72, mx + mw, my + 72)
    m.text(mx + 24, my + 98, "已捲動至「遠距工作」群組", 12, MUTED)
    fx, fw2 = mx + 16, mw - 32
    m.text(fx, my + 128, "遠距工作", 14, SECOND, 600)
    m.field(fx, my + 146, fw2, "遠距工作資格", "WFH4.5", focused=True, trail="down")
    m.text(fx + 16, my + 220, "已修改", 12, PRIMARY, 500)
    m.field(fx, my + 248, fw2, "遠距工作推薦人", "陳怡君、王柏宇", trail="down")
    edit_section_head(m, fx, my + 340, fx + fw2, len(BY_TARGET), 15)
    for i, t in enumerate(("同仁在自己的個人資料把林子安選為", "遠距工作推薦人後會列在這裡；", "名單由對方維護，這裡無法新增或移除。")):
        m.text(fx, my + 366 + i * 20, t, 13, SECOND)
    endorsed_plain(m, fx, my + 424, fw2, BY_TARGET, 72, True)
    ay = my + 424 + 72 * len(BY_TARGET) + 24
    m.line(mx, ay, mx + mw, ay)
    m.text(fx, ay + 34, "已修改 1 個欄位", 13, SECOND)
    m.button(fx, ay + 52, 120, "取消變更", "text")
    m.button(fx + fw2 - 180, ay + 52, 180, "儲存變更", "filled")
    b.dcall += [(x0 - 18, y0 + 40, 1), (x0 - 18, y0 + 570, 2), (x0 - 18, y0 + 652, 3), (x0 + w - 200, day + 16, 4)]
    b.mcall += [(mx + mw - 4, my + 312, 2), (mx + mw - 4, my + 424, 3)]
    b.notes = [
        "① 「編輯同仁資料」Dialog（896px、最大 90dvh，沿用 v12 dialog 模式：標題列 sticky、右上 ✕；分頁為基本資料／進階資料／特休／補助額度／職場屬性報告，不含通知）。",
        "② 「遠距工作」群組在推薦人欄位後同樣列出唯讀區塊，標題改為受編輯者「林子安推薦的同仁 · N 人」，說明改為第三人稱；右側鎖頭＋「唯讀」。",
        "③ Dialog 內的清單只呈現、不可點擊（無尾端箭頭、淡底不加框）：避免在編輯中疊開另一位同仁的詳情 Dialog，也避免未儲存修改被中斷。要查看該同仁請關閉後從同仁清單開啟。",
        "④ 動作列只管上方欄位：修改「遠距工作資格」後顯示「已修改 1 個欄位」並啟用「儲存變更」；唯讀清單不計入、不受「取消變更」影響。dialog 模式動作列在內容末端，不固定（沿用 v12）。",
        "手機 Dialog 為視窗寬減 32px，本圖為捲動到「遠距工作」群組的狀態；清單列高 72px，資格標籤靠右。已離職者規則與個人資料相同（次要色＋「已離職」、排在最後）。示意資料；靜態設計，非可操作產品。",
    ]
    b.render()


def relabel():
    for name in os.listdir(OUT):
        if name.endswith(".svg"):
            p = os.path.join(OUT, name)
            with open(p, encoding="utf-8") as f:
                txt = f.read()
            with open(p, "w", encoding="utf-8") as f:
                f.write(txt.replace("第十一版 · ", "第十四版 · "))


def gallery_and_checksums():
    svgs = sorted(n for n in os.listdir(OUT) if n.endswith(".svg"))
    cards = "".join(f'<a href="{n}"><img loading="lazy" src="{n}" alt="{n[:-4]}">{n[:-4]}</a>' for n in svgs)
    with open(os.path.join(OUT, "gallery.html"), "w", encoding="utf-8") as f:
        f.write('<!doctype html><html lang="zh-Hant"><meta charset="utf-8"><meta name="viewport" content="width=device-width">'
                '<title>NGEip v14 設計圖庫</title><style>body{font:16px sans-serif;margin:24px;background:#f3f7fd;color:#172b46}'
                'main{display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:24px}'
                'img{width:100%;height:240px;object-fit:contain;background:white}a{color:#005cbb}</style>'
                f'<h1>NGEip v14 設計圖庫</h1><p>{len(svgs)} 張差異設計板；其餘見 <a href="../v13/gallery.html">v13</a>、'
                f'<a href="../v12/gallery.html">v12</a>、<a href="../v11/gallery.html">v11</a>、'
                f'<a href="../v10/gallery.html">v10</a> 圖庫。</p><main>{cards}</main>')
    sums = {}
    for rel in ["assets/logo.png"] + svgs:
        with open(os.path.join(OUT, rel), "rb") as f:
            sums[rel] = hashlib.sha256(f.read()).hexdigest()
    with open(os.path.join(OUT, "checksums.json"), "w", encoding="utf-8") as f:
        json.dump(sums, f, indent=2, ensure_ascii=False)
        f.write("\n")


if __name__ == "__main__":
    os.makedirs(os.path.join(OUT, "assets"), exist_ok=True)
    shutil.copyfile(os.path.join(OUT, "..", "v13", "assets", "logo.png"), os.path.join(OUT, "assets", "logo.png"))
    board_users()
    board_users_filter()
    board_profile()
    board_profile_empty()
    board_edit()
    relabel()
    gallery_and_checksums()
    print("ok")

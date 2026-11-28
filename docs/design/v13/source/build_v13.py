#!/usr/bin/env python3
"""NGEip 第十三版設計板產生器。

重用 v11 產生器的元件庫（色票、按鈕、chip、選單、外框），只新增首頁申請紀錄的
「加班通報」篩選：條件選取（桌面列內多選／手機篩選面板）、套用後清單、無結果狀態。
所有姓名、日期與時數皆為示意資料。

用法：python3 docs/design/v13/source/build_v13.py
"""
from __future__ import annotations

import importlib.util
import json
import hashlib
import os
import shutil

HERE = os.path.dirname(__file__)
OUT = os.path.normpath(os.path.join(HERE, ".."))
_spec = importlib.util.spec_from_file_location(
    "build_v11", os.path.join(HERE, "..", "..", "v11", "source", "build_v11.py")
)
v11 = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(v11)
v11.OUT = OUT

Svg, Board, tw = v11.Svg, v11.Board, v11.tw
PRIMARY, TONAL, BG, TEXT, SECOND = v11.PRIMARY, v11.TONAL, v11.BG, v11.TEXT, v11.SECOND
OUTLINE, DIVIDER, HOVER, BOARD = v11.OUTLINE, v11.DIVIDER, v11.HOVER, v11.BOARD
MUTED = "#8A97A8"

v11.ICONS.update({
    "megaphone": '<path d="M-8-2.5v5h3.5L4 7V-7l-8.5 4.5Z"/><path d="M-5 2.5l1.5 5h3"/><path d="M7-3a4 4 0 0 1 0 6"/>',
})

ME = "陳怡君"
# (狀態, 申請人, 類型, 日期, 時段, 時數, 原因, 加班通報人)
ROWS = [
    ("approved", "林子安", "特休", "11/16", "09:00–18:00", "8", "個人行程", None),
    ("pending", "陳怡君", "特休", "11/15", "09:00–18:00", "8", "家庭事務", None),
    ("approved", "王柏宇", "加班", "11/14", "19:00–22:00", "3", "專案功能調整", "林子安"),
    ("approved", "李佳蓉", "特休", "11/13", "09:00–18:00", "8", "就醫", None),
    ("approved", "張育誠", "加班", "11/12", "19:00–21:00", "2", "上線支援", "陳怡君"),
    ("pending", "吳欣怡", "加班", "11/11", "19:00–22:00", "3", "系統維護", "林子安"),
    ("approved", "王柏宇", "加班", "11/06", "20:00–23:00", "3", "資料庫遷移", "林子安"),
]
BY_LIN = [r for r in ROWS if r[7] == "林子安"]


# ---- 共用元件 ---------------------------------------------------------------
def checkbox(s: Svg, cx, cy, on):
    if on:
        s.rect(cx - 9, cy - 9, 18, 18, PRIMARY, 4)
        s.icon("check", cx, cy, "white", 0.7, 2.4)
    else:
        s.rect(cx - 9, cy - 9, 18, 18, "white", 4, OUTLINE, 2)


def filter_pill(s: Svg, x, y, w, label, applied=False, open_=False, h=40, size=14):
    """首頁列內條件下拉。套用中：外框＋粗體值；展開中：外框＋向上箭頭。"""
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
    s.icon("megaphone", x + 18, y + 20, PRIMARY, 0.7, 1.8)
    s.text(x + 32, y + 25, label, 14, PRIMARY, 500)
    s.icon("close", x + w - 20, y + 20, PRIMARY, 0.6)
    return w


# ---- 首頁框架（桌面） --------------------------------------------------------
CARD_X, CARD_W = 48, 944


def side_panels(s: Svg):
    x, w = 1016, 376
    s.rect(x, 220, w, 176, "white", 20)
    s.text(x + 24, 260, "今日值班", 20, TEXT, 600)
    s.text(x + 24, 284, "11/18 · Ops Duty", 13, SECOND)
    for i, (k, v) in enumerate((("早班", "林子安"), ("中班", "王柏宇、張育誠"), ("On-call", "吳欣怡"))):
        s.text(x + 24, 320 + i * 26, k, 14, SECOND)
        s.text(x + 120, 320 + i * 26, v, 14, TEXT, 500)
    s.rect(x, 412, w, 268, "white", 20)
    s.text(x + 24, 452, "同仁", 20, TEXT, 600)
    for i, n in enumerate(("林子安", "王柏宇", "李佳蓉", "張育誠")):
        cy = 494 + i * 46
        s.add(f'<circle cx="{x + 40}" cy="{cy}" r="16" fill="{TONAL}"/>')
        s.text(x + 40, cy + 5, n[0], 14, PRIMARY, 600, "middle")
        s.text(x + 68, cy + 5, n, 15, TEXT, 500)
    s.text(x + 24, 660, "查看所有同仁", 14, PRIMARY, 500)


def home_desktop(s: Svg, rows, callout="全部", applied=False, open_=False, period="本月",
                 dates="2026/11/01 – 2026/11/30", summary="本月 · 所有申請人", hover=None):
    s.desktop_nav("出勤與申請")
    s.page_head("出勤與申請", "管理申請紀錄，掌握團隊動態")
    s.button(816, 116, 176, "新增申請", "filled", 52, "plus")
    side_panels(s)
    card_h = max(560, 412 + 64 * max(len(rows), 3) + 56)
    s.rect(CARD_X, 220, CARD_W, card_h, "white", 20)
    s.text(284, 262, "申請紀錄", 17, PRIMARY, 600, "middle")
    s.text(756, 262, "月統計", 17, SECOND, 600, "middle")
    s.rect(72, 280, 424, 4, PRIMARY, 2)
    s.line(CARD_X, 284, CARD_X + CARD_W, 284)
    # 篩選列：期間｜起訖……申請人｜加班通報（新增）｜排序
    filter_pill(s, 72, 304, 116, period)
    s.text(204, 330, dates, 14, SECOND)
    filter_pill(s, 456, 304, 180, "申請人 · 全部")
    filter_pill(s, 648, 304, 212, f"加班通報 · {callout}", applied=applied, open_=open_)
    s.button(872, 304, 96, "排序", "text", 40, "sort")
    # 摘要列
    s.text(72, 378, summary, 14, SECOND)
    if applied:
        s.button(812, 358, 120, "清除加班通報", "text", 32, size=13)
    s.text(968, 378, f"共 {len(rows)} 筆", 14, SECOND, 400, "end")
    if not rows:
        return card_h
    s.rect(64, 392, 912, 44, BG, 12)
    for cx, t, a in ((80, "狀態", None), (200, "申請人", None), (304, "類型", None), (436, "日期／時段", None),
                     (636, "時數", "end"), (676, "原因", None)):
        s.text(cx, 420, t, 14, SECOND, 600, a)
    y = 436
    for i, (st, name, typ, day, tm, hrs, reason, who) in enumerate(rows):
        if hover == i:
            s.rect(64, y + 2, 912, 60, HOVER, 12)
        s.chip(80, y + 16, st)
        s.text(200, y + 38, name, 16, TEXT, 600)
        if applied and typ == "加班":
            s.text(304, y + 30, typ, 16)
            s.text(304, y + 52, f"通報 {who or '未填'}", 13, SECOND)
        else:
            s.text(304, y + 38, typ, 16)
        s.text(436, y + 30, day, 16)
        s.text(436, y + 52, tm, 13, SECOND)
        s.text(636, y + 38, hrs, 16, TEXT, 400, "end")
        s.text(676, y + 38, reason, 16)
        s.dots_btn(948, y + 32)
        if i < len(rows) - 1:
            s.line(76, y + 64, 964, y + 64)
        y += 64
    return card_h


def callout_menu(s: Svg, x, y, w, checked=("林子安",), focus="林子安"):
    """桌面「加班通報」多選選單：草稿於選單關閉時套用（同申請人選單）。"""
    people = ["林子安", "王柏宇", "張育誠", "李佳蓉", "吳欣怡"]
    items = [("所有通報人", not checked), "-", (f"我（{ME}）", ME in checked), "-"]
    items += [(p, p in checked) for p in people]
    items += ["-", ("未填通報人", "未填" in checked, "舊資料")]
    h = 8 + 64 + sum(9 if it == "-" else 44 for it in items) + 8
    s.rect(x, y, w, h, "white", 16, filt="menu")
    s.text(x + 16, y + 30, "加班通報人", 15, TEXT, 600)
    s.text(x + 16, y + 52, "只列出由勾選者通報的加班申請", 13, SECOND)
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


# ---- 首頁框架（手機） --------------------------------------------------------
def home_mobile(s: Svg, H, rows, badge=0, chip=None, summary="本月 · 所有申請人", fab=True,
                period="本月 · 2026/11"):
    s.mobile_head()
    s.page_head("出勤與申請", "管理申請紀錄，掌握團隊動態", True)
    s.rect(16, 176, 358, 60, TONAL, 18)
    s.icon("calendar", 44, 206, PRIMARY, 0.9)
    s.text(68, 199, "今日值班", 13, SECOND)
    s.text(68, 222, "早班 林子安 · 中班 王柏宇、張育誠", 15, TEXT, 600)
    s.icon("right", 352, 206, PRIMARY, 0.9)
    s.rect(16, 252, 358, 52, "white", 18)
    s.text(105, 284, "申請紀錄", 16, PRIMARY, 600, "middle")
    s.text(285, 284, "月統計", 16, SECOND, 600, "middle")
    s.rect(40, 300, 130, 4, PRIMARY, 2)
    filter_pill(s, 24, 320, 206, period)
    s.button(242, 320, 124, "篩選", "tonal", 40, "filter")
    if badge:
        s.add(f'<circle cx="352" cy="324" r="10" fill="{PRIMARY}" stroke="{BG}" stroke-width="2"/>')
        s.text(352, 328.5, str(badge), 12, "white", 700, "middle")
    y = 376
    if chip:
        remove_chip(s, 24, y, chip)
        y += 52
    s.text(24, y + 14, summary, 14, SECOND)
    s.text(366, y + 14, f"{len(rows)} 筆", 14, SECOND, 400, "end")
    y += 32
    for st, name, typ, day, tm, hrs, reason, who in rows:
        tall = chip is not None and typ == "加班"
        ch = 140 if tall else 116
        if y + ch > H - 84:
            break
        s.rect(24, y, 342, ch, "white", 16, DIVIDER)
        s.text(40, y + 32, f"{name} · {typ}", 17, TEXT, 600)
        cw = s.chip_w(st)
        s.chip(366 - 12 - cw, y + 12, st)
        s.text(40, y + 62, f"{day} · {tm}", 15, SECOND)
        s.text(350, y + 62, f"{hrs} 小時", 15, SECOND, 400, "end")
        ry = y + 92
        if tall:
            s.icon("megaphone", 48, ry - 5, SECOND, 0.62, 1.8)
            s.text(62, ry, f"通報 {who or '未填'}", 14, SECOND)
            ry += 26
        s.text(40, ry, reason, 15, TEXT)
        s.dots_btn(338, ry - 6)
        y += ch + 12
    if fab:
        s.fab(214, H - 84 - 68, "新增申請")
    s.bottom_nav(H, "出勤")
    return y


def filter_sheet(s: Svg, H, top, callout_value, focused=False):
    s.scrim(390, H)
    s.rect(0, top, 390, H - top + 30, "white", 28)
    s.rect(179, top + 12, 32, 4, "#C3CEDC", 2)
    s.text(24, top + 58, "篩選申請紀錄", 22, TEXT, 600)
    s.text(24, top + 84, "按「套用篩選」後才更新清單", 14, SECOND)
    s.field(24, top + 112, 342, "時間範圍", "本月", trail="down")
    s.field(24, top + 188, 342, "申請人（未選表示全部）", "所有申請人", trail="down")
    s.field(24, top + 264, 342, "加班通報（未選表示全部）", callout_value, focused=focused, trail="down")
    s.text(40, top + 338, "只列出由所選通報人通報的加班申請", 12, SECOND)
    s.field(24, top + 360, 342, "排序", "日期由新到舊", trail="down")
    s.button(24, H - 24 - 48, 120, "取消", "text")
    s.button(206, H - 24 - 48, 160, "套用篩選", "filled")


def mobile_options(s: Svg, x, y, w, checked=("林子安",)):
    opts = [(f"我（{ME}）", None), ("林子安", None), ("王柏宇", None), ("張育誠", None), ("李佳蓉", None),
            "-", ("未填通報人", "舊資料")]
    h = 8 + sum(9 if o == "-" else 48 for o in opts) + 8
    s.rect(x, y, w, h, "white", 12, filt="menu")
    cy = y + 8
    for o in opts:
        if o == "-":
            s.line(x + 12, cy + 4, x + w - 12, cy + 4)
            cy += 9
            continue
        label, hint = o
        on = label in checked
        if on:
            s.rect(x + 4, cy, w - 8, 48, HOVER, 8)
        checkbox(s, x + 28, cy + 24, on)
        s.text(x + 52, cy + 29, label, 16, TEXT, 600 if on else 400)
        if hint:
            s.text(x + w - 16, cy + 29, hint, 13, MUTED, 400, "end")
        cy += 48
    return h


# ---- 設計板 -----------------------------------------------------------------
def board_select():
    H = 920
    b = Board("home-callout-filter", "加班通報篩選 · 選取條件", "首頁 /",
              "點擊「加班通報」下拉（桌面）／篩選 → 加班通報（手機）", 900, H)
    s = b.d
    home_desktop(s, ROWS[:6], open_=True)
    mh = callout_menu(s, 648, 352, 300)
    m = b.m
    home_mobile(m, H, ROWS[:4], fab=False)
    top = 150
    filter_sheet(m, H, top, "林子安", focused=True)
    mobile_options(m, 24, top + 324, 342)
    b.dcall += [(648, 304, 1), (636, 352 + 36, 2), (636, 352 + mh - 30, 3)]
    b.mcall += [(24, top + 264, 4), (366, H - 24 - 48, 5)]
    b.notes = [
        "① 新條件「加班通報」放在「申請人」右側，與其同為列內多選下拉；選單展開時觸發器加外框、箭頭朝上。標籤寫完整的「加班通報」，不縮成圖示。",
        "② 選單表頭說明篩選範圍：只比對加班申請（加班類型才有通報人）。勾選即改草稿、選單不關閉；關閉（點外部、Escape、Tab 離開）時才套用，與申請人選單同一規則。",
        "③ 「我（陳怡君）」置頂並以分隔線與同仁分開；名單沿用申請人選單的在職＋離職保留期同仁。「未填通報人」放最後，用於找出缺少通報人的舊資料。",
        "④ 手機在既有「篩選申請紀錄」面板中，申請人與排序之間新增「加班通報（未選表示全部）」多選欄位，下方 helper 說明只比對加班申請；選項同桌面但不需「所有通報人」（未選即全部）。",
        "⑤ 手機維持草稿：按「套用篩選」才更新清單，「取消」不變更；面板開啟時隱藏 FAB。條件以使用者偏好保存，下次進入首頁沿用（同申請人）。示意資料；靜態設計，非可操作產品。",
    ]
    b.render()


def board_applied():
    H = 900
    b = Board("home-callout-applied", "加班通報篩選 · 已套用", "首頁 /",
              "加班通報勾選「林子安」並關閉選單／套用篩選", 820, H)
    s = b.d
    home_desktop(s, BY_LIN, callout="林子安", applied=True,
                 summary="本月 · 所有申請人 · 加班通報：林子安", hover=0)
    m = b.m
    home_mobile(m, H, BY_LIN, badge=1, chip="加班通報：林子安")
    b.dcall += [(648, 304, 1), (56, 374, 2), (400, 468, 3), (792, 374, 4)]
    b.mcall += [(378, 304, 5), (14, 392, 6), (14, 539, 3)]
    b.notes = [
        "① 套用後觸發器顯示值並加外框＋粗體（1 人顯示姓名，2 人以上顯示「N 人」，含「我」時顯示「我」）；不改成實心，避免與「新增申請」爭主要層級。",
        "② 摘要列追加「加班通報：林子安」（多人以頓號列出），筆數同步更新；與申請人條件為 AND。",
        "③ 篩選中時，加班列在類型下方加一行「通報 林子安」，說明這筆為何符合條件；未篩選時維持 v10／v11 列內容不變。",
        "④ 「清除加班通報」為 text 按鈕，只清除本條件，期間、申請人與排序保留；清除後焦點回到「加班通報」觸發器。",
        "⑤ 手機「篩選」按鈕右上以數字徽章標示啟用中的進階條件數（申請人＋加班通報，不含期間）；讀屏唸「篩選，已套用 1 個條件」。",
        "⑥ 手機在摘要上方顯示可移除條件 chip（圖示＋文字），點 ✕ 直接清除並更新清單；chip 高 40px。月統計分頁不受此條件影響。",
    ]
    b.render()


def board_empty():
    H = 860
    b = Board("home-callout-empty", "加班通報篩選 · 無符合資料", "首頁 /",
              "期間「今天」＋加班通報「王柏宇」", 760, H)
    s = b.d
    card_h = home_desktop(s, [], period="今天", dates="2026/11/18", callout="王柏宇", applied=True,
                          summary="今天 · 所有申請人 · 加班通報：王柏宇")
    cx = CARD_X + CARD_W / 2
    s.add(f'<circle cx="{cx}" cy="476" r="32" fill="{BG}"/>')
    s.icon("megaphone", cx, 476, SECOND, 1.4, 1.6)
    s.text(cx, 544, "今天沒有王柏宇通報的加班申請", 20, TEXT, 600, "middle")
    s.text(cx, 576, "加班通報只比對加班申請。可改選期間，或清除這個條件查看全部申請。", 15, SECOND, 400, "middle")
    s.button(cx - 160, 604, 152, "改看本月", "outlined", 44)
    s.button(cx + 8, 604, 152, "清除加班通報", "text", 44)
    m = b.m
    home_mobile(m, H, [], badge=1, chip="加班通報：王柏宇", summary="今天 · 所有申請人", period="今天 · 11/18")
    m.add(f'<circle cx="195" cy="494" r="28" fill="white"/>')
    m.icon("megaphone", 195, 494, SECOND, 1.2, 1.6)
    m.text(195, 554, "今天沒有王柏宇通報的加班申請", 17, TEXT, 600, "middle")
    m.text(195, 582, "加班通報只比對加班申請。", 14, SECOND, 400, "middle")
    m.text(195, 604, "可改選期間，或清除這個條件。", 14, SECOND, 400, "middle")
    m.button(48, 626, 140, "改看本月", "outlined", 44)
    m.button(202, 626, 140, "清除加班通報", "text", 44)
    b.dcall += [(cx - 160, 604, 1)]
    b.mcall += [(44, 626, 1)]
    b.notes = [
        "① 無結果時直接說明「誰、哪段期間」沒有資料與原因，並提供兩個復原動作：改看本月（outlined，僅在期間不是本月時出現）、清除加班通報（text）。",
        "不顯示表頭與空表格。若同時套用申請人條件，標題改為「沒有符合條件的加班申請」，動作改為「清除加班通報」＋「清除所有條件」。",
        "載入中與載入失敗沿用現有狀態（骨架列／「暫時無法載入申請紀錄」＋重新載入），不因新條件新增狀態。所選通報人已超過離職保留期時，條件仍保留並在選單以「（已離職）」標示。",
        "示意資料；靜態設計，非可操作產品。",
    ]
    b.render()


def relabel():
    for name in os.listdir(OUT):
        if name.endswith(".svg"):
            p = os.path.join(OUT, name)
            with open(p, encoding="utf-8") as f:
                txt = f.read()
            with open(p, "w", encoding="utf-8") as f:
                f.write(txt.replace("第十一版 · ", "第十三版 · "))


def gallery_and_checksums():
    svgs = sorted(n for n in os.listdir(OUT) if n.endswith(".svg"))
    cards = "".join(f'<a href="{n}"><img loading="lazy" src="{n}" alt="{n[:-4]}">{n[:-4]}</a>' for n in svgs)
    with open(os.path.join(OUT, "gallery.html"), "w", encoding="utf-8") as f:
        f.write('<!doctype html><html lang="zh-Hant"><meta charset="utf-8"><meta name="viewport" content="width=device-width">'
                '<title>NGEip v13 設計圖庫</title><style>body{font:16px sans-serif;margin:24px;background:#f3f7fd;color:#172b46}'
                'main{display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:24px}'
                'img{width:100%;height:240px;object-fit:contain;background:white}a{color:#005cbb}</style>'
                f'<h1>NGEip v13 設計圖庫</h1><p>{len(svgs)} 張差異設計板；其餘見 <a href="../v12/gallery.html">v12</a>、'
                f'<a href="../v11/gallery.html">v11</a>、<a href="../v10/gallery.html">v10</a> 圖庫。</p><main>{cards}</main>')
    sums = {}
    for rel in ["assets/logo.png"] + svgs:
        with open(os.path.join(OUT, rel), "rb") as f:
            sums[rel] = hashlib.sha256(f.read()).hexdigest()
    with open(os.path.join(OUT, "checksums.json"), "w", encoding="utf-8") as f:
        json.dump(sums, f, indent=2, ensure_ascii=False)
        f.write("\n")


if __name__ == "__main__":
    os.makedirs(os.path.join(OUT, "assets"), exist_ok=True)
    shutil.copyfile(os.path.join(OUT, "..", "v12", "assets", "logo.png"), os.path.join(OUT, "assets", "logo.png"))
    board_select()
    board_applied()
    board_empty()
    relabel()
    gallery_and_checksums()
    print("ok")

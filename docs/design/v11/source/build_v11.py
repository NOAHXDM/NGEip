#!/usr/bin/env python3
"""NGEip 第十一版設計板產生器。

以 v10 的 Azure & Blue 視覺語彙（色票、48px 命中區、狀態 chip、⋯ 選單）重繪受影響畫面。
輸出 SVG 至上一層目錄；所有姓名、日期與金額皆為示意資料。

用法：python3 docs/design/v11/source/build_v11.py
"""
from __future__ import annotations

import os
from xml.sax.saxutils import escape

OUT = os.path.normpath(os.path.join(os.path.dirname(__file__), ".."))

PRIMARY = "#005CBB"
TONAL = "#D8E8FF"
BG = "#F3F7FD"
BOARD = "#E7EEF8"
TEXT = "#172B46"
SECOND = "#52647B"
OUTLINE = "#748399"
DIVIDER = "#DFE7F2"
ERROR = "#BA1A1A"
HOVER = "#EEF4FC"

CHIP = {
    "pending": ("#FFF0CF", "#725300", "clock", "待審核"),
    "approved": ("#D8F2E1", "#17613C", "check", "已核准"),
    "rejected": ("#FFEDEA", "#BA1A1A", "x", "已拒絕"),
    "active": (TONAL, PRIMARY, "dot", "進行中"),
    "closed": ("#EAEFF6", SECOND, "lock", "已關閉"),
    "warn": ("#FFF0CF", "#725300", "warn", ""),
}

ICONS = {
    "dots": '<circle cx="-6" r="1.6" fill="{c}" stroke="none"/><circle r="1.6" fill="{c}" stroke="none"/><circle cx="6" r="1.6" fill="{c}" stroke="none"/>',
    "plus": '<path d="M-6 0h12M0-6v12"/>',
    "down": '<path d="M-5-2.5L0 2.5L5-2.5"/>',
    "right": '<path d="M-2.5-5L2.5 0L-2.5 5"/>',
    "close": '<path d="M-6-6L6 6M6-6L-6 6"/>',
    "check": '<path d="M-6 0L-2 4L6-5"/>',
    "clock": '<circle r="7"/><path d="M0-4v4l3 2"/>',
    "x": '<path d="M-4-4L4 4M4-4L-4 4"/>',
    "dot": '<circle r="3" fill="{c}" stroke="none"/>',
    "lock": '<rect x="-6" y="-1" width="12" height="9" rx="2"/><path d="M-3.5-1v-3a3.5 3.5 0 0 1 7 0v3"/>',
    "warn": '<path d="M0-7L7.5 6H-7.5Z"/><path d="M0-2.5v4M0 3.6v.2"/>',
    "history": '<path d="M-7.5 0a7.5 7.5 0 1 0 2.2-5.3"/><path d="M-6.5-8.5v4h4"/><path d="M0-4v4l3 2"/>',
    "edit": '<path d="M-7 7l1.2-4.4L3.5-6.7l3.2 3.2-9.3 9.3Z"/><path d="M1.2-4.4l3.2 3.2"/>',
    "approve": '<circle r="8"/><path d="M-3.5 0L-1 2.6L3.8-2.6"/>',
    "reject": '<circle r="8"/><path d="M-3-3L3 3M3-3L-3 3"/>',
    "card": '<rect x="-8.5" y="-6" width="17" height="12" rx="2"/><path d="M-8.5-2h17M-5 2.5h4"/>',
    "eye": '<path d="M-9 0Q0-9 9 0Q0 9-9 0Z"/><circle r="2.8"/>',
    "filter": '<path d="M-8-6h16l-6 7v5.5l-4 2V1Z"/>',
    "calendar": '<rect x="-8" y="-6.5" width="16" height="14.5" rx="3"/><path d="M-8-1.5h16M-4-9v4M4-9v4"/>',
    "users": '<circle cx="-2" cy="-3" r="3.6"/><path d="M-9 8v-1.5a7 7 0 0 1 14 0V8"/><path d="M4-6.6a3.6 3.6 0 0 1 0 7.2M7 2q3 1.6 3 6"/>',
    "send": '<path d="M-8-7L9 0L-8 7L-5.5 0Z"/><path d="M-5.5 0H2"/>',
    "refresh": '<path d="M7.5-1A7.5 7.5 0 1 0 5.3 5.3"/><path d="M8.5-7.5V-1H2"/>',
    "file": '<path d="M-5.5-8.5h7l4.5 4.5v12.5h-11.5Z"/><path d="M1.5-8.5V-4H6"/>',
    "clip": '<path d="M5-3l-6.8 6.8a2.6 2.6 0 0 1-3.7-3.7l7.6-7.6a4.2 4.2 0 0 1 6 6L1 6.6"/>',
    "list": '<path d="M-4-5h11M-4 0h11M-4 5h11"/><circle cx="-7.5" cy="-5" r=".8"/><circle cx="-7.5" r=".8"/><circle cx="-7.5" cy="5" r=".8"/>',
    "rank": '<path d="M-7 7V1M0 7V-7M7 7V-2"/>',
    "sort": '<path d="M-4-7v14M-7 4l3 3 3-3M4 7V-7M1-4l3-3 3 3"/>',
}


def tw(s: str, size: float) -> float:
    w = 0.0
    for ch in s:
        if ord(ch) > 0x2E80:
            w += size
        elif ch in " ·.,:/":
            w += size * 0.32
        elif ch.isupper() or ch.isdigit():
            w += size * 0.6
        else:
            w += size * 0.52
    return w


class Svg:
    def __init__(self) -> None:
        self.p: list[str] = []

    def add(self, s: str) -> None:
        self.p.append(s)

    def rect(self, x, y, w, h, fill, rx=0, stroke=None, sw=1, opacity=None, filt=None):
        st = f' stroke="{stroke}" stroke-width="{sw}"' if stroke else ' stroke="none"'
        op = f' fill-opacity="{opacity}"' if opacity is not None else ""
        fl = f' filter="url(#{filt})"' if filt else ""
        self.add(f'<rect x="{x:.1f}" y="{y:.1f}" width="{w:.1f}" height="{h:.1f}" rx="{rx}" fill="{fill}"{op}{st}{fl}/>')

    def text(self, x, y, s, size=16, fill=TEXT, weight=400, anchor=None):
        a = f' text-anchor="{anchor}"' if anchor else ""
        self.add(f'<text x="{x:.1f}" y="{y:.1f}" font-size="{size}" fill="{fill}" font-weight="{weight}"{a}>{escape(s)}</text>')

    def line(self, x1, y1, x2, y2, stroke=DIVIDER, sw=1, dash=None):
        d = f' stroke-dasharray="{dash}"' if dash else ""
        self.add(f'<path d="M{x1:.1f} {y1:.1f} L{x2:.1f} {y2:.1f}" fill="none" stroke="{stroke}" stroke-width="{sw}"{d}/>')

    def icon(self, name, cx, cy, color, scale=1.0, sw=2):
        body = ICONS[name].replace("{c}", color)
        self.add(
            f'<g transform="translate({cx:.1f} {cy:.1f}) scale({scale})" fill="none" stroke="{color}" '
            f'stroke-width="{sw}" stroke-linecap="round" stroke-linejoin="round">{body}</g>'
        )

    def callout(self, cx, cy, n):
        self.add(f'<circle cx="{cx}" cy="{cy}" r="15" fill="#E8590C"/>')
        self.text(cx, cy + 6, str(n), 16, "white", 700, "middle")

    # ---- 元件 ---------------------------------------------------------------
    def chip(self, x, y, kind, label=None, size=14):
        bg, fg, ic, default = CHIP[kind]
        label = label or default
        w = 40 + tw(label, size)
        self.rect(x, y, w, 32, bg, 16)
        self.icon(ic, x + 18, y + 16, fg, 0.85)
        self.text(x + 32, y + 21, label, size, fg, 500)
        return w

    def chip_w(self, kind, label=None, size=14):
        return 40 + tw(label or CHIP[kind][3], size)

    def button(self, x, y, w, label, kind="filled", h=48, icon=None, size=14, trail=None):
        fills = {
            "filled": (PRIMARY, "white", None),
            "tonal": (TONAL, PRIMARY, None),
            "outlined": ("white", PRIMARY, OUTLINE),
            "text": ("none", PRIMARY, None),
            "danger": (ERROR, "white", None),
            "dangertext": ("none", ERROR, None),
        }
        bg, fg, st = fills[kind]
        if bg != "none":
            self.rect(x, y, w, h, bg, h / 2, st)
        lw = tw(label, size) + (26 if icon else 0) + (22 if trail else 0)
        sx = x + (w - lw) / 2
        if icon:
            self.icon(icon, sx + 9, y + h / 2, fg, 0.85)
            sx += 26
        self.text(sx, y + h / 2 + size * 0.36, label, size, fg, 500)
        if trail:
            self.icon(trail, sx + tw(label, size) + 13, y + h / 2, fg, 0.85)

    def select_pill(self, x, y, w, label, h=40, size=14, active=False):
        self.rect(x, y, w, h, PRIMARY if active else TONAL, h / 2)
        fg = "white" if active else PRIMARY
        self.text(x + 18, y + h / 2 + size * 0.36, label, size, fg, 500)
        self.icon("down", x + w - 24, y + h / 2, fg, 0.9)

    def field(self, x, y, w, label, value, h=56, focused=False, trail=None):
        self.rect(x, y, w, h, "white", 12, PRIMARY if focused else OUTLINE, 2 if focused else 1)
        self.rect(x + 12, y - 8, tw(label, 12) + 8, 14, "white")
        self.text(x + 16, y + 3, label, 12, PRIMARY if focused else SECOND, 500)
        self.text(x + 16, y + h / 2 + 6, value, 16, TEXT)
        if trail:
            self.icon(trail, x + w - 24, y + h / 2, SECOND, 0.9)

    def segmented(self, x, y, items, sel, h=40, size=14, seg_w=None):
        widths = [seg_w or (tw(s, size) + 40 + (20 if i == sel else 0)) for i, s in enumerate(items)]
        total = sum(widths)
        self.rect(x, y, total, h, "white", h / 2, OUTLINE)
        cx = x
        for i, (s, w) in enumerate(zip(items, widths)):
            if i == sel:
                rx = h / 2
                self.add(
                    f'<path d="{self._seg_path(cx, y, w, h, i == 0, i == len(items) - 1)}" fill="{TONAL}" stroke="{OUTLINE}"/>'
                )
                self.icon("check", cx + 18, y + h / 2, PRIMARY, 0.7)
                self.text(cx + 30, y + h / 2 + size * 0.36, s, size, PRIMARY, 600)
            else:
                self.text(cx + w / 2, y + h / 2 + size * 0.36, s, size, TEXT, 500, "middle")
            if i:
                self.line(cx, y, cx, y + h, OUTLINE)
            cx += w
        return total

    @staticmethod
    def _seg_path(x, y, w, h, first, last):
        r = h / 2
        if first and last:
            return f"M{x+r} {y}h{w-2*r}a{r} {r} 0 0 1 0 {h}h{-(w-2*r)}a{r} {r} 0 0 1 0 {-h}Z"
        if first:
            return f"M{x+r} {y}H{x+w}V{y+h}H{x+r}a{r} {r} 0 0 1 0 {-h}Z"
        if last:
            return f"M{x} {y}H{x+w-r}a{r} {r} 0 0 1 0 {h}H{x}Z"
        return f"M{x} {y}h{w}v{h}h{-w}Z"

    def progress(self, x, y, w, ratio, h=6, color=PRIMARY):
        self.rect(x, y, w, h, "#E1E9F4", h / 2)
        self.rect(x, y, max(h, w * ratio), h, color, h / 2)

    def dots_btn(self, cx, cy, active=False):
        if active:
            self.add(f'<circle cx="{cx}" cy="{cy}" r="24" fill="{TONAL}"/>')
        self.icon("dots", cx, cy, PRIMARY if active else SECOND)

    def menu(self, x, y, w, header, items, focus=0):
        """items: (icon, label, kind) / ("-",) 分隔線。kind: normal / danger / disabled."""
        h = 8
        if header:
            h += 12 + 22 * len(header) + 10
        for it in items:
            h += 9 if it[0] == "-" else 48
        h += 8
        self.rect(x, y, w, h, "white", 16, filt="menu")
        cy = y + 8
        if header:
            cy += 12
            for i, line in enumerate(header):
                self.text(x + 16, cy + 16, line, 14 if i else 15, SECOND if i else TEXT, 400 if i else 600)
                cy += 22
            cy += 10
            self.line(x, cy - 1, x + w, cy - 1)
        idx = 0
        for it in items:
            if it[0] == "-":
                self.line(x + 12, cy + 4, x + w - 12, cy + 4)
                cy += 9
                continue
            ic, label, kind = it
            if idx == focus:
                self.rect(x + 4, cy, w - 8, 48, HOVER, 8)
            color = {"normal": TEXT, "danger": ERROR, "disabled": "#A3AFBF"}[kind]
            icolor = {"normal": SECOND, "danger": ERROR, "disabled": "#A3AFBF"}[kind]
            self.icon(ic, x + 28, cy + 24, icolor, 0.9)
            self.text(x + 52, cy + 29, label, 15, color, 500)
            if len(it) > 3:
                self.text(x + w - 16, cy + 29, it[3], 13, "#A3AFBF", 400, "end")
            cy += 48
            idx += 1
        return h

    # ---- 外框 ---------------------------------------------------------------
    def desktop_nav(self, active):
        self.rect(0, 0, 1440, 80, "white")
        self.add('<image x="48" y="20" width="40" height="40" href="assets/logo.png"/>')
        x = 124
        for label, w, dd in (("出勤與申請", 154, False), ("同仁", 100, False), ("系統", 116, True), ("補助", 116, True)):
            on = label == active
            self.rect(x, 16, w, 48, TONAL if on else "white", 24)
            tx = x + w / 2 - (8 if dd else 0)
            self.text(tx, 45, label, 14, PRIMARY if on else TEXT, 500, "middle")
            if dd:
                self.icon("down", x + w - 24, 40, PRIMARY if on else TEXT, 1)
            x += w + 8
        self.add(f'<circle cx="1292" cy="40" r="20" fill="{TONAL}"/>')
        self.text(1292, 47, "陳", 17, PRIMARY, 600, "middle")
        self.text(1324, 46, "陳怡君", 16, TEXT, 600)

    def page_head(self, title, sub, mobile=False):
        if mobile:
            self.text(24, 124, title, 30, TEXT, 700)
            self.text(24, 156, sub, 15, SECOND)
        else:
            self.text(48, 144, title, 36, TEXT, 700)
            self.text(48, 180, sub, 18, SECOND)

    def mobile_head(self):
        self.rect(0, 0, 390, 72, "white")
        self.add('<image x="24" y="16" width="40" height="40" href="assets/logo.png"/>')
        self.add(f'<circle cx="346" cy="36" r="20" fill="{TONAL}"/>')
        self.text(346, 43, "陳", 17, PRIMARY, 600, "middle")

    def bottom_nav(self, H, active="更多"):
        y = H - 84
        self.rect(0, y, 390, 84, "white")
        self.line(0, y, 390, y)
        for i, (label, kind) in enumerate((("出勤", "cal"), ("同仁", "ppl"), ("更多", "more"))):
            cx = 65 + i * 130
            on = label == active
            c = PRIMARY if on else SECOND
            if on:
                self.rect(cx - 38, y + 7, 76, 38, TONAL, 19)
            if kind == "cal":
                self.icon("calendar", cx, y + 26, c, 1.05)
            elif kind == "ppl":
                self.icon("users", cx, y + 26, c, 1.05)
            else:
                self.icon("dots", cx, y + 26, c, 1.05)
            self.text(cx, y + 67, label, 14, c, 600, "middle")

    def fab(self, x, y, label, w=None):
        w = w or tw(label, 14) + 64
        self.rect(x, y, w, 52, PRIMARY, 26, filt="menu")
        self.icon("plus", x + 24, y + 26, "white")
        self.text(x + 42, y + 31, label, 14, "white", 500)

    def scrim(self, w, h):
        self.rect(0, 0, w, h, TEXT, opacity=0.32)

    def dialog(self, x, y, w, h, title, sub=None, close=True):
        self.rect(x, y, w, h, "white", 28, filt="menu")
        self.text(x + 24, y + 48, title, 22, TEXT, 600)
        if sub:
            self.text(x + 24, y + 76, sub, 15, SECOND)
        if close:
            self.icon("close", x + w - 36, y + 40, SECOND)


class Board:
    def __init__(self, slug, title, route, trigger, dh=900, mh=900):
        self.slug, self.title, self.route, self.trigger = slug, title, route, trigger
        self.dh, self.mh = dh, mh
        self.d = Svg()
        self.m = Svg()
        self.notes: list[str] = []
        self.dcall: list[tuple] = []
        self.mcall: list[tuple] = []

    def render(self):
        top = 152
        frames_h = max(self.dh * 0.68, self.mh)
        notes_y = top + frames_h + 56
        H = int(notes_y + 40 + 28 * len(self.notes) + 48)
        o = [
            f'<svg xmlns="http://www.w3.org/2000/svg" width="1536" height="{H}" viewBox="0 0 1536 {H}">',
            '<style>text{font-family:"PingFang TC","Noto Sans TC",sans-serif}</style>',
            '<defs><filter id="menu" x="-20%" y="-20%" width="140%" height="160%">'
            '<feDropShadow dx="0" dy="6" stdDeviation="10" flood-color="#172B46" flood-opacity=".18"/></filter>'
            f'<clipPath id="dclip"><rect width="1440" height="{self.dh}"/></clipPath>'
            f'<clipPath id="mclip"><rect width="390" height="{self.mh}"/></clipPath></defs>',
            f'<rect width="1536" height="{H}" fill="{BOARD}"/>',
        ]
        b = Svg()
        b.text(48, 48, f"第十一版 · {self.title}", 28, TEXT, 700)
        b.text(48, 80, f"{self.route} · {self.trigger}", 15, SECOND)
        b.text(48, 124, "桌面 1440px · 完整捲動內容", 14, SECOND)
        b.text(1098, 124, "手機 390px · 完整捲動內容", 14, SECOND)
        o += b.p
        o.append(f'<g transform="translate(48 {top}) scale(.68)"><g clip-path="url(#dclip)">')
        o.append(f'<rect width="1440" height="{self.dh}" fill="{BG}"/>')
        o += self.d.p
        o.append("</g>")
        cs = Svg()
        for (cx, cy, n) in self.dcall:
            cs.callout(cx, cy, n)
        o += cs.p
        o.append("</g>")
        o.append(f'<g transform="translate(1098 {top})"><g clip-path="url(#mclip)">')
        o.append(f'<rect width="390" height="{self.mh}" fill="{BG}"/>')
        o += self.m.p
        o.append("</g>")
        cs = Svg()
        for (cx, cy, n) in self.mcall:
            cs.callout(cx, cy, n)
        o += cs.p
        o.append("</g>")
        n = Svg()
        n.text(48, notes_y, f"互動：{self.trigger}", 16, TEXT, 700)
        for i, t in enumerate(self.notes):
            n.text(48, notes_y + 36 + i * 28, t, 15, SECOND)
        o += n.p
        o.append("</svg>")
        with open(os.path.join(OUT, f"{self.slug}.svg"), "w", encoding="utf-8") as f:
            f.write("".join(o))


# ---------------------------------------------------------------------------
# 補助申請資料（示意）
SUBSIDY = [
    ("pending", "陳怡君", "訓練課程", "2026/11/12", "3,000", "—", None),
    ("approved", "林子安", "個人筆電", "2026/10/01", "60,000", "48,000", "分期 2 / 36"),
    ("approved", "王柏宇", "健康檢查", "2026/09/18", "4,200", "4,200", None),
    ("rejected", "李佳蓉", "旅遊補助", "2026/09/02", "18,000", "—", None),
    ("approved", "張育誠", "AI 工具", "2026/08/20", "2,400", "2,400", "2026 Q3"),
]
TABS = [("所有申請", None), ("我的申請", None), ("待審核", "1"), ("筆電分期未領完", None)]


def subsidy_desktop(s: Svg, menu_row=None, hover=None):
    s.desktop_nav("補助")
    s.page_head("補助申請", "申請補助、追蹤審核與筆電分期")
    s.button(1216, 116, 176, "新增申請", "filled", 52, "plus")
    s.rect(48, 220, 1344, 560, "white", 20)
    x = 72
    for i, (t, badge) in enumerate(TABS):
        w = tw(t, 17) + (40 if badge else 0) + 48
        on = i == 0
        s.text(x + 24, 260, t, 17, PRIMARY if on else SECOND, 600)
        if badge:
            bx = x + 24 + tw(t, 17) + 10
            s.rect(bx, 245, 24, 20, ERROR, 10)
            s.text(bx + 12, 260, badge, 12, "white", 600, "middle")
        if on:
            s.rect(x + 12, 280, w - 24, 4, PRIMARY, 2)
        x += w
    s.line(48, 284, 1392, 284)
    s.select_pill(72, 304, 232, "類型 · 所有類型")
    s.select_pill(316, 304, 260, "申請日期 · 不限")
    s.text(1368, 330, "共 5 筆", 14, SECOND, 400, "end")
    s.rect(64, 364, 1312, 48, BG, 12)
    cols = [(80, "狀態", None), (220, "申請人", None), (360, "類型", None), (560, "申請日期", None),
            (860, "發票 NT$", "end"), (1050, "核准 NT$", "end")]
    for cx, t, a in cols:
        s.text(cx, 394, t, 14, SECOND, 600, a)
    y = 412
    for i, (st, name, typ, date, inv, appr, sub) in enumerate(SUBSIDY):
        if hover == i or menu_row == i:
            s.rect(64, y + 2, 1312, 60, HOVER, 12)
        s.chip(80, y + 16, st)
        s.text(220, y + 38, name, 16, TEXT, 600)
        if sub:
            s.text(360, y + 30, typ, 16)
            s.text(360, y + 52, sub, 13, SECOND)
        else:
            s.text(360, y + 38, typ, 16)
        s.text(560, y + 38, date, 16)
        s.text(860, y + 38, inv, 16, TEXT, 400, "end")
        s.text(1050, y + 38, appr, 16, SECOND if appr == "—" else TEXT, 400, "end")
        s.dots_btn(1336, y + 32, menu_row == i)
        if i < len(SUBSIDY) - 1:
            s.line(76, y + 64, 1364, y + 64)
        y += 64
    return y


def subsidy_mobile(s: Svg, H, menu_row=None, sheet=False):
    s.mobile_head()
    s.page_head("補助申請", "申請補助、追蹤審核與筆電分期", True)
    x = 16
    for i, (t, badge) in enumerate(TABS):
        w = tw(t, 15) + (32 if badge else 0) + 32
        on = i == 0
        s.text(x + 16, 206, t, 15, PRIMARY if on else SECOND, 600)
        if badge:
            bx = x + 16 + tw(t, 15) + 8
            s.rect(bx, 192, 22, 18, ERROR, 9)
            s.text(bx + 11, 205, badge, 11, "white", 600, "middle")
        if on:
            s.rect(x + 8, 224, w - 16, 4, PRIMARY, 2)
        x += w
    s.add('<defs><linearGradient id="fade" x1="0" x2="1"><stop offset="0" stop-color="#F3F7FD" stop-opacity="0"/>'
          '<stop offset="1" stop-color="#F3F7FD"/></linearGradient></defs>')
    s.rect(326, 180, 64, 46, "url(#fade)")
    s.line(0, 228, 390, 228)
    s.button(24, 244, 100, "篩選", "tonal", 40, "filter")
    s.text(138, 270, "所有類型 · 不限日期", 14, SECOND)
    s.text(366, 270, "5 筆", 14, SECOND, 400, "end")
    y = 300
    for i, (st, name, typ, date, inv, appr, sub) in enumerate(SUBSIDY[:4]):
        s.rect(24, y, 342, 112, "white", 16, DIVIDER)
        s.text(40, y + 32, f"{name} · {typ}", 17, TEXT, 600)
        cw = s.chip_w(st)
        s.chip(366 - 16 - cw, y + 12, st)
        s.text(40, y + 62, f"{date} · 發票 NT$ {inv}", 15, SECOND)
        tail = f"核准 NT$ {appr}" + (f" · {sub}" if sub else "")
        s.text(40, y + 90, tail, 15, SECOND)
        s.dots_btn(338, y + 80, menu_row == i)
        y += 124
    if not sheet:
        s.fab(214, H - 84 - 66, "新增申請")
    s.bottom_nav(H)


def board_subsidy_list():
    b = Board("subsidy-list", "補助申請", "/Subsidy/List", "進入頁面（所有申請）", 860, 940)
    subsidy_desktop(b.d, hover=2)
    subsidy_mobile(b.m, 940)
    b.dcall += [(1392, 116, 1), (1336, 404, 2), (600, 304, 3), (60, 444, 4)]
    b.mcall += [(372, 300, 2), (380, 188, 5)]
    b.notes = [
        "① 主要操作「新增申請」改 filled 並靠右，與首頁一致；篩選不再與它同級並排。",
        "② 每列操作收進 48px「⋯」按鈕，開啟錨定於該列的下拉選單；取代 v10 的「查看操作」按鈕＋整頁 Modal。",
        "③ 類型與日期改為列內即時下拉，選值即依原 onTypeFilterChange／onDateRangeChange 生效；摘要不再用整條 tonal 色塊。",
        "④ 狀態改用與首頁相同的圖示＋文字 chip；金額欄位靠右對齊。待審核列的核准額以「—」顯示，原欄位資料不變。",
        "⑤ 手機分頁以右緣漸層提示可捲動，移除「可左右捲動分頁」說明文字；卡片濃縮為三行並在右下放置「⋯」。",
        "權限：待審核 Tab 僅管理員；筆電分期未領完 Tab 停用篩選（篩選控制項顯示停用狀態）。示意資料；靜態設計，非可操作產品。",
    ]
    b.render()


def subsidy_menu_items(admin_pending_own=True):
    return [("history", "查看歷史", "normal"), ("edit", "編輯", "normal"), ("-",),
            ("approve", "核准…", "normal"), ("reject", "拒絕…", "danger")]


def board_subsidy_menu():
    b = Board("subsidy-row-menu", "申請列操作選單", "/Subsidy/List", "點擊當筆「⋯」", 860, 940)
    subsidy_desktop(b.d, menu_row=0)
    b.d.menu(1080, 462, 280, ["陳怡君 · 訓練課程", "2026/11/12 · 發票 NT$ 3,000"], subsidy_menu_items())
    subsidy_mobile(b.m, 940, menu_row=0)
    b.m.menu(86, 404, 280, ["陳怡君 · 訓練課程", "2026/11/12 · 發票 NT$ 3,000"], subsidy_menu_items())
    b.dcall += [(1060, 470, 1), (1060, 650, 2)]
    b.mcall += [(86, 404, 1)]
    b.notes = [
        "① 選單錨定在觸發的「⋯」下方、右緣對齊；表頭重述申請人／類型／金額，確認操作對象，不需另開 Modal。",
        "② 順序固定：檢視（查看歷史、分期記錄）→ 修改（編輯）→ 分隔線 → 決策（核准、拒絕）。拒絕使用錯誤色；名稱帶「…」表示會開確認 Dialog。",
        "選單依權限只列可用項：本人待審 → 查看歷史、編輯；管理員審他人 → 查看歷史、核准、拒絕；已核准筆電 → 分期記錄、查看歷史；其他已結案 → 查看歷史。",
        "鍵盤：Enter／Space 開啟並聚焦第一項，↑↓ 移動，Escape 關閉並返回「⋯」。點擊外部即關閉，無 scrim、不鎖背景捲動。",
        "核准／拒絕仍沿用原確認流程與 SubsidyStatusChange；編輯沿用原申請表單 Dialog。示意資料；靜態設計，非可操作產品。",
    ]
    b.render()


def board_subsidy_filter():
    b = Board("subsidy-filter", "篩選補助", "/Subsidy/List", "點擊類型下拉（桌面）／篩選（手機）", 860, 940)
    s = b.d
    subsidy_desktop(s)
    s.select_pill(72, 304, 232, "類型 · 所有類型", active=True)
    opts = ["所有類型", "個人筆電", "健康檢查", "訓練課程", "AI 工具", "旅遊補助"]
    s.rect(72, 352, 260, 8 + 48 * len(opts) + 8, "white", 16, filt="menu")
    for i, o in enumerate(opts):
        y = 360 + 48 * i
        if i == 0:
            s.rect(76, y, 252, 48, HOVER, 8)
            s.icon("check", 100, y + 24, PRIMARY, 0.9)
        s.text(124, y + 29, o, 15, PRIMARY if i == 0 else TEXT, 600 if i == 0 else 500)
    m = b.m
    subsidy_mobile(m, 940, sheet=True)
    m.scrim(390, 940)
    top = 520
    m.rect(0, top, 390, 940 - top + 30, "white", 28)
    m.rect(179, top + 12, 32, 4, "#C3CEDC", 2)
    m.text(24, top + 60, "篩選補助", 22, TEXT, 600)
    m.text(24, top + 88, "選值後清單立即更新", 14, SECOND)
    m.field(24, top + 112, 342, "補助類型", "所有類型", trail="down")
    m.field(24, top + 188, 163, "開始日期", "2026/11/01", trail="calendar")
    m.field(203, top + 188, 163, "結束日期", "2026/11/30", trail="calendar")
    m.button(24, top + 280, 140, "清除篩選", "text")
    m.button(246, top + 280, 120, "完成", "filled")
    b.dcall += [(72, 304, 1)]
    b.mcall += [(366, top + 40, 2), (246, top + 280, 3)]
    b.notes = [
        "① 桌面直接在列內展開類型清單（mat-select），選中項以勾號＋粗體標示；日期下拉同樣原地展開日期範圍，不再開 760px Modal。",
        "② 手機改底部面板（Bottom Sheet），與首頁出勤篩選的手機形式一致；拖曳把手、scrim 與 Escape 均可關閉。",
        "③ 本頁維持原即時套用行為，故主要按鈕命名「完成」而非「套用」；「清除篩選」為次要 text 按鈕，不再與關閉同為實心。",
        "筆電分期未領完 Tab：篩選觸發器顯示停用與「此分頁不支援篩選」說明。示意資料；靜態設計，非可操作產品。",
    ]
    b.render()


def decision_dialog(s: Svg, x, y, w, kind, mobile=False):
    approve = kind == "approve"
    h = 520 if approve else 420
    s.dialog(x, y, w, h, "核准補助申請" if approve else "拒絕補助申請", close=False)
    gy = y + 84
    pairs = [("申請人", "陳怡君"), ("類型", "訓練課程"), ("申請日期", "2026/11/12"), ("發票金額", "NT$ 3,000")]
    colw = (w - 48) / 2
    for i, (k, v) in enumerate(pairs):
        cx = x + 24 + (i % 2) * colw
        cy = gy + (i // 2) * 58
        s.text(cx, cy + 14, k, 13, SECOND)
        s.text(cx, cy + 38, v, 16, TEXT, 500)
    ay = gy + 128
    s.text(x + 24, ay, "附件（1）", 13, SECOND)
    s.rect(x + 24, ay + 12, w - 48, 56, BG, 12)
    s.icon("file", x + 52, ay + 40, PRIMARY)
    s.text(x + 76, ay + 46, "課程收據.pdf", 15, TEXT, 500)
    s.button(x + w - 24 - 88, ay + 16, 80, "預覽", "text", 48)
    fy = ay + 96
    if approve:
        s.field(x + 24, fy, w - 48, "核准金額 NT$", "3,000", focused=True)
        s.text(x + 24, fy + 80, "金額須 ≥ 0；沿用原核准欄位。", 13, SECOND)
        by = y + h - 72
        s.button(x + w - 24 - 112, by, 112, "核准", "filled")
        s.button(x + w - 24 - 112 - 8 - 96, by, 96, "取消", "text")
    else:
        s.text(x + 24, fy + 8, "確認拒絕此申請？申請狀態將改為「已拒絕」。", 15, TEXT)
        by = y + h - 72
        s.button(x + w - 24 - 112, by, 112, "拒絕", "danger")
        s.button(x + w - 24 - 112 - 8 - 96, by, 96, "取消", "text")
    return h


def board_decision(kind):
    approve = kind == "approve"
    slug = "subsidy-approve" if approve else "subsidy-reject"
    b = Board(slug, "核准補助申請" if approve else "拒絕補助申請", "/Subsidy/List",
              "選單 → 核准…" if approve else "選單 → 拒絕…", 860, 940)
    subsidy_desktop(b.d, menu_row=0)
    b.d.scrim(1440, 860)
    decision_dialog(b.d, 440, 160, 560, kind)
    subsidy_mobile(b.m, 940, menu_row=0)
    b.m.scrim(390, 940)
    decision_dialog(b.m, 24, 180, 342, kind, True)
    b.dcall += [(440, 160, 1), (440, 400, 2), (1000, 620, 3)] if approve else [(440, 160, 1), (1000, 520, 3)]
    b.notes = [
        "① 確認 Dialog 才是需要中斷與焦點保護的情境，保留 Modal；寬度由 760 收斂為 560，內容以兩欄摘要呈現。",
        "② 附件改為內嵌檔案列＋「預覽」text 按鈕；v10 的實心「查看附件」與「核准」同時搶主要層級，已移除。" if approve
        else "① 拒絕不新增原因欄位（沿用原規則）；附件仍可預覽後再決定。",
        "③ 頁尾只有「取消」(text) 與一個主要動作；確認型 Dialog 不放右上 ✕，避免三個關閉路徑。" + ("拒絕按鈕使用錯誤色。" if not approve else ""),
        "送出中停用按鈕並顯示進度，成功以 Snackbar 回饋並關閉；失敗保留 Dialog 與輸入。焦點關閉後回到原列「⋯」。示意資料；靜態設計。",
    ]
    b.render()


def board_history():
    b = Board("subsidy-history", "稽核記錄", "/Subsidy/List", "選單 → 查看歷史", 860, 940)
    subsidy_desktop(b.d, menu_row=0)
    b.d.scrim(1440, 860)

    def draw(s, x, y, w):
        s.dialog(x, y, w, 500, "稽核記錄", "陳怡君 · 訓練課程")
        ey = y + 112
        entries = [
            ("建立", "2026/11/12 09:00", "陳怡君", None, None),
            ("更新", "2026/11/12 10:00", "陳怡君", "內容說明調整", None),
            ("狀態變更", "2026/11/13 14:00", "王柏宇", None, ("pending", "approved")),
        ]
        for i, (act, t, who, content, chg) in enumerate(entries):
            s.add(f'<circle cx="{x+36}" cy="{ey+10}" r="6" fill="{PRIMARY if i == 2 else "white"}" stroke="{PRIMARY}" stroke-width="2"/>')
            if i < len(entries) - 1:
                s.line(x + 36, ey + 20, x + 36, ey + 112, "#C3CEDC", 2)
            s.text(x + 56, ey + 16, act, 16, TEXT, 600)
            s.text(x + w - 24, ey + 16, t, 14, SECOND, 400, "end")
            yy = ey + 44
            if chg:
                w1 = s.chip(x + 56, yy - 20, chg[0])
                s.icon("right", x + 56 + w1 + 14, yy - 4, SECOND)
                s.chip(x + 56 + w1 + 28, yy - 20, chg[1])
                yy += 30
            if content:
                s.rect(x + 56, yy - 18, w - 80, 36, BG, 8)
                s.text(x + 68, yy + 5, content, 14, TEXT)
                yy += 30
            s.text(x + 56, yy + 4, f"操作人：{who}", 14, SECOND)
            ey += 112

    draw(b.d, 440, 160, 560)
    subsidy_mobile(b.m, 940, menu_row=0)
    b.m.scrim(390, 940)
    draw(b.m, 16, 160, 358)
    b.dcall += [(440, 160, 1), (476, 470, 2)]
    b.notes = [
        "① 閱讀型 Dialog：右上 ✕ 為唯一關閉，移除頁尾實心「關閉」，讓主要層級留給真正動作。",
        "② 操作名稱（建立／更新／狀態變更）改為純文字時間軸節點；v10 用 tonal 膠囊顯示，看似可點卻無功能。",
        "依原 auditTrail 補上「操作人」，狀態變更顯示前後 chip；不製造不存在的記錄或欄位。示意資料；靜態設計。",
    ]
    b.render()


def board_installments():
    b = Board("subsidy-installments", "筆電分期記錄", "/Subsidy/List", "選單 → 分期記錄", 860, 940)
    subsidy_desktop(b.d, menu_row=1)
    b.d.scrim(1440, 860)

    def draw(s, x, y, w, mobile=False):
        h = 500 if not mobile else 620
        s.dialog(x, y, w, h, "筆電分期記錄", "林子安 · 個人筆電")
        sy = y + 104
        stats = [("發票金額", "NT$ 60,000"), ("補助總額", "NT$ 48,000"), ("已記錄", "NT$ 2,000")]
        cw = (w - 48) / 3
        for i, (k, v) in enumerate(stats):
            s.text(x + 24 + i * cw, sy + 14, k, 13, SECOND)
            s.text(x + 24 + i * cw, sy + 40, v, 15 if mobile else 17, TEXT, 600)
        s.progress(x + 24, sy + 60, w - 48, 2000 / 48000, 8)
        s.text(x + 24, sy + 90, "已記錄 2 / 36 期", 13, SECOND)
        s.text(x + w - 24, sy + 90, "剩餘 NT$ 46,000", 13, SECOND, 400, "end")
        if mobile:
            s.text(x + 24, sy + 122, "補助＝發票 × 0.8，上限 NT$ 54,000。", 13, SECOND)
            s.text(x + 24, sy + 142, "每期：1–12 期 1,000／13–24 期 1,500／", 13, SECOND)
            s.text(x + 24, sy + 162, "25–36 期 2,000。", 13, SECOND)
            ly = sy + 192
            for i, (n, d, a, who) in enumerate((("第 1 期", "2026/10/01", "1,000", "陳怡君"), ("第 2 期", "2026/11/01", "1,000", "陳怡君"))):
                s.line(x + 24, ly, x + w - 24, ly)
                s.text(x + 24, ly + 28, n, 15, TEXT, 600)
                s.text(x + w - 24, ly + 28, f"NT$ {a}", 15, TEXT, 600, "end")
                s.text(x + 24, ly + 52, f"{d} · 記錄人 {who}", 13, SECOND)
                ly += 68
            s.line(x + 24, ly, x + w - 24, ly)
            s.button(x + 24, y + h - 128, w - 48, "記錄第 3 期 · NT$ 1,000", "filled", icon="plus")
            s.button(x + 24, y + h - 72, w - 48, "自訂金額記錄", "outlined", icon="edit")
        else:
            s.text(x + 24, sy + 120, "補助總額＝發票 × 0.8，上限 NT$ 54,000。", 13, SECOND)
            s.text(x + 24, sy + 140, "每期：第 1–12 期 1,000、第 13–24 期 1,500、第 25–36 期 2,000。", 13, SECOND)
            ty = sy + 164
            s.rect(x + 24, ty, w - 48, 44, BG, 10)
            for cx, t, a in ((x + 40, "期數", None), (x + 170, "收款日期", None), (x + 420, "金額 NT$", "end"), (x + 460, "記錄人", None)):
                s.text(cx, ty + 28, t, 13, SECOND, 600, a)
            ry = ty + 44
            for n, d, a, who in (("第 1 期", "2026/10/01", "1,000", "陳怡君"), ("第 2 期", "2026/11/01", "1,000", "陳怡君")):
                s.text(x + 40, ry + 32, n, 15)
                s.text(x + 170, ry + 32, d, 15)
                s.text(x + 420, ry + 32, a, 15, TEXT, 400, "end")
                s.text(x + 460, ry + 32, who, 15)
                s.line(x + 24, ry + 48, x + w - 24, ry + 48)
                ry += 48
            by = y + h - 72
            s.button(x + w - 24 - 232, by, 232, "記錄第 3 期 · NT$ 1,000", "filled", icon="plus")
            s.button(x + w - 24 - 232 - 8 - 168, by, 168, "自訂金額記錄", "outlined", icon="edit")

    draw(b.d, 400, 120, 640)
    subsidy_mobile(b.m, 940, menu_row=1)
    b.m.scrim(390, 940)
    draw(b.m, 16, 96, 358, True)
    b.dcall += [(410, 224, 1), (1040, 560, 2)]
    b.notes = [
        "① 摘要改三欄數值＋進度條，直接回答「領了多少、還剩多少」；分期規則降為一行說明，不再使用大面積 tonal 提示框。",
        "② 「記錄（自動）」改名為「記錄第 N 期 · NT$ 金額」，讓使用者送出前即知道寫入內容；自訂為 outlined 次要。移除與 ✕ 重複的「關閉」。",
        "完成全部期數時主要按鈕停用並顯示「所有分期已完成」狀態（沿用 subsidy-installment-done）；自訂上限 36 筆不變。",
        "手機表格轉列表，兩個動作改為全寬堆疊並固定於 Dialog 底部，內容區獨立捲動。示意資料；靜態設計。",
    ]
    b.render()


# ---------------------------------------------------------------------------
MEALS = [("2026/11/13", "星期五", "2", "250"), ("2026/11/12", "星期四", "2", "240"),
         ("2026/11/11", "星期三", "3", "365"), ("2026/11/10", "星期二", "2", "230")]


def board_meals():
    b = Board("meals", "每日餐費記錄", "/Subsidy/Meals", "進入頁面 → 點擊當日「⋯」（管理員）", 860, 940)
    s = b.d
    s.desktop_nav("補助")
    s.page_head("每日餐費記錄", "每日餐點與金額，依日期查閱")
    s.button(1056, 116, 136, "我的統計", "text", 52, trail="right")
    s.button(1216, 116, 176, "新增餐費", "filled", 52, "plus")
    s.rect(48, 220, 1344, 440, "white", 20)
    s.segmented(72, 244, ["本週", "本月", "自訂"], 1)
    s.text(330, 270, "2026/11/01 – 2026/11/30", 15, SECOND)
    s.text(1368, 270, "4 天 · NT$ 1,085", 14, SECOND, 400, "end")
    s.rect(64, 304, 1312, 48, BG, 12)
    for cx, t, a in ((80, "日期", None), (300, "星期", None), (620, "餐數", "end"), (900, "當日 NT$", "end")):
        s.text(cx, 334, t, 14, SECOND, 600, a)
    y = 352
    for i, (d, wd, n, amt) in enumerate(MEALS):
        if i == 0:
            s.rect(64, y + 2, 1312, 60, HOVER, 12)
        s.text(80, y + 38, d, 16, TEXT, 600)
        s.text(300, y + 38, wd, 16)
        s.text(620, y + 38, n, 16, TEXT, 400, "end")
        s.text(900, y + 38, amt, 16, TEXT, 400, "end")
        s.dots_btn(1336, y + 32, i == 0)
        if i < 3:
            s.line(76, y + 64, 1364, y + 64)
        y += 64
    s.menu(1080, 402, 280, ["2026/11/13 · 星期五", "2 餐 · NT$ 250"],
           [("eye", "查看詳情", "normal"), ("edit", "編輯", "normal")])
    m = b.m
    m.mobile_head()
    m.page_head("每日餐費記錄", "每日餐點與金額，依日期查閱", True)
    m.segmented(24, 180, ["本週", "本月", "自訂"], 1, seg_w=114)
    m.text(24, 250, "2026/11/01 – 11/30", 14, SECOND)
    m.button(250, 226, 116, "我的統計", "text", 40, trail="right")
    y = 276
    for i, (d, wd, n, amt) in enumerate(MEALS):
        m.rect(24, y, 342, 76, "white", 16, DIVIDER)
        m.text(40, y + 32, f"{d} {wd}", 16, TEXT, 600)
        m.text(40, y + 58, f"{n} 餐 · NT$ {amt}", 14, SECOND)
        m.dots_btn(338, y + 38, i == 0)
        y += 88
    m.menu(86, 340, 280, ["2026/11/13 · 星期五", "2 餐 · NT$ 250"],
           [("eye", "查看詳情", "normal"), ("edit", "編輯", "normal")])
    m.fab(214, 940 - 84 - 66, "新增餐費")
    m.bottom_nav(940)
    b.dcall += [(72, 244, 1), (1056, 116, 2), (1080, 402, 3)]
    b.notes = [
        "① 本週／本月／自訂改為單選 Segmented Button，日期範圍以文字緊接顯示；v10 把期間、導覽、篩選、新增五顆同級按鈕排成一列。",
        "② 「我的統計」是頁面跳轉，改為帶箭頭的 text 按鈕；「新增餐費」僅管理員顯示，為唯一 filled 主動作。",
        "③ 整列點擊＝查看詳情；「⋯」只在管理員可編輯時出現，選單含查看詳情、編輯。一般同仁不顯示「⋯」，避免只有一項的選單。",
        "匯入／無限制匯入仍位於編輯表單內（沿用 v10 meals-import-*）。示意資料；靜態設計，非可操作產品。",
    ]
    b.render()


CYCLES = [("2026 下半年度考核", "active", "07/01 – 12/15", 18, 24), ("2026 上半年度", "closed", "01/01 – 06/15", 24, 24)]


def board_cycles():
    b = Board("cycles", "考核週期管理", "/evaluation/admin/cycles", "進入頁面 → 點擊週期「⋯」", 860, 940)
    s = b.d
    s.desktop_nav("系統")
    s.page_head("考核週期管理", "管理考核期間、指派與發布")
    s.button(1196, 116, 196, "新增考核週期", "filled", 52, "plus")
    s.rect(48, 220, 1344, 220, "white", 20)
    s.rect(64, 236, 1312, 48, BG, 12)
    for cx, t in ((80, "週期"), (420, "狀態"), (620, "期間"), (860, "完成率")):
        s.text(cx, 266, t, 14, SECOND, 600)
    y = 284
    for i, (name, st, per, done, tot) in enumerate(CYCLES):
        if i == 0:
            s.rect(64, y + 2, 1312, 68, HOVER, 12)
        s.text(80, y + 42, name, 16, TEXT, 600)
        s.chip(420, y + 20, st)
        s.text(620, y + 42, per, 16)
        s.text(860, y + 32, f"{done} / {tot}", 15, TEXT, 500)
        s.progress(860, y + 44, 200, done / tot)
        s.text(1080, y + 42, f"{round(done / tot * 100)}%", 14, SECOND)
        s.dots_btn(1336, y + 36, i == 0)
        if i == 0:
            s.line(76, y + 72, 1364, y + 72)
        y += 72
    s.menu(1080, 346, 280, ["2026 下半年度考核", "進行中 · 截止 12/15"],
           [("users", "指派管理", "normal"), ("calendar", "修改截止日期", "normal"), ("-",), ("send", "結束並發布…", "danger")])
    m = b.m
    m.mobile_head()
    m.page_head("考核週期管理", "管理考核期間、指派與發布", True)
    y = 184
    for i, (name, st, per, done, tot) in enumerate(CYCLES):
        m.rect(24, y, 342, 120, "white", 16, DIVIDER)
        m.text(40, y + 32, name, 17, TEXT, 600)
        m.chip(40, y + 46, st)
        m.text(40 + m.chip_w(st) + 12, y + 68, per, 14, SECOND)
        m.progress(40, y + 94, 220, done / tot)
        m.text(272, y + 100, f"{done} / {tot}", 14, SECOND)
        m.dots_btn(338, y + 32, i == 0)
        y += 132
    m.menu(86, 240, 280, ["2026 下半年度考核", "進行中 · 截止 12/15"],
           [("users", "指派管理", "normal"), ("calendar", "修改截止日期", "normal"), ("-",), ("send", "結束並發布…", "danger")])
    m.fab(190, 940 - 84 - 66, "新增考核週期")
    m.bottom_nav(940)
    b.dcall += [(1062, 352, 1), (836, 316, 2)]
    b.notes = [
        "① 週期操作改錨定選單；「結束並發布…」置於分隔線後並用錯誤色，點擊後沿用原發布確認（需寫明無法還原）。v10 把「關閉」做成實心主按鈕與發布並列。",
        "② 狀態改 chip、完成率加進度條與百分比；移除「請從各週期的操作選單…」說明條——「⋯」本身可辨識後不需教學文字。",
        "已關閉週期：選單僅保留「指派管理」（唯讀），修改截止日期與發布以停用項＋「已關閉」原因顯示。每個操作綁定同一 cycle.id。",
        "示意資料；靜態設計，非可操作產品。",
    ]
    b.render()


OVERVIEW = [("林子安", "6", "43.50", None), ("陳怡君", "3", "42.00", "評核人數不足"), ("王柏宇", "5", "40.80", None)]


def overview_base(b: Board, menu=False):
    s = b.d
    s.desktop_nav("系統")
    s.page_head("評核總覽", "先看完成情況，再檢視個別結果")
    s.button(1224, 116, 168, "週期操作", "outlined", 52, trail="down")
    if menu:
        s.rect(1224, 116, 168, 52, TONAL, 26, PRIMARY)
        s.button(1224, 116, 168, "週期操作", "text", 52, trail="down")
    s.rect(48, 220, 1344, 520, "white", 20)
    s.select_pill(72, 244, 300, "週期 · 2026 下半年度考核")
    s.text(404, 262, "完成率 75%", 15, TEXT, 600)
    s.text(500, 262, "18 / 24 份", 14, SECOND)
    s.progress(404, 274, 220, 0.75)
    s.segmented(940, 244, ["原始分數", "Z-score 校正"], 1)
    s.button(1240, 240, 136, "排名視圖", "text", 48, "rank")
    s.rect(64, 316, 1312, 48, BG, 12)
    for cx, t, a in ((80, "受評者", None), (520, "評核人數", "end"), (720, "總分", "end"), (800, "標記", None)):
        s.text(cx, 346, t, 14, SECOND, 600, a)
    y = 364
    for i, (n, c, sc, flag) in enumerate(OVERVIEW):
        s.text(80, y + 38, n, 16, TEXT, 600)
        s.text(520, y + 38, c, 16, TEXT, 400, "end")
        s.text(720, y + 38, sc, 16, TEXT, 400, "end")
        if flag:
            s.chip(800, y + 16, "warn", flag)
        else:
            s.text(800, y + 38, "—", 16, SECOND)
        s.icon("down", 1336, y + 32, SECOND)
        if i < 2:
            s.line(76, y + 64, 1364, y + 64)
        y += 64
    m = b.m
    m.mobile_head()
    m.page_head("評核總覽", "先看完成情況，再檢視個別結果", True)
    m.select_pill(24, 180, 226, "2026 下半年度考核")
    m.button(258, 176, 108, "操作", "outlined", 48, trail="down")
    m.rect(24, 240, 342, 72, "white", 16, DIVIDER)
    m.text(40, 268, "完成率 75%", 15, TEXT, 600)
    m.text(350, 268, "18 / 24 份", 14, SECOND, 400, "end")
    m.progress(40, 288, 310, 0.75)
    m.segmented(24, 328, ["原始分數", "Z-score 校正"], 1, seg_w=171)
    y = 388
    for n, c, sc, flag in OVERVIEW:
        m.rect(24, y, 342, 84, "white", 16, DIVIDER)
        m.text(40, y + 32, n, 17, TEXT, 600)
        m.text(40, y + 60, f"評核 {c} 人 · 總分 {sc}", 14, SECOND)
        if flag:
            m.chip(366 - 56 - m.chip_w("warn", flag, 13), y + 12, "warn", flag, 13)
        m.icon("down", 342, y + 42, SECOND)
        y += 96
    m.bottom_nav(940)


def board_overview():
    b = Board("overview", "評核總覽", "/evaluation/admin/overview", "進入頁面", 800, 940)
    overview_base(b)
    b.dcall += [(1224, 116, 1), (384, 236, 2), (940, 244, 3), (1336, 396, 4)]
    b.notes = [
        "① 「週期操作」為頁面層級動作，改 outlined 下拉按鈕放在標題列右側；v10 用實心按鈕夾在週期選擇旁。",
        "② 完成率由看似按鈕的 tonal 色塊改為文字＋進度條。",
        "③ 原始／Z-score 校正是二選一的檢視模式，改 Segmented Button；v10 的 filled「Z-score 校正分數」看起來像會執行運算。",
        "④ 整列點擊展開明細（尾端箭頭指示），取代每列的「展開明細」膠囊按鈕；異常標記用警示 chip，並不等於認定違規。",
        "示意資料；靜態設計，非可操作產品。",
    ]
    b.render()


def board_overview_ops():
    b = Board("overview-operations", "週期操作", "/evaluation/admin/overview", "點擊「週期操作」", 800, 940)
    overview_base(b, menu=True)
    items = [("refresh", "重新結算加總平均分數…", "normal"), ("refresh", "重新結算職業原型…", "normal"), ("-",), ("send", "結束並發布…", "danger")]
    b.d.menu(1072, 176, 320, ["2026 下半年度考核"], items)
    b.m.menu(46, 232, 320, ["2026 下半年度考核"], items)
    b.dcall += [(1072, 176, 1)]
    b.notes = [
        "① 三個週期層級操作收進錨定選單；v10 以 Modal 呈現並把「關閉」做成實心主按鈕。",
        "重新結算與發布皆帶「…」，點擊後沿用原確認 Dialog（overview-confirm-*）；發布確認需清楚寫「無法還原」。",
        "示意資料；靜態設計，非可操作產品。",
    ]
    b.render()


USERS = [("陳怡君", "產品設計 · M", "2023/05/01", "1990/04/12", "—", "32"),
         ("林子安", "前端工程師 · M", "2022/08/01", "1992/09/03", "—", "40"),
         ("王柏宇", "後端工程師 · S", "2021/03/15", "1988/12/21", "—", "56"),
         ("李佳蓉", "專案經理 · M", "2020/07/01", "1991/02/08", "2026/06/30", "0")]


def board_users():
    b = Board("users", "同仁", "/Users", "進入頁面", 760, 940)
    s = b.d
    s.desktop_nav("同仁")
    s.page_head("同仁", "同仁基本資料與聯絡方式")
    s.rect(48, 220, 1344, 400, "white", 20)
    s.select_pill(72, 244, 200, "排序 · 姓名 升冪")
    s.text(1368, 270, "共 4 人", 14, SECOND, 400, "end")
    s.rect(64, 304, 1312, 48, BG, 12)
    for cx, t, a in ((80, "姓名", None), (320, "職稱／職級", None), (560, "到職日期", None), (760, "生日", None), (960, "離職日期", None), (1260, "剩餘特休", "end")):
        s.text(cx, 334, t, 14, SECOND, 600, a)
    y = 352
    for i, (n, role, start, bd, exitd, leave) in enumerate(USERS):
        exited = exitd != "—"
        c = SECOND if exited else TEXT
        if i == 1:
            s.rect(64, y + 2, 1312, 60, HOVER, 12)
        s.add(f'<circle cx="100" cy="{y+32}" r="18" fill="{TONAL}"/>')
        s.text(100, y + 38, n[0], 15, PRIMARY, 600, "middle")
        s.text(130, y + 38, n, 16, c, 600)
        s.text(320, y + 38, role, 16, c)
        s.text(560, y + 38, start, 16, c)
        s.text(760, y + 38, bd, 16, c)
        s.text(960, y + 38, exitd, 16, c)
        s.text(1260, y + 38, f"{leave} 小時", 16, c, 400, "end")
        s.icon("right", 1340, y + 32, SECOND)
        if i < 3:
            s.line(76, y + 64, 1364, y + 64)
        y += 64
    m = b.m
    m.mobile_head()
    m.page_head("同仁", "同仁基本資料與聯絡方式", True)
    m.select_pill(24, 180, 200, "排序 · 姓名 升冪")
    m.rect(24, 236, 342, 4 * 76, "white", 16, DIVIDER)
    y = 236
    for i, (n, role, start, bd, exitd, leave) in enumerate(USERS):
        exited = exitd != "—"
        m.add(f'<circle cx="60" cy="{y+38}" r="20" fill="{TONAL}"/>')
        m.text(60, y + 45, n[0], 16, PRIMARY, 600, "middle")
        m.text(92, y + 32, n + ("（已離職）" if exited else ""), 16, SECOND if exited else TEXT, 600)
        m.text(92, y + 56, f"{role} · 特休 {leave} 小時", 14, SECOND)
        m.icon("right", 342, y + 38, SECOND)
        if i < 3:
            m.line(92, y + 76, 366, y + 76)
        y += 76
    m.bottom_nav(940, "同仁")
    b.dcall += [(1384, 352, 1)]
    b.mcall += [(366, 236, 2)]
    b.notes = [
        "① 整列可點擊開啟同仁詳情（尾端箭頭指示）；移除每列的「查看資料」膠囊按鈕，表格回到資料本身。",
        "② 手機改為單一卡片內的分隔列表（與首頁側欄同仁清單一致），每人一行摘要，不再每人一張卡片＋全寬按鈕。",
        "依 2026-11-17 覆核保留生日與離職日期欄；離職者以次要色＋「已離職」文字標示，不只靠刪除線。管理員編輯入口在詳情內。示意資料。",
    ]
    b.render()


# ---------------------------------------------------------------------------
def spec_board():
    W, H = 1536, 1300
    s = Svg()
    s.rect(0, 0, W, H, BOARD)
    s.text(48, 48, "第十一版 · 列操作與浮層規範", 28, TEXT, 700)
    s.text(48, 80, "共用元件 · 適用補助申請、餐費、考核週期、評核總覽、首頁申請紀錄", 15, SECOND)
    # anatomy
    s.rect(48, 120, 640, 560, "white", 24)
    s.text(80, 168, "選單結構", 20, TEXT, 700)
    s.dots_btn(600, 216, True)
    s.text(520, 222, "觸發", 14, SECOND, 400, "end")
    mh = s.menu(360, 252, 280, ["陳怡君 · 訓練課程", "2026/11/12 · 發票 NT$ 3,000"], subsidy_menu_items())
    labels = [(290, "表頭：重述操作對象"), (346, "檢視類"), (394, "修改類"), (452, "決策類／危險在最後")]
    for yy, t in labels:
        s.line(220, yy, 352, yy, OUTLINE, 1, "4 4")
        s.text(212, yy + 5, t, 14, SECOND, 400, "end")
    s.text(80, 620, "寬 240–320px · 項目高 48px · 圓角 16 · 陰影 dy6 blur10", 14, SECOND)
    s.text(80, 646, "圖示 20px＋文字左對齊；會開確認的項目加「…」", 14, SECOND)
    # decision table
    s.rect(720, 120, 768, 560, "white", 24)
    s.text(752, 168, "選擇浮層：先問「需要中斷嗎？」", 20, TEXT, 700)
    rows = [
        ("情境", "形式", "範例"),
        ("2 個以上的列操作", "錨定下拉選單（⋯）", "補助、餐費、週期"),
        ("列的主要檢視", "整列點擊＋尾端箭頭", "同仁、餐費詳情、總覽明細"),
        ("頁面層級多項操作", "outlined 按鈕＋下拉", "評核總覽週期操作"),
        ("即時篩選", "列內下拉／手機底部面板", "補助類型、日期"),
        ("不可逆或需輸入的確認", "確認 Dialog（無 ✕）", "核准、拒絕、發布"),
        ("閱讀長內容", "閱讀 Dialog（只有 ✕）", "稽核記錄、考評預覽"),
        ("多欄位表單", "表單 Dialog／頁面", "新增申請、編輯"),
    ]
    y = 204
    for i, r in enumerate(rows):
        if i == 0:
            s.rect(744, y, 720, 44, BG, 10)
        for cx, t in zip((760, 1000, 1240), r):
            s.text(cx, y + 28, t, 14 if i else 13, TEXT if i else SECOND, 600 if i == 0 else 400)
        if i:
            s.line(760, y + 52, 1448, y + 52)
        y += 52 if i else 48
    s.text(752, 640, "v10 有 4 個頁面以 760px Modal 承載 2–4 顆按鈕，違反 Impeccable craft-floor「不需中斷就不用 Modal」。", 14, ERROR)
    # permission matrix
    s.rect(48, 712, 1440, 540, "white", 24)
    s.text(80, 760, "補助申請 · 選單項目與權限（沿用原判斷，不新增權限）", 20, TEXT, 700)
    head = ["申請狀態／檢視者", "查看歷史", "編輯", "分期記錄", "核准…", "拒絕…"]
    data = [
        ["本人 · 待審核", "●", "●", "", "", ""],
        ["管理員 · 他人待審核（待審核 Tab）", "●", "", "", "●", "●"],
        ["管理員 · 本人待審核", "●", "●", "", "●", "●"],
        ["已核准 · 個人筆電", "●", "", "●", "", ""],
        ["已核准（其他類型）／已拒絕", "●", "", "", "", ""],
        ["筆電分期未領完 Tab", "●", "", "●", "", ""],
    ]
    xs = [80, 620, 780, 920, 1080, 1240]
    s.rect(64, 788, 1408, 44, BG, 10)
    for cx, t in zip(xs, head):
        s.text(cx, 816, t, 14, SECOND, 600)
    y = 832
    for r in data:
        for j, (cx, t) in enumerate(zip(xs, r)):
            if j == 0:
                s.text(cx, y + 34, t, 15, TEXT, 500)
            elif t:
                s.icon("check", cx + 24, y + 28, ERROR if j == 5 else PRIMARY)
        s.line(80, y + 56, 1456, y + 56)
        y += 56
    s.text(80, 1210, "補助列沒有詳情頁：只有一項時仍保留「⋯」維持欄位對齊，整列不設點擊以免誤觸審核。有整列檢視的頁面（餐費、同仁）只剩檢視時不顯示「⋯」。", 14, SECOND)
    with open(os.path.join(OUT, "v11-menu-spec.svg"), "w", encoding="utf-8") as f:
        f.write(f'<svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="{H}" viewBox="0 0 {W} {H}">'
                '<style>text{font-family:"PingFang TC","Noto Sans TC",sans-serif}</style>'
                '<defs><filter id="menu" x="-20%" y="-20%" width="140%" height="160%"><feDropShadow dx="0" dy="6" '
                'stdDeviation="10" flood-color="#172B46" flood-opacity=".18"/></filter></defs>' + "".join(s.p) + "</svg>")


def changes_board():
    W, H = 1536, 1160
    s = Svg()
    s.rect(0, 0, W, H, BOARD)
    s.text(48, 52, "NGEip / 第十一版 · v10 審視與修正總覽", 30, TEXT, 700)
    s.text(48, 86, "Impeccable Operate 模式 · craft-floor 人工檢查 · ui-ux-pro-max 互動與觸控規則", 16, SECOND)
    items = [
        ("P1", "列操作以大型 Modal 承載", "補助、餐費、考核週期、評核總覽：點「查看操作」開 760px Modal 只放 2–4 顆按鈕，留白過多、遮住來源列、多一步關閉。",
         "改錨定「⋯」下拉選單，表頭重述對象；與首頁申請紀錄的既有 ⋯ 選單統一。"),
        ("P1", "主要層級失焦", "Modal 頁尾把「關閉」做成實心主按鈕；核准 Dialog 同時有實心「查看附件」與「核准」；Z-score 切換做成實心按鈕。",
         "每個畫面只留一個 filled；關閉交給 ✕ 或 text「取消」；附件內嵌；模式切換用 Segmented。"),
        ("P2", "看似可點的非互動元素", "稽核記錄的操作名稱、完成率、篩選摘要都畫成 tonal 膠囊或色塊，與按鈕無法區分。",
         "改純文字、時間軸、進度條；tonal 只用於可操作或已選取。"),
        ("P2", "跨頁不一致", "首頁用狀態 chip 與 ⋯，13 項路由用純文字狀態與「查看操作」；餐費把期間、導覽、篩選、新增排成五顆同級按鈕。",
         "全站共用 chip、⋯、Segmented 與 filled 主動作位置（桌面右上、手機 FAB）。"),
        ("P2", "每列一顆膠囊按鈕", "同仁「查看資料」、總覽「展開明細」在每列重複，表格一半寬度給按鈕。",
         "整列點擊＋尾端箭頭；鍵盤可聚焦整列，Enter 開啟。"),
        ("P3", "數字與說明文字", "金額靠左難以比對；手機加「可左右捲動分頁」、週期頁加「請從操作選單…」等說明，替不清楚的介面補教學。",
         "金額靠右、tabular 數字；以右緣漸層與可辨識的 ⋯ 取代說明文字。"),
        ("P3", "篩選互動用語與規範衝突", "補助篩選 Modal 為即時套用卻有實心「關閉」；DESIGN.md 又寫篩選採草稿＋確認。",
         "補助維持即時套用：桌面列內下拉、手機底部面板＋「完成」；草稿規則僅限首頁出勤篩選，於規格註明。"),
    ]
    y = 128
    for sev, title, prob, fix in items:
        s.rect(48, y, 1440, 128, "white", 20)
        col = ERROR if sev == "P1" else ("#725300" if sev == "P2" else SECOND)
        bg = "#FFEDEA" if sev == "P1" else ("#FFF0CF" if sev == "P2" else "#EAEFF6")
        s.rect(72, y + 24, 48, 28, bg, 14)
        s.text(96, y + 43, sev, 14, col, 700, "middle")
        s.text(136, y + 45, title, 19, TEXT, 700)
        s.text(136, y + 78, "v10：" + prob, 14, SECOND)
        s.text(136, y + 106, "v11：" + fix, 14, PRIMARY, 500)
        y += 140
    s.text(48, y + 24, "不變：路由、服務、權限、驗證、資料結構與業務規則；未列出的 v10 畫面直接沿用。設計資料為示意。", 15, SECOND)
    with open(os.path.join(OUT, "v11-changes.svg"), "w", encoding="utf-8") as f:
        f.write(f'<svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="{H}" viewBox="0 0 {W} {H}">'
                '<style>text{font-family:"PingFang TC","Noto Sans TC",sans-serif}</style>' + "".join(s.p) + "</svg>")


if __name__ == "__main__":
    board_subsidy_list()
    board_subsidy_menu()
    board_subsidy_filter()
    board_decision("approve")
    board_decision("reject")
    board_history()
    board_installments()
    board_meals()
    board_cycles()
    board_overview()
    board_overview_ops()
    board_users()
    spec_board()
    changes_board()
    print("ok")

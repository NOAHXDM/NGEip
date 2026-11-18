#!/usr/bin/env python3
"""NGEip 第十二版設計板產生器。

重用 v11 產生器的元件庫（色票、按鈕、chip、選單、外框），只重繪本版受影響畫面：
個人資料（基本／特休／補助額度／通知）、我的報告內的使用者歷程、個人餐費統計與月明細。
所有姓名、日期與金額皆為示意資料。

用法：python3 docs/design/v12/source/build_v12.py
"""
from __future__ import annotations

import importlib.util
import os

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
OUTLINE, DIVIDER, ERROR, HOVER, BOARD = v11.OUTLINE, v11.DIVIDER, v11.ERROR, v11.HOVER, v11.BOARD
APPROVED = "#17613C"
DISABLED_BG, DISABLED_FG = "#E3E8EF", "#97A3B3"

v11.ICONS.update({
    "camera": '<rect x="-8.5" y="-5.5" width="17" height="13" rx="3"/><circle cy="1" r="3.2"/><path d="M-3-5.5l1.5-2.5h3l1.5 2.5"/>',
    "bell": '<path d="M-6 4V-1a6 6 0 0 1 12 0v5l1.5 2h-15Z"/><path d="M-2 8.5a2 2 0 0 0 4 0"/>',
    "phone": '<rect x="-5" y="-9" width="10" height="18" rx="2.5"/><path d="M-1.5 6h3"/>',
    "download": '<path d="M0-7v10M-4 -1l4 4 4-4M-7 7h14"/>',
    "school": '<path d="M-9-2L0-6.5 9-2 0 2.5Z"/><path d="M-5 0v4q5 3 10 0V0"/>',
    "flag": '<path d="M-5 8V-8M-5-7h10l-2 3.5 2 3.5H-5"/>',
    "back": '<path d="M2.5-5L-2.5 0l5 5"/>',
    "shield": '<path d="M0-8l7 3v4q0 6-7 9-7-3-7-9v-4Z"/>',
})

# ---------------------------------------------------------------------------
TABS = ["基本資料", "進階資料", "特休", "補助額度", "通知"]


def disabled_button(s: Svg, x, y, w, label, h=48):
    s.rect(x, y, w, h, DISABLED_BG, h / 2)
    s.text(x + w / 2, y + h / 2 + 5, label, 14, DISABLED_FG, 500, "middle")


def identity(s: Svg, x, y, mobile=False):
    r = 28 if mobile else 36
    s.add(f'<circle cx="{x + r}" cy="{y + r}" r="{r}" fill="{TONAL}"/>')
    s.text(x + r, y + r + (8 if mobile else 10), "陳", 22 if mobile else 28, PRIMARY, 600, "middle")
    s.add(f'<circle cx="{x + 2 * r - 6}" cy="{y + 2 * r - 6}" r="12" fill="white" stroke="{DIVIDER}"/>')
    s.icon("camera", x + 2 * r - 6, y + 2 * r - 6, PRIMARY, 0.6)
    tx = x + 2 * r + 16
    s.text(tx, y + (24 if mobile else 30), "陳怡君", 18 if mobile else 22, TEXT, 700)
    s.text(tx, y + (48 if mobile else 58), "產品設計 · M · 到職 2023/05/01", 13 if mobile else 15, SECOND)
    return tx


def profile_frame_desktop(s: Svg, sel: int, card_h=620):
    s.desktop_nav("")
    s.page_head("個人資料", "管理個人資訊與通知偏好")
    s.rect(48, 220, 1344, card_h, "white", 20)
    identity(s, 80, 248)
    s.button(1216, 260, 152, "更換頭像", "text", 48, "camera")
    x = 72
    for i, t in enumerate(TABS):
        w = tw(t, 16) + 48
        s.text(x + 24, 360, t, 16, PRIMARY if i == sel else SECOND, 600)
        if i == sel:
            s.rect(x + 12, 380, w - 24, 4, PRIMARY, 2)
        if i == 1:
            s.icon("shield", x + w - 14, 354, SECOND, 0.55)
        x += w + (8 if i == 1 else 0)
    s.line(48, 384, 1392, 384)


def profile_frame_mobile(s: Svg, sel: int):
    s.mobile_head()
    s.page_head("個人資料", "管理個人資訊與通知偏好", True)
    identity(s, 24, 180, True)
    x = 16
    for i, t in enumerate(TABS):
        w = tw(t, 15) + 32
        s.text(x + 16, 280, t, 15, PRIMARY if i == sel else SECOND, 600)
        if i == sel:
            s.rect(x + 8, 298, w - 16, 4, PRIMARY, 2)
        x += w
    s.add('<defs><linearGradient id="tabfade" x1="0" x2="1"><stop offset="0" stop-color="#F3F7FD" stop-opacity="0"/>'
          '<stop offset="1" stop-color="#F3F7FD"/></linearGradient></defs>')
    s.rect(326, 256, 64, 44, "url(#tabfade)")
    s.line(0, 302, 390, 302)


def board_profile_basic():
    b = Board("profile", "個人資料 · 基本資料", "/MyProfile", "進入頁面 → 修改電話", 900, 1000)
    s = b.d
    profile_frame_desktop(s, 0)
    s.text(88, 432, "聯絡方式", 14, SECOND, 600)
    s.field(88, 452, 600, "姓名", "陳怡君")
    s.field(712, 452, 600, "電話", "0912 345 679", focused=True)
    s.text(728, 528, "已修改", 12, PRIMARY, 500)
    s.field(88, 548, 600, "生日", "1992/05/20", trail="calendar")
    s.field(712, 548, 600, "Telegram 使用者名稱", "chen_yijun")
    s.text(88, 652, "遠距工作", 14, SECOND, 600)
    s.field(88, 672, 600, "遠距工作資格", "WFH2", trail="down")
    s.field(712, 672, 600, "遠距工作推薦人", "林子安、王柏宇", trail="down")
    s.line(48, 768, 1392, 768)
    s.text(88, 812, "已修改 1 個欄位", 14, SECOND)
    s.button(1064, 784, 120, "取消變更", "text")
    s.button(1192, 784, 176, "儲存變更", "filled")
    m = b.m
    profile_frame_mobile(m, 0)
    y = 326
    for label, val, foc, trail in (("姓名", "陳怡君", False, None), ("電話", "0912 345 679", True, None),
                                   ("生日", "1992/05/20", False, "calendar"), ("Telegram 使用者名稱", "chen_yijun", False, None),
                                   ("遠距工作資格", "WFH2", False, "down"), ("遠距工作推薦人", "林子安、王柏宇", False, "down")):
        m.field(24, y, 342, label, val, focused=foc, trail=trail)
        y += 76
    m.rect(0, 1000 - 84 - 76, 390, 76, "white")
    m.line(0, 1000 - 84 - 76, 390, 1000 - 84 - 76)
    m.button(24, 1000 - 84 - 62, 120, "取消變更", "text")
    m.button(152, 1000 - 84 - 62, 214, "儲存變更", "filled")
    m.bottom_nav(1000)
    b.dcall += [(80, 248, 1), (72, 340, 2), (1192, 784, 3)]
    b.mcall += [(366, 1000 - 84 - 76, 3)]
    b.notes = [
        "① 頭像、姓名、職稱與到職日固定在頁首識別列；頭像可點擊上傳（右下相機徽章），「更換頭像」降為 text 按鈕。v10 同時有兩個實心按鈕（更換頭像、更新）。",
        "② 頁面標題固定為「個人資料」，切換分頁不再把 h1 換成分頁名稱；分頁改短名（特休、補助額度、通知），手機以漸層提示可捲動，不加說明文字。進階資料以盾牌圖示標示僅管理員。",
        "③ 「更新」改為「儲存變更」並放在底部動作列：未修改時停用、修改後顯示已修改欄位數；「取消變更」還原表單。手機動作列固定於底部導覽上方，不被鍵盤遮住最後一欄。",
        "欄位依「聯絡方式／遠距工作」分組；必填、pattern 與上傳限制沿用原驗證。示意資料；靜態設計，非可操作產品。",
    ]
    b.render()


def board_profile_leave():
    b = Board("profile-leave", "個人資料 · 特休", "/MyProfile", "切換「特休」（管理員檢視）", 1000, 1180)
    s = b.d
    profile_frame_desktop(s, 2, 740)
    s.text(88, 432, "剩餘特休", 14, SECOND)
    s.text(88, 476, "32", 40, TEXT, 700)
    s.text(140, 476, "小時", 18, SECOND)
    s.text(88, 504, "週年期間 2026/05/01 – 2027/04/30", 14, SECOND)
    s.rect(72, 532, 1296, 44, BG, 10)
    for cx, t, a in ((88, "日期", None), (300, "異動", "end"), (360, "原因", None), (760, "操作者", None)):
        s.text(cx, 560, t, 13, SECOND, 600, a)
    rows = (("2026/11/15", "−8", "特休申請 11/15", "陳怡君"), ("2026/05/01", "+80", "年度結算（滿 3 年）", "王柏宇"))
    y = 576
    for d, h, r, who in rows:
        s.text(88, y + 34, d, 15)
        s.text(300, y + 34, h, 15, APPROVED if h.startswith("+") else TEXT, 600, "end")
        s.text(360, y + 34, r, 15)
        s.text(760, y + 34, who, 15)
        s.line(72, y + 52, 1368, y + 52)
        y += 52
    s.rect(72, 712, 1296, 200, "#F8FAFD", 16, DIVIDER)
    s.icon("shield", 100, 744, SECOND, 0.8)
    s.text(116, 750, "管理員工具", 16, TEXT, 600)
    s.text(212, 750, "一般同仁不會看到此區塊", 13, SECOND)
    s.field(96, 776, 180, "時數（±0.5）", "-4")
    s.field(292, 776, 640, "原因", "補登 11/20 半日特休")
    s.button(948, 780, 152, "新增異動", "outlined")
    s.line(96, 852, 1344, 852)
    s.text(96, 886, "年度結算依年資計算時數，送出前會再確認。", 14, SECOND)
    s.button(1196, 860, 148, "年度結算…", "outlined")
    m = b.m
    profile_frame_mobile(m, 2)
    m.text(24, 344, "剩餘特休", 14, SECOND)
    m.text(24, 384, "32", 36, TEXT, 700)
    m.text(70, 384, "小時", 16, SECOND)
    m.text(24, 410, "週年期間 2026/05/01 – 2027/04/30", 13, SECOND)
    y = 432
    for d, h, r, who in rows:
        m.line(24, y, 366, y)
        m.text(24, y + 28, r, 15, TEXT, 500)
        m.text(366, y + 28, h + " 小時", 15, APPROVED if h.startswith("+") else TEXT, 600, "end")
        m.text(24, y + 52, f"{d} · {who}", 13, SECOND)
        y += 68
    m.line(24, y, 366, y)
    py = y + 24
    m.rect(16, py, 358, 330, "#F8FAFD", 16, DIVIDER)
    m.icon("shield", 40, py + 30, SECOND, 0.8)
    m.text(56, py + 36, "管理員工具", 15, TEXT, 600)
    m.field(32, py + 60, 326, "時數（±0.5）", "-4")
    m.field(32, py + 132, 326, "原因", "補登 11/20 半日特休")
    m.button(32, py + 204, 326, "新增異動", "outlined")
    m.button(32, py + 264, 326, "年度結算…", "outlined")
    m.bottom_nav(1180)
    b.dcall += [(60, 440, 1), (320, 520, 2), (60, 712, 3)]
    b.notes = [
        "① 剩餘時數改為清楚的數值摘要並附週年期間；v10 用 tonal 色塊（看似按鈕）顯示，實作更以停用按鈕呈現數字。",
        "② 異動欄帶正負號並靠右對齊，新增時數以綠色區分；手機改為一行原因＋時數、一行日期與操作者的列表，不再一筆一張卡。",
        "③ 結算與新增／扣除集中在「管理員工具」區，與唯讀內容分開；兩者皆為 outlined，結算帶「…」並沿用原確認 Dialog。v10 有三個實心按鈕（結算、提交）與表單混在紀錄之後。",
        "所有人可讀；結算與新增／扣除僅管理員；0.5 小時步進、原因必填沿用。示意資料；靜態設計。",
    ]
    b.render()


LIMITS = [
    ("訓練課程＋AI 工具", "共用額度，每週年 NT$ 24,000", 3000, 24000, "已用 NT$ 3,000", "可用 NT$ 21,000"),
    ("健康檢查", "每年累積 NT$ 6,000，上限 NT$ 12,000", 0, 12000, "已用 NT$ 0", "可用 NT$ 12,000"),
    ("個人筆電", "分期領取，最多 36 期", 12, 36, "已領 12 / 36 期", "NT$ 12,000"),
    ("旅遊補助", "符合資格，每週年 NT$ 15,000", 0, 15000, "已用 NT$ 0", "可用 NT$ 15,000"),
]


def board_profile_limits():
    b = Board("profile-limits", "個人資料 · 補助額度", "/MyProfile", "切換「補助額度」", 900, 1000)
    s = b.d
    profile_frame_desktop(s, 3, 600)
    s.text(88, 432, "週年期間 2026/05/01 – 2027/04/30 · 試用期已通過 · 年資 3.5 年", 15, SECOND)
    y = 460
    for title, rule, used, total, left, right in LIMITS:
        s.text(88, y + 30, title, 16, TEXT, 600)
        s.text(88, y + 54, rule, 13, SECOND)
        s.text(1368, y + 30, right, 15, TEXT, 600, "end")
        s.text(1368, y + 54, left, 13, SECOND, 400, "end")
        s.progress(560, y + 34, 560, used / total, 8)
        s.line(72, y + 80, 1368, y + 80)
        y += 88
    m = b.m
    profile_frame_mobile(m, 3)
    m.text(24, 340, "2026/05/01 – 2027/04/30", 14, SECOND)
    m.text(24, 362, "試用期已通過 · 年資 3.5 年", 14, SECOND)
    y = 380
    for title, rule, used, total, left, right in LIMITS:
        m.text(24, y + 30, title, 16, TEXT, 600)
        m.text(366, y + 30, right, 14, TEXT, 600, "end")
        m.progress(24, y + 46, 342, used / total, 8)
        m.text(24, y + 76, left, 13, SECOND)
        m.text(24, y + 96, rule, 12, SECOND)
        m.line(24, y + 112, 366, y + 112)
        y += 120
    m.bottom_nav(1000)
    b.dcall += [(80, 420, 1), (560, 494, 2)]
    b.notes = [
        "① 期間與資格合併成一行說明文字，不再使用 tonal 色塊。",
        "② 每個額度一列：名稱與規則在左、可用金額在右（主數字），中間以進度條呈現已用比例；v10 把「已用 3,000 · 可用 21,000」塞進同一格文字。",
        "共用池、健檢累積上限與筆電分期仍由原服務各自計算，進度條只是呈現；缺少到職日期時沿用 profile-no-start-date 的「無法計算」說明，不顯示為 0。示意資料。",
    ]
    b.render()


def board_profile_notifications():
    b = Board("profile-notifications", "個人資料 · 通知", "/MyProfile", "切換「通知」（尚未啟用）", 900, 1060)
    s = b.d
    profile_frame_desktop(s, 4, 600)
    s.rect(72, 408, 1296, 120, "white", 16, DIVIDER)
    s.add(f'<circle cx="124" cy="468" r="28" fill="{TONAL}"/>')
    s.icon("bell", 124, 468, PRIMARY, 1.1)
    s.text(168, 456, "此裝置的通知", 17, TEXT, 600)
    s.chip(300, 436, "closed", "尚未啟用")
    s.text(168, 488, "開啟後，即使沒有開啟本網站，也能收到重要通知與提醒。", 15, SECOND)
    s.button(1208, 444, 136, "啟用通知", "filled")
    s.text(88, 576, "加入主畫面，接收通知更穩定", 16, TEXT, 600)
    s.text(88, 602, "安裝到主畫面後，請從主畫面圖示開啟，再回到此頁啟用通知。", 14, SECOND)
    for i, (title, steps) in enumerate((("iPhone／iPad（iOS 16.4 以上）", ["以 Safari 開啟本網站", "點選工具列「分享」", "選擇「加入主畫面」", "從主畫面圖示開啟後啟用通知"]),
                                        ("Android", ["以 Chrome 開啟本網站", "點選右上角「更多」", "選擇「安裝應用程式」或「加入主畫面」", "從主畫面圖示開啟後啟用通知"]))):
        x = 72 + i * 656
        s.rect(x, 624, 640, 196, BG, 16)
        s.icon("phone", x + 32, 656, SECOND, 0.9)
        s.text(x + 52, 662, title, 15, TEXT, 600)
        for j, st in enumerate(steps):
            s.add(f'<circle cx="{x + 34}" cy="{694 + j * 32}" r="11" fill="white" stroke="{DIVIDER}"/>')
            s.text(x + 34, 699 + j * 32, str(j + 1), 12, SECOND, 600, "middle")
            s.text(x + 56, 699 + j * 32, st, 14)
    m = b.m
    profile_frame_mobile(m, 4)
    m.rect(16, 324, 358, 196, "white", 16, DIVIDER)
    m.add(f'<circle cx="56" cy="364" r="22" fill="{TONAL}"/>')
    m.icon("bell", 56, 364, PRIMARY)
    m.text(92, 360, "此裝置的通知", 16, TEXT, 600)
    m.chip(92, 370, "closed", "尚未啟用", 13)
    m.text(32, 434, "開啟後，即使沒有開啟本網站，", 14, SECOND)
    m.text(32, 456, "也能收到重要通知與提醒。", 14, SECOND)
    m.button(32, 464, 326, "啟用通知", "filled", 44)
    m.text(24, 560, "加入主畫面，接收通知更穩定", 15, TEXT, 600)
    y = 576
    for title, steps in (("iPhone／iPad", ["Safari 開啟 → 分享", "加入主畫面", "從主畫面開啟後啟用通知"]),
                         ("Android", ["Chrome 開啟 → 更多", "安裝應用程式／加入主畫面", "從主畫面開啟後啟用通知"])):
        m.rect(16, y, 358, 148, "white", 16, DIVIDER)
        m.text(32, y + 30, title, 14, TEXT, 600)
        for j, st in enumerate(steps):
            m.text(32, y + 62 + j * 28, f"{j + 1}. {st}", 14)
        y += 160
    m.bottom_nav(1060)
    b.dcall += [(72, 408, 1), (72, 624, 2)]
    b.notes = [
        "① 通知狀態以「標題＋狀態 chip＋說明＋單一動作」呈現，五種狀態只換 chip 與動作：",
        "　已啟用→綠色 chip＋「停用此裝置的通知」(text)；已允許但停用→「重新啟用」(filled)；已拒絕→錯誤 chip＋瀏覽器設定說明、無按鈕；不支援→中性 chip＋加入主畫面說明。",
        "② 加入主畫面改為兩欄編號步驟（手機上下堆疊），與狀態卡分開，避免 v10 把說明與操作放在同一層 tonal 色塊。",
        "僅自己的資料顯示此分頁；原裝置支援判斷、授權流程與 optIn 行為不變，系統授權視窗不重畫。示意資料；靜態設計。",
    ]
    b.render()


# ---------------------------------------------------------------------------
TIMELINE = [
    ("2026", "11/12", "school", "訓練課程補助", ("approved", None), "發票 NT$ 3,000 · 核准 NT$ 3,000", "專業進修課程", "課程收據.pdf"),
    ("2026", "06/30", "flag", "年中績效面談", None, None, "完成年中面談與目標調整", "面談紀錄.pdf"),
    ("2026", "03/02", "card", "個人筆電補助", ("approved", None), "發票 NT$ 60,000 · 核准 NT$ 48,000", None, None),
    ("2023", "05/01", "flag", "入職", None, None, "產品設計 · M", None),
]


def report_head(s: Svg):
    s.desktop_nav("")
    s.page_head("我的職場屬性報告", "理解本期表現與長期變化")
    for i, (t, d) in enumerate((("評語與回饋", "整體評語 6 則 · 具體回饋 4 則"), ("歷史趨勢與職等說明", "2 個週期"))):
        y = 220 + i * 72
        s.rect(48, y, 1344, 60, "white", 16, DIVIDER)
        s.text(72, y + 36, t, 16, TEXT, 600)
        s.text(360, y + 36, d, 14, SECOND)
        s.icon("down", 1360, y + 30, SECOND)


def board_timeline():
    b = Board("report-timeline", "使用者歷程", "/evaluation/my-report", "展開「使用者歷程」", 1180, 1180)
    s = b.d
    report_head(s)
    y0 = 364
    s.rect(48, y0, 1344, 790, "white", 16, DIVIDER)
    s.text(72, y0 + 36, "使用者歷程", 16, TEXT, 600)
    s.text(360, y0 + 36, "入職至今的事件與文件", 14, SECOND)
    s.add(f'<g transform="rotate(180 1360 {y0 + 30})">')
    s.icon("down", 1360, y0 + 30, SECOND)
    s.add('</g>')
    s.line(48, y0 + 60, 1392, y0 + 60)
    s.segmented(72, y0 + 80, ["全部", "補助", "事件"], 0)
    s.icon("eye", 1110, y0 + 100, SECOND, 0.8)
    s.text(1128, y0 + 105, "唯讀：可檢視與下載附件", 14, SECOND)
    y = y0 + 148
    year = None
    for yr, md, ic, title, chip, amounts, content, att in TIMELINE:
        if yr != year:
            s.text(72, y + 20, yr, 15, SECOND, 700)
            y += 36
            year = yr
        h = 56 + (24 if amounts else 0) + (24 if content else 0) + (48 if att else 0)
        s.text(72, y + 26, md, 15, SECOND, 500)
        s.line(168, y, 168, y + h, "#C9D5E6", 2)
        s.add(f'<circle cx="168" cy="{y + 20}" r="16" fill="white" stroke="{DIVIDER}"/>')
        s.icon(ic, 168, y + 20, SECOND, 0.75)
        s.text(200, y + 26, title, 16, TEXT, 600)
        if chip:
            s.chip(200 + tw(title, 16) + 12, y + 6, chip[0])
        cy = y + 52
        if amounts:
            s.text(200, cy, amounts, 14, SECOND)
            cy += 24
        if content:
            s.text(200, cy, content, 14, TEXT)
            cy += 24
        if att:
            s.rect(200, cy - 8, tw(att, 14) + 72, 36, BG, 18)
            s.icon("file", 220, cy + 10, PRIMARY, 0.75)
            s.text(238, cy + 15, att, 14, TEXT)
            s.icon("download", 238 + tw(att, 14) + 18, cy + 10, PRIMARY, 0.75)
        y += h + 8
    s.button(620, y + 4, 200, "載入更早歷程", "outlined")
    m = b.m
    m.mobile_head()
    m.page_head("我的職場屬性報告", "理解本期表現與長期變化", True)
    for i, t in enumerate(("評語與回饋", "歷史趨勢與職等說明")):
        yy = 180 + i * 64
        m.rect(16, yy, 358, 52, "white", 14, DIVIDER)
        m.text(32, yy + 32, t, 15, TEXT, 600)
        m.icon("down", 350, yy + 26, SECOND)
    yy = 308
    m.rect(16, yy, 358, 1180 - yy - 96, "white", 14, DIVIDER)
    m.text(32, yy + 32, "使用者歷程", 15, TEXT, 600)
    m.line(16, yy + 52, 374, yy + 52)
    m.segmented(32, yy + 68, ["全部", "補助", "事件"], 0, seg_w=108)
    m.text(32, yy + 136, "唯讀：可檢視與下載附件", 13, SECOND)
    y = yy + 156
    year = None
    for yr, md, ic, title, chip, amounts, content, att in TIMELINE:
        if yr != year:
            m.text(32, y + 18, yr, 14, SECOND, 700)
            y += 30
            year = yr
        h = 64 + (22 if amounts else 0) + (22 if content else 0) + (44 if att else 0)
        m.line(48, y, 48, y + h, "#C9D5E6", 2)
        m.add(f'<circle cx="48" cy="{y + 18}" r="14" fill="white" stroke="{DIVIDER}"/>')
        m.icon(ic, 48, y + 18, SECOND, 0.65)
        m.text(76, y + 14, f"{yr}/{md}", 13, SECOND)
        m.text(76, y + 38, title, 15, TEXT, 600)
        if chip:
            cw = m.chip_w(chip[0], None, 13)
            m.chip(358 - cw, y + 16, chip[0], None, 13)
        cy = y + 62
        if amounts:
            m.text(76, cy, amounts.replace(" · ", "／"), 13, SECOND)
            cy += 22
        if content:
            m.text(76, cy, content, 13, TEXT)
            cy += 22
        if att:
            m.rect(76, cy - 8, tw(att, 13) + 66, 34, BG, 17)
            m.icon("file", 94, cy + 9, PRIMARY, 0.7)
            m.text(110, cy + 14, att, 13, TEXT)
            m.icon("download", 110 + tw(att, 13) + 16, cy + 9, PRIMARY, 0.7)
        y += h + 6
    m.button(32, y + 4, 326, "載入更早歷程", "outlined", 44)
    m.bottom_nav(1180)
    b.dcall += [(36, 400, 1), (56, 464, 2), (140, 528, 3), (180, 650, 4)]
    b.notes = [
        "① 歷程在報告的展開面板內，不再重複「使用者歷程」h2 與副標；面板標題即標題。v10／實作重複兩次標題。",
        "② 來源篩選（全部／補助／事件）與「唯讀」說明放在列表上方；個人報告 canCreate／canUpdate／canDelete 全為 false，不顯示新增或編輯。",
        "③ 單欄時間軸：年份分組、左側月日、中性色圖示依類型區分；取代實作的左右交錯卡片與每筆不同強調色，也取代 v10 無法看出時間關係的表格。",
        "④ 附件改為每筆內嵌的檔案 chip（可下載），取代 v10 與列表無關聯的「查看附件」按鈕；補助狀態用全站一致的 chip，金額為次要文字。",
        "「載入更早歷程」為 outlined 次要按鈕置於底部；載入中、失敗重試、空狀態沿用原元件。示意資料；靜態設計。",
    ]
    b.render()


# ---------------------------------------------------------------------------
MONTHS = [("2026/11", 10, 1200), ("2026/10", 10, 1200)]
DAYS = [("11/03", "週二"), ("11/04", "週三"), ("11/05", "週四"), ("11/06", "週五"), ("11/09", "週一"),
        ("11/10", "週二"), ("11/11", "週三"), ("11/12", "週四"), ("11/13", "週五"), ("11/16", "週一")]


def mystats_desktop(s: Svg, hover=None):
    s.desktop_nav("補助")
    s.icon("back", 54, 98, PRIMARY, 0.9)
    s.text(66, 103, "每日餐費記錄", 14, PRIMARY, 500)
    s.page_head("個人餐費統計", "依年度查看自己的餐費")
    s.field(1232, 120, 160, "年度", "2026 年", 52, trail="down")
    s.rect(48, 220, 1344, 360, "white", 20)
    for i, (k, v) in enumerate((("年度餐數", "20 餐"), ("合計金額", "NT$ 2,400"), ("平均每餐", "NT$ 120"))):
        s.text(72 + i * 320, 262, k, 14, SECOND)
        s.text(72 + i * 320, 296, v, 24, TEXT, 600)
    s.line(72, 324, 1368, 324)
    s.rect(64, 340, 1312, 48, BG, 12)
    for cx, t, a in ((80, "月份", None), (760, "餐數", "end"), (1080, "金額 NT$", "end")):
        s.text(cx, 370, t, 14, SECOND, 600, a)
    y = 388
    for i, (mo, n, amt) in enumerate(MONTHS):
        if hover == i:
            s.rect(64, y + 2, 1312, 60, HOVER, 12)
        s.text(80, y + 38, mo, 16, TEXT, 600)
        s.text(760, y + 38, str(n), 16, TEXT, 400, "end")
        s.text(1080, y + 38, f"{amt:,}", 16, TEXT, 400, "end")
        s.icon("right", 1344, y + 32, SECOND)
        s.line(76, y + 64, 1364, y + 64)
        y += 64


def mystats_mobile(m: Svg, H):
    m.mobile_head()
    m.icon("back", 30, 96, PRIMARY, 0.9)
    m.text(42, 101, "每日餐費記錄", 14, PRIMARY, 500)
    m.text(24, 144, "個人餐費統計", 30, TEXT, 700)
    m.text(24, 174, "依年度查看自己的餐費", 15, SECOND)
    m.field(24, 196, 160, "年度", "2026 年", 52, trail="down")
    for i, (k, v) in enumerate((("年度餐數", "20 餐"), ("合計", "NT$ 2,400"), ("平均每餐", "NT$ 120"))):
        m.text(24 + i * 118, 290, k, 13, SECOND)
        m.text(24 + i * 118, 316, v, 17, TEXT, 600)
    m.rect(16, 344, 358, 64 * len(MONTHS), "white", 16, DIVIDER)
    y = 344
    for i, (mo, n, amt) in enumerate(MONTHS):
        m.text(32, y + 28, mo, 16, TEXT, 600)
        m.text(32, y + 50, f"{n} 餐 · NT$ {amt:,}", 13, SECOND)
        m.icon("right", 350, y + 32, SECOND)
        if i < len(MONTHS) - 1:
            m.line(32, y + 64, 374, y + 64)
        y += 64
    m.bottom_nav(H)


def board_mystats():
    b = Board("meal-my-stats", "個人餐費統計", "/Subsidy/Meals/MyStats", "進入頁面", 800, 900)
    mystats_desktop(b.d, hover=0)
    mystats_mobile(b.m, 900)
    b.dcall += [(30, 98, 1), (1212, 120, 2), (52, 262, 3), (1310, 420, 4)]
    b.mcall += [(16, 344, 4)]
    b.notes = [
        "① 「返回餐費列表」是導覽而非操作，改為標題上方的返回連結；v10 與年度選擇並列成兩個膠囊按鈕。",
        "② 年度選擇為輸入控制，改用與其他頁一致的 outlined 下拉並放在頁首右側，不再是實心按鈕。",
        "③ 年度摘要改為三個純文字數值（平均每餐＝合計÷餐數，僅顯示用）；取代 tonal 色塊與實作的大圖示數字卡。",
        "④ 整列點擊開啟月明細，尾端箭頭指示；移除每列的「查看詳情」膠囊與實作的眼睛圖示。手機為單一卡片內的分隔列表。",
        "實際路由仍為 /Subsidy/Meals/MyStats。示意資料；靜態設計，非可操作產品。",
    ]
    b.render()


def board_month():
    b = Board("meal-month", "2026/11 餐費明細", "/Subsidy/Meals/MyStats", "點擊月份列", 800, 900)
    s = b.d
    mystats_desktop(s, hover=0)
    s.scrim(1440, 800)
    x, y, w, h = 460, 96, 520, 660
    s.dialog(x, y, w, h, "2026/11 餐費明細", "10 餐 · 合計 NT$ 1,200")
    ry = y + 104
    s.rect(x + 24, ry, w - 48, 40, BG, 10)
    s.text(x + 40, ry + 26, "日期", 13, SECOND, 600)
    s.text(x + w - 40, ry + 26, "金額 NT$", 13, SECOND, 600, "end")
    ry += 40
    for d, wd in DAYS:
        s.text(x + 40, ry + 30, f"2026/{d}", 15)
        s.text(x + 150, ry + 30, wd, 14, SECOND)
        s.text(x + w - 40, ry + 30, "120", 15, TEXT, 400, "end")
        s.line(x + 24, ry + 46, x + w - 24, ry + 46)
        ry += 46
    s.text(x + 40, ry + 30, "合計", 15, TEXT, 600)
    s.text(x + w - 40, ry + 30, "1,200", 15, TEXT, 600, "end")
    m = b.m
    mystats_mobile(m, 900)
    m.scrim(390, 900)
    top = 120
    m.rect(0, top, 390, 900 - top + 30, "white", 28)
    m.rect(179, top + 12, 32, 4, "#C3CEDC", 2)
    m.text(24, top + 56, "2026/11 餐費明細", 20, TEXT, 600)
    m.icon("close", 354, top + 48, SECOND)
    m.text(24, top + 84, "10 餐 · 合計 NT$ 1,200", 14, SECOND)
    ry = top + 104
    for d, wd in DAYS:
        m.text(24, ry + 28, f"{d} {wd}", 15)
        m.text(366, ry + 28, "NT$ 120", 15, TEXT, 400, "end")
        m.line(24, ry + 44, 366, ry + 44)
        ry += 44
    m.text(24, ry + 32, "合計", 15, TEXT, 600)
    m.text(366, ry + 32, "NT$ 1,200", 15, TEXT, 600, "end")
    b.dcall += [(x, y, 1), (x + 24, y + 104, 2)]
    b.mcall += [(24, top + 30, 3)]
    b.notes = [
        "① 閱讀型 Dialog：右上 ✕ 為唯一關閉，移除 v10 頁尾實心「關閉」；摘要放在標題下的次要文字，不用 tonal 色塊。",
        "② 明細為日期＋星期＋右對齊金額，最後一列為合計，與月統計使用同一份 stats.details。",
        "③ 手機改底部面板，每日一行 44px 列表；v10 手機版每天一張卡片，10 天需捲動約三個畫面。",
        "示意資料；靜態設計，非可操作產品。",
    ]
    b.render()


def changes_board():
    W, H = 1536, 1040
    s = Svg()
    s.rect(0, 0, W, H, BOARD)
    s.text(48, 52, "NGEip / 第十二版 · v10＋v11 審視與修正總覽", 30, TEXT, 700)
    s.text(48, 86, "範圍：/MyProfile、/evaluation/my-report 使用者歷程、/Subsidy/Meals/MyStats · Impeccable Operate／craft-floor · ui-ux-pro-max", 16, SECOND)
    items = [
        ("P1", "個人資料主要層級重複", "基本資料同時有實心「更換頭像」與「更新」；特休分頁有實心「結算」與「提交」。按鈕名稱「更新」「提交」也不說明結果。",
         "頭像可點擊＋text 按鈕；底部動作列「儲存變更」，未修改時停用；管理員動作集中於「管理員工具」並改 outlined。"),
        ("P1", "使用者歷程結構與互動錯位", "v10 以表格呈現時間序列，「查看附件」與任何一筆都無關；實作為左右交錯卡片、每筆不同色，且在報告面板內重複標題。",
         "單欄時間軸＋年份分組；附件內嵌於該筆；來源篩選；唯讀說明；移除重複標題。"),
        ("P2", "頁面標題隨分頁改變", "v10 個人資料各分頁稿把 h1 換成「剩餘特休時數」「補助上限」「通知設定」，使用者失去所在頁面的定位。",
         "h1 固定「個人資料」，分頁名稱縮短為特休、補助額度、通知；身分識別列常駐。"),
        ("P2", "數值以色塊或按鈕呈現", "剩餘特休、週年期間、年度餐數、通知說明皆用 tonal 色塊；實作把剩餘時數做成停用按鈕、餐費摘要做成大圖示卡。",
         "改為純文字數值摘要與進度條；tonal 只留給可操作或已選取元素。"),
        ("P2", "補助額度難以比較", "「已用 3,000 · 可用 21,000」「每年 +6,000，上限 12,000」混在表格同一格。",
         "每個額度一列：規則、進度條、可用金額分欄呈現。"),
        ("P3", "導覽與輸入誤用按鈕樣式", "個人餐費統計把「返回餐費列表」與實心年度膠囊並排；每列「查看詳情」膠囊；月明細有實心「關閉」、手機一天一張卡。",
         "返回連結、outlined 年度下拉、整列開啟明細、閱讀型 Dialog 與手機底部面板列表。"),
    ]
    y = 124
    for sev, title, prob, fix in items:
        s.rect(48, y, 1440, 128, "white", 20)
        col = ERROR if sev == "P1" else ("#725300" if sev == "P2" else SECOND)
        bg = "#FFEDEA" if sev == "P1" else ("#FFF0CF" if sev == "P2" else "#EAEFF6")
        s.rect(72, y + 24, 48, 28, bg, 14)
        s.text(96, y + 43, sev, 14, col, 700, "middle")
        s.text(136, y + 45, title, 19, TEXT, 700)
        s.text(136, y + 78, "現況：" + prob, 14, SECOND)
        s.text(136, y + 106, "v12：" + fix, 14, PRIMARY, 500)
        y += 140
    s.text(48, y + 24, "不變：路由、服務、權限、驗證、資料結構與業務規則；未列出的 v10／v11 畫面直接沿用。設計資料為示意。", 15, SECOND)
    with open(os.path.join(OUT, "v12-changes.svg"), "w", encoding="utf-8") as f:
        f.write(f'<svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="{H}" viewBox="0 0 {W} {H}">'
                '<style>text{font-family:"PingFang TC","Noto Sans TC",sans-serif}</style>' + "".join(s.p) + "</svg>")


def relabel():
    for name in os.listdir(OUT):
        if name.endswith(".svg"):
            p = os.path.join(OUT, name)
            with open(p, encoding="utf-8") as f:
                txt = f.read()
            with open(p, "w", encoding="utf-8") as f:
                f.write(txt.replace("第十一版 · ", "第十二版 · "))


if __name__ == "__main__":
    board_profile_basic()
    board_profile_leave()
    board_profile_limits()
    board_profile_notifications()
    board_timeline()
    board_mystats()
    board_month()
    changes_board()
    relabel()
    print("ok")

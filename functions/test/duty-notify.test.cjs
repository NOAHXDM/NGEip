const test = require("node:test");
const assert = require("node:assert/strict");
const { mkdtempSync, copyFileSync } = require("node:fs");
const { join } = require("node:path");
const { tmpdir } = require("node:os");
const { selectMonth, selectDay } = require("../lib/duty-notify/select.js");
const { dayFingerprint, monthFingerprints, changedDates } = require("../lib/duty-notify/fingerprint.js");
const { decide, isNoticeWindow } = require("../lib/duty-notify/decide.js");
const { layoutNotice, LAYOUT } = require("../lib/duty-notify/layout.js");
const { renderSvg } = require("../lib/duty-notify/image.js");
const { rasterize, FONT_DIR, FONT_FILES } = require("../lib/duty-notify/rasterize.js");
const { composeNotice, captionHeader, CAPTION_LIMIT } = require("../lib/duty-notify/caption.js");
const { cleanText, captionSafe, fitText, wrapText, escapeXml } = require("../lib/duty-notify/text.js");
const { rosterDayFromDoc } = require("../lib/duty-notify/store.js");
const { reconcile, runDailyNotice, syncErrorCode, syncedLabel } = require("../lib/duty-notify/service.js");
const { TelegramClient, TelegramError } = require("../lib/shared/telegram.js");
const { DutyError } = require("../lib/duty-roster/model.js");
const { daysOfMonth } = require("../lib/duty-roster/month.js");
process.env.GCLOUD_PROJECT ??= "demo-duty-roster";
const { createNotifyHandler } = require("../lib/duty-notify/http.js");

const TITLES = ["Quality Assurance", "Project Manager"];
const silent = { info() {}, warn() {}, error() {} };
const QA = (uid, extra = {}) => ({ nickname: uid, uid, name: `${uid}姓名`, jobTitle: "Quality Assurance", userNickname: uid, ...extra });
const rosterDay = (date, resolved = [], extra = {}) => ({ date, isDayOff: false, infraOnCall: [], infraPeople: [], other: [{ resolved }], ...extra });
const noticeDay = (date, people = [], isDayOff = false) => ({ date, isDayOff, people });
const monthDays = (month, fn = () => []) => daysOfMonth(month).map((date, i) => noticeDay(date, fn(date, i)));

/* ── select ── */
test("select：只挑指定職能、合併不分職能、以 uid 去重並排序；NoticeDay 不含 jobTitle 與 uid", () => {
  const day = rosterDay("2027-01-05", [
    QA("Ben"), { nickname: "joy", uid: "joy", name: "何佳穎", jobTitle: " Project Manager ", userNickname: "Joy" },
    { nickname: "Kevin", uid: "kevin", name: "郭凱文", jobTitle: "Backend Developer" },
    QA("Ben"), // 同一人另一個事件
    { nickname: "Amy", uid: "amy", name: "Amy", jobTitle: "Quality Assurance" }, // 姓名與暱稱相同只顯示一行
  ]);
  day.other.push({ resolved: [QA("Ben")] });
  const { day: result, unlisted } = selectDay(day, new Set(TITLES));
  assert.deepEqual(result.people, [{ main: "Amy" }, { main: "Ben", sub: "Ben姓名" }, { main: "Joy", sub: "何佳穎" }]);
  assert.equal(unlisted, 0);
  assert.equal(JSON.stringify(result).includes("Quality"), false);
  assert.equal(JSON.stringify(result).includes("uid"), false);
});

test("select：Infrastructure 依 infraOnCall 與 jobTitle；未對應、未設定職稱計入未列入（同日同人一次）", () => {
  const day = rosterDay("2027-01-05", [
    { nickname: "海棠" }, { nickname: "海棠" }, { nickname: "Nova", uid: "nova", name: "徐思婷" },
  ], {
    infraOnCall: ["王小明", "林雅婷", "陳建宏", "張三"],
    infraPeople: [
      { name: "王小明", uid: "ming", jobTitle: "Infrastructure", nickname: "Ming" },
      { name: "林雅婷", uid: "tina", jobTitle: "Quality Assurance", nickname: "Tina" },
      { name: "陳建宏", uid: "chen", jobTitle: "Project Manager" },
      { name: "張三" },
    ],
  });
  const { days, unlistedCount } = selectMonth([day], TITLES);
  const collator = new Intl.Collator("zh-Hant");
  assert.deepEqual(days[0].people, [{ main: "Tina", sub: "林雅婷" }, { main: "陳建宏" }].sort((a, b) => collator.compare(a.main, b.main)));
  assert.equal(unlistedCount, 3); // 張三（未對應）、海棠（同日兩次算一次）、Nova（未設定職稱）
  assert.equal(selectMonth([day], ["Infrastructure"]).days[0].people[0].main, "Ming");
});

test("select：放假日只看 true，名單依 zh-Hant 排序並以副行排序同名不同人", () => {
  const day = rosterDay("2027-01-05", [QA("b", { userNickname: "同名", name: "乙" }), QA("a", { userNickname: "同名", name: "甲" }), QA("c", { userNickname: "Ann", name: "Ann" })], { isDayOff: null });
  const result = selectMonth([day], TITLES).days[0];
  assert.equal(result.isDayOff, false);
  assert.deepEqual(result.people.map(p => `${p.main}/${p.sub ?? ""}`), ["Ann/", "同名/乙", "同名/甲"].sort((x, y) => new Intl.Collator("zh-Hant").compare(x.split("/")[0], y.split("/")[0]) || new Intl.Collator("zh-Hant").compare(x.split("/")[1], y.split("/")[1])));
  assert.equal(result.people.length, 3);
});

test("store：日文件只取通知欄位，格式不符視為空值", () => {
  const day = rosterDayFromDoc("2027-01-05", { isDayOff: "x", infraOnCall: ["王小明", 3], infraPeople: [{ name: "王小明" }, null], other: [{ resolved: [{ nickname: "Ben" }, {}] }, null] });
  assert.deepEqual(day, { date: "2027-01-05", isDayOff: null, infraOnCall: ["王小明"], infraPeople: [{ name: "王小明" }], other: [{ resolved: [{ nickname: "Ben" }] }, { resolved: [] }] });
});

/* ── fingerprint ── */
test("fingerprint：同一 UID 多事件只算一筆、不同 UID 同名保留兩筆；只比對今天以後", () => {
  const titles = new Set(TITLES);
  const once = selectDay(rosterDay("d", [QA("ben")]), titles).day;
  const twice = selectDay({ ...rosterDay("d", [QA("ben")]), other: [{ resolved: [QA("ben")] }, { resolved: [QA("ben")] }] }, titles).day;
  assert.equal(dayFingerprint(once), dayFingerprint(twice));
  const twoPeople = selectDay(rosterDay("d", [QA("ben"), QA("ben2", { userNickname: "ben", name: "ben姓名" })]), titles).day;
  assert.equal(twoPeople.people.length, 2);
  assert.notEqual(dayFingerprint(twoPeople), dayFingerprint(once));

  const sent = { "2027-01-03": "a", "2027-01-10": "b", "2027-01-15": "c" };
  assert.deepEqual(changedDates({ "2027-01-03": "x", "2027-01-10": "b", "2027-01-15": "c" }, sent, "2027-01-10"), []);
  assert.deepEqual(changedDates({ "2027-01-03": "a", "2027-01-10": "x", "2027-01-15": "y" }, sent, "2027-01-10"), ["2027-01-10", "2027-01-15"]);
  assert.deepEqual(changedDates({ "2027-01-20": "z" }, undefined, "2027-01-10"), ["2027-01-20"]);
});

test("fingerprint：職稱改為非指定職能的人員消失算異動；只有未列入人數、放假日或職稱以外資料變動不算", () => {
  const base = [rosterDay("2027-01-05", [QA("ben")])];
  const fp = days => monthFingerprints(selectMonth(days, TITLES).days);
  const before = fp(base);
  assert.notDeepEqual(fp([rosterDay("2027-01-05", [QA("ben", { jobTitle: "Backend Developer" })])]), before);
  assert.deepEqual(fp([rosterDay("2027-01-05", [QA("ben"), { nickname: "海棠" }])]), before);
  assert.deepEqual(fp([rosterDay("2027-01-05", [QA("ben")], { isDayOff: true })]), before);
  assert.deepEqual(fp([rosterDay("2027-01-05", [QA("ben", { jobTitle: "Project Manager" })])]), before);
  // 只差空白或控制字元（顯示相同）不算異動。
  assert.deepEqual(fp([rosterDay("2027-01-05", [QA("ben", { userNickname: " ben\n", name: "ben姓名 " })])]), before);
});

/* ── decide ── */
test("decide：對帳表（下月只在月底當天、當月到月底為止、首次／更新／無異動／未就緒）", () => {
  const ready = fps => ({ ready: true, fingerprints: fps });
  const fps = { "2027-01-05": "a", "2027-01-15": "b" };
  const cases = [
    ["下月在月底前一天跳過", "2026-12-30", "2027-01", null, ready(fps), { action: "skip" }],
    ["下月月底當天首次", "2026-12-31", "2027-01", null, ready(fps), { action: "initial" }],
    ["兩個月後不檢查", "2026-12-31", "2027-02", null, ready(fps), { action: "skip" }],
    ["當月無 sentAt 送首次（補送或開關開啟）", "2027-01-10", "2027-01", null, ready(fps), { action: "initial" }],
    ["當月有 sentAt 但無 sentDays 視為全部異動", "2027-01-10", "2027-01", { sentAt: 1 }, ready(fps), { action: "update", changed: ["2027-01-15"] }],
    ["有差異送更新", "2027-01-10", "2027-01", { sentAt: 1, sentDays: { ...fps, "2027-01-15": "x" } }, ready(fps), { action: "update", changed: ["2027-01-15"] }],
    ["無差異不送", "2027-01-10", "2027-01", { sentAt: 1, sentDays: fps }, ready(fps), { action: "noChange" }],
    ["只差過去日期不送", "2027-01-10", "2027-01", { sentAt: 1, sentDays: { ...fps, "2027-01-05": "x" } }, ready(fps), { action: "noChange" }],
    ["A→B→A：群組收到 B 後改回 A 送更新", "2027-01-10", "2027-01", { sentAt: 1, sentDays: { ...fps, "2027-01-15": "B" } }, ready(fps), { action: "update", changed: ["2027-01-15"] }],
    ["月份結束後跳過", "2027-02-01", "2027-01", { sentAt: 1, sentDays: {} }, ready(fps), { action: "skip" }],
    ["未就緒", "2027-01-10", "2027-01", { sentAt: 1, sentDays: fps }, { ready: false, errorCode: "INCOMPLETE_MONTH" }, { action: "notReady", errorCode: "INCOMPLETE_MONTH" }],
  ];
  for (const [name, today, month, sent, readiness, expected] of cases) assert.deepEqual(decide(today, month, sent, readiness), expected, name);
  assert.equal(isNoticeWindow("2028-02-29", "2028-03"), true);
  assert.equal(isNoticeWindow("2028-02-28", "2028-03"), false);
});

/* ── text ── */
test("text：清除換行與控制字元；說明文字阻擋 @、全形＠、網址與網域", () => {
  assert.equal(cleanText(" A\nB\u0007C‮D E "), "A B C D E");
  for (const bad of ["a@b", "小＠魚", "http://x", "https://x.y", "t.me/abc", "www.x", "evil.com", "x . io", "telegram.me/x"]) assert.equal(captionSafe(bad), false, bad);
  for (const ok of ["Amy（王美玲）", "A_*<&b", "33", "Dr. 王", "v1.2"]) assert.equal(captionSafe(ok), true, ok);
  assert.equal(escapeXml(`<a & "b">'`), "&lt;a &amp; &quot;b&quot;&gt;&#39;");
  assert.deepEqual(fitText("短", 24, 100), { text: "短", truncated: false });
  const fitted = fitText("超級長的名字測試一二三四五", 24, 128);
  assert.equal(fitted.truncated, true);
  assert.ok(fitted.text.endsWith("…"));
  assert.deepEqual(wrapText("一二三四五六七", 24, 72), ["一二三", "四五六", "七"]);
});

/* ── layout ── */
const layoutOptions = (extra = {}) => ({ month: "2027-01", today: "2027-01-01", update: false, changed: [], expand: new Set(), syncedLabel: "2026/12/31 09:00", ...extra });

test("layout：週一開始、1 日落在週日、跨 6 週；週列高度取最高格", () => {
  // 2026-11-01 是週日，2026-11 跨 6 週。
  const days = monthDays("2026-11", (date) => date === "2026-11-10" ? Array.from({ length: 4 }, (_, i) => ({ main: `P${i}` })) : []);
  const layout = layoutNotice(days, layoutOptions({ month: "2026-11", today: "2026-11-01" }));
  const rows = [...new Set(layout.cells.map(c => c.y))];
  assert.equal(rows.length, 6);
  const first = layout.cells[0];
  assert.equal(first.x, LAYOUT.pad + 6 * ((1200 - 72 - 60) / 7 + 10));
  const week3 = layout.cells.filter(c => c.y === rows[2]); // 11/9–11/15
  assert.ok(week3.every(c => c.height === LAYOUT.cellTop + 4 * LAYOUT.person + 10));
  assert.ok(layout.cells.filter(c => c.y === rows[0]).every(c => c.height === LAYOUT.minCell));
  assert.equal(layout.emptyNoticeY, null);
});

test("layout：超過 6 人畫 5 人與「另 N 位」；名稱過長截斷；兩者都列入需補名單", () => {
  const many = Array.from({ length: 8 }, (_, i) => ({ main: `人${i}`, sub: `姓名${i}` }));
  const days = monthDays("2027-01", date => date === "2027-01-05" ? many : date === "2027-01-06" ? [{ main: "非常非常非常長的暱稱名字" }] : [{ main: "Amy" }]);
  const layout = layoutNotice(days, layoutOptions());
  const cell = layout.cells.find(c => c.date === "2027-01-05");
  assert.equal(cell.lines.filter(l => l.size === LAYOUT.mainSize).length, 5);
  assert.equal(cell.lines.at(-1).text, "另 3 位");
  assert.ok(layout.cells.find(c => c.date === "2027-01-06").lines[0].text.endsWith("…"));
  assert.deepEqual(layout.overflowDates, ["2027-01-05", "2027-01-06"]);
  const expanded = layoutNotice(days, layoutOptions({ expand: new Set(["2027-01-05", "2027-01-06"]) }));
  assert.deepEqual(expanded.overflowDates, []);
  assert.equal(expanded.cells.find(c => c.date === "2027-01-05").lines.filter(l => l.size === LAYOUT.mainSize).length, 8);
  assert.ok(expanded.cells.find(c => c.date === "2027-01-06").lines.length >= 2);
  assert.ok(expanded.height > layout.height);
});

test("layout：整月無人顯示提示與「—」；過去日期淡化、異動標示、異動過多時另起行", () => {
  const empty = layoutNotice(monthDays("2027-01"), layoutOptions({ today: "2027-01-11" }));
  assert.notEqual(empty.emptyNoticeY, null);
  assert.ok(empty.cells.every(c => c.lines[0].text === "—"));
  assert.deepEqual(empty.cells.filter(c => c.past).map(c => c.dayOfMonth), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  const allDates = daysOfMonth("2027-01");
  const update = layoutNotice(monthDays("2027-01", () => [{ main: "A" }]), layoutOptions({ update: true, changed: allDates, today: "2027-01-01" }));
  assert.ok(update.cells.every(c => c.changed));
  assert.ok(update.changedLines.length >= 2 && update.changedLines.every(l => l.anchor === "start"));
  // 換行以整個日期為單位：每行的日期都完整，合起來等於全部異動日期。
  const many = layoutNotice(monthDays("2027-12", () => [{ main: "A" }]), layoutOptions({ month: "2027-12", update: true, changed: daysOfMonth("2027-12").slice(0, 29), today: "2027-12-01" }));
  const tokens = many.changedLines.map(l => l.text).join("").replace(/^異動：/, "").split("、");
  assert.deepEqual(tokens, daysOfMonth("2027-12").slice(0, 29).map(d => `12/${Number(d.slice(8))}`));
  assert.ok(many.changedLines.length >= 2);
  assert.ok(many.changedLines.slice(1).every(l => /^12\//.test(l.text)));
  const one = layoutNotice(monthDays("2027-01", () => [{ main: "A" }]), layoutOptions({ update: true, changed: ["2027-01-15"] }));
  assert.deepEqual(one.changedLines.map(l => [l.text, l.anchor]), [["異動：1/15", "end"]]);
  assert.ok(update.weekdayY > one.weekdayY);
});

/* ── image ── */
test("image：XML escape、淡化與異動標示、整月無人提示，SVG 不出現任何職能名稱", () => {
  const days = monthDays("2027-01", date => date === "2027-01-15" ? [{ main: `A_*<&"b`, sub: "王<美>玲" }] : []);
  const svg = renderSvg(layoutNotice(days, layoutOptions({ update: true, changed: ["2027-01-15"], today: "2027-01-11" })));
  assert.match(svg, /A_\*&lt;&amp;&quot;b/);
  assert.match(svg, /王&lt;美&gt;玲/);
  assert.doesNotMatch(svg, /<美>/);
  assert.match(svg, /【更新】/);
  assert.match(svg, /異動：1\/15/);
  assert.equal((svg.match(/opacity="0.35"/g) ?? []).length, 10);
  assert.match(svg, /同步於 2026\/12\/31 09:00/);
  for (const title of [...TITLES, "Infrastructure", "職能"]) assert.equal(svg.includes(title), false, title);
  const empty = renderSvg(layoutNotice(monthDays("2027-01"), layoutOptions()));
  assert.match(empty, /目前班表未列出 on-call 人員/);
  assert.doesNotMatch(empty, /opacity/);
});

test("image：固定輸入的 SVG snapshot（UPDATE_SNAPSHOTS=1 重新產生）", () => {
  const days = monthDays("2027-01", (date, i) => i % 3 ? [{ main: "Amy", sub: "王美玲" }] : [{ main: "小魚", sub: "余婉瑜" }, { main: "陳建宏" }]);
  days[0].isDayOff = true;
  const svg = renderSvg(layoutNotice(days, layoutOptions({ update: true, changed: ["2027-01-15"], today: "2027-01-11" })));
  const file = join(__dirname, "snapshots", "duty-notify-update.svg");
  const fs = require("node:fs");
  if (process.env.UPDATE_SNAPSHOTS === "1") { fs.mkdirSync(join(__dirname, "snapshots"), { recursive: true }); fs.writeFileSync(file, svg); }
  assert.equal(svg, fs.readFileSync(file, "utf8"));
});

/* ── rasterize ── */
test("rasterize：中英混合繪出 1200 寬 PNG；字型檔缺漏時 RENDER_FAILED", () => {
  const days = monthDays("2027-01", () => [{ main: "Amy & 小魚", sub: "王美玲" }]);
  const png = rasterize(renderSvg(layoutNotice(days, layoutOptions())));
  assert.deepEqual([...png.subarray(0, 8)], [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  assert.equal(png.readUInt32BE(16), 1200);
  for (const file of FONT_FILES) require("node:fs").accessSync(join(FONT_DIR, file));
  const partial = mkdtempSync(join(tmpdir(), "duty-font-"));
  copyFileSync(join(FONT_DIR, FONT_FILES[0]), join(partial, FONT_FILES[0]));
  assert.throws(() => rasterize("<svg xmlns='http://www.w3.org/2000/svg' width='10' height='10'/>", partial), e => e.code === "RENDER_FAILED");
  assert.throws(() => rasterize("<svg", FONT_DIR), e => e.code === "RENDER_FAILED");
});

/* ── caption ── */
test("caption：首次與更新格式；不含職能、網址或未列入提醒", () => {
  assert.equal(captionHeader("2027-01", false, []), "2027 年 1 月 On-call 班表");
  assert.equal(captionHeader("2027-01", true, ["2027-01-05", "2027-01-15"]), "【更新】2027 年 1 月 On-call 班表\n異動：1/5、1/15");
  const composed = composeNotice({ days: monthDays("2027-01", () => [{ main: "Amy", sub: "王美玲" }]), month: "2027-01", today: "2026-12-31", update: false, changed: [], syncedLabel: "x" });
  assert.equal(composed.caption, "2027 年 1 月 On-call 班表");
  for (const word of [...TITLES, "http", "未列入", "未對應"]) assert.equal(composed.caption.includes(word), false);
});

test("caption：長名與多人補列完整名單；含 @、網址或換行的名單改在圖內展開", () => {
  const many = Array.from({ length: 7 }, (_, i) => ({ main: `人${i}`, sub: `姓名${i}` }));
  const days = monthDays("2027-01", date => date === "2027-01-05" ? many
    : date === "2027-01-06" ? [{ main: "超級長的暱稱名字一二三", sub: "王\n美玲" }]
    : date === "2027-01-07" ? [{ main: "Evil", sub: "t.me/x" }, ...many]
    : date === "2027-01-08" ? [{ main: "@all" }, ...many] : []);
  const composed = composeNotice({ days, month: "2027-01", today: "2027-01-01", update: true, changed: ["2027-01-05"], syncedLabel: "x" });
  const lines = composed.caption.split("\n");
  assert.equal(lines[0], "【更新】2027 年 1 月 On-call 班表");
  assert.equal(lines[1], "異動：1/5");
  assert.equal(lines[2], `1/5 完整名單：${many.map(p => `${p.main}（${p.sub}）`).join("、")}`);
  assert.equal(lines[3], "1/6 完整名單：超級長的暱稱名字一二三（王 美玲）");
  assert.equal(lines.length, 4);
  assert.doesNotMatch(composed.caption, /t\.me|@/);
  assert.deepEqual(composed.expanded, ["2027-01-07", "2027-01-08"]);
  const svg = renderSvg(composed.layout);
  assert.match(svg, /t\.me\/x/);
  assert.match(svg, />@all</);
});

test("caption：合計超過 1,024 字元時移除全部補充行，改在圖內展開；展開後仍超限記 LAYOUT_LIMIT", () => {
  const many = Array.from({ length: 7 }, (_, i) => ({ main: `很長的暱稱${i}號同仁`, sub: `很長的姓名${i}號同仁` }));
  const days = monthDays("2027-01", (date, i) => i < 10 ? many : []);
  const composed = composeNotice({ days, month: "2027-01", today: "2027-01-01", update: false, changed: [], syncedLabel: "x" });
  assert.equal(composed.caption, "2027 年 1 月 On-call 班表");
  assert.equal(composed.expanded.length, 10);
  assert.ok(composed.caption.length <= CAPTION_LIMIT);
  const huge = Array.from({ length: 60 }, (_, i) => ({ main: `很長的暱稱${i}號同仁`, sub: `很長的姓名${i}號同仁` }));
  assert.throws(() => composeNotice({ days: monthDays("2027-01", () => huge), month: "2027-01", today: "2027-01-01", update: false, changed: [], syncedLabel: "x" }), e => e.code === "LAYOUT_LIMIT");
});

/* ── shared/telegram ── */
test("telegram：sendPhoto multipart 欄位、不帶 parse_mode；錯誤代碼區分拒收、逾時、伺服器與設定", async () => {
  const sent = [];
  const client = new TelegramClient("123:token", "-100", async (url, init) => { sent.push({ url, form: init.body }); return Response.json({ ok: true, result: { message_id: 9 } }); });
  assert.equal(await client.sendPhoto(new Uint8Array([1, 2]), "說明"), 9);
  assert.match(sent[0].url, /\/bot123:token\/sendPhoto$/);
  assert.equal(sent[0].form.get("chat_id"), "-100");
  assert.equal(sent[0].form.get("caption"), "說明");
  assert.equal(sent[0].form.get("parse_mode"), null);
  assert.equal(sent[0].form.get("photo").type, "image/png");
  const code = async fetcher => { try { await new TelegramClient("123:token", "-100", fetcher, 20).sendPhoto(new Uint8Array(), ""); } catch (e) { assert.ok(e instanceof TelegramError); assert.doesNotMatch(e.message, /token/); return e.code; } };
  assert.equal(await code(async () => Response.json({ ok: false }, { status: 400 })), "TELEGRAM_REJECTED");
  assert.equal(await code(async () => Response.json({ ok: false }, { status: 502 })), "TELEGRAM_SERVER");
  assert.equal(await code(async () => new Response("not json", { status: 200 })), "TELEGRAM_SERVER");
  assert.equal(await code(async () => { throw new Error("secret url"); }), "TELEGRAM_SERVER");
  assert.equal(await code((url, init) => new Promise((_, reject) => {
    const keepAlive = setTimeout(() => {}, 1000); // AbortSignal.timeout 的計時器不會撐住事件迴圈
    init.signal.addEventListener("abort", () => { clearTimeout(keepAlive); reject(init.signal.reason); });
  })), "TELEGRAM_TIMEOUT");
  const bodyTimeout = Object.assign(new Error("timeout"), { name: "TimeoutError" });
  assert.equal(await code(async () => ({ ok: true, status: 200, json: async () => { throw bodyTimeout; } })), "TELEGRAM_TIMEOUT");
  assert.throws(() => new TelegramClient("bad", "-100"), e => e.code === "TELEGRAM_CONFIG");
});

/* ── service（假依賴） ── */
function fakeStore(initial = {}) {
  const state = { ...initial };
  const days = {};
  return {
    state, days,
    loadDays: async month => days[month] ?? [],
    loadSent: async month => state[month] ?? null,
    recordSent: async (month, sent) => { state[month] = { ...(state[month] ?? {}), sentAt: 1, sentDays: sent.sentDays, sentMessageId: sent.messageId, sendCount: (state[month]?.sendCount ?? 0) + 1, lastAttempt: sent.attempt }; },
    recordAttempt: async (month, attempt) => { state[month] = { ...(state[month] ?? {}), lastAttempt: attempt }; },
  };
}
function fullMonth(month, resolvedFor = () => [QA("ben")]) {
  return daysOfMonth(month).map(date => rosterDay(date, resolvedFor(date)));
}
function fakeDeps(overrides = {}) {
  const store = overrides.store ?? fakeStore();
  const photos = [];
  const deps = {
    sync: async () => ({ result: "synced", added: 0, updated: 0, unmappedNicknames: [], warnings: [] }),
    store,
    rasterize: () => new Uint8Array([1]),
    telegram: () => ({ sendPhoto: async (png, caption) => { photos.push(caption); return photos.length; } }),
    jobTitles: TITLES,
    now: () => Date.parse("2027-01-10T01:00:00Z"),
    log: silent,
    ...overrides,
  };
  return { deps, store, photos };
}

test("service：首次通知寫入 sentDays、sendCount；同日再跑無異動不送；異動才送更新", async () => {
  const { deps, store, photos } = fakeDeps();
  store.days["2027-01"] = fullMonth("2027-01");
  assert.equal((await reconcile(deps, "2027-01", "2027-01-10")).result, "sent");
  assert.equal(photos[0], "2027 年 1 月 On-call 班表");
  assert.equal(store.state["2027-01"].sendCount, 1);
  assert.equal(Object.keys(store.state["2027-01"].sentDays).length, 31);
  assert.equal((await reconcile(deps, "2027-01", "2027-01-10")).result, "noChange");
  store.days["2027-01"] = fullMonth("2027-01", date => date === "2027-01-15" ? [QA("amy")] : date === "2027-01-03" ? [] : [QA("ben")]);
  const update = await reconcile(deps, "2027-01", "2027-01-10");
  assert.deepEqual([update.result, update.kind], ["sent", "update"]);
  assert.equal(photos[1], "【更新】2027 年 1 月 On-call 班表\n異動：1/15");
  assert.equal(store.state["2027-01"].sendCount, 2);

  // 某天名單被清空：monthFingerprints 仍包含該日（空名單的指紋），視為異動。
  store.days["2027-01"] = fullMonth("2027-01", date => date === "2027-01-15" ? [QA("amy")] : date === "2027-01-20" ? [] : date === "2027-01-03" ? [] : [QA("ben")]);
  const cleared = await reconcile(deps, "2027-01", "2027-01-10");
  assert.deepEqual([cleared.result, cleared.kind], ["sent", "update"]);
  assert.equal(photos[2], "【更新】2027 年 1 月 On-call 班表\n異動：1/20");
  assert.equal(Object.keys(store.state["2027-01"].sentDays).length, 31);
});

test("service：未就緒（來源未建立、同步忙碌、來源錯誤、缺日、空名單有未辨識）只記原因，保留 sentDays", async () => {
  const cases = [
    [async () => ({ result: "skipped" }), "SOURCE_NOT_READY"],
    [async () => { throw new DutyError("failed-precondition", "SYNC_IN_PROGRESS"); }, "SYNC_BUSY"],
    [async () => { throw new DutyError("aborted", "SYNC_SUPERSEDED"); }, "SYNC_BUSY"],
    [async () => { throw new DutyError("unavailable", "SHEET_UNAVAILABLE"); }, "SHEET_UNAVAILABLE"],
    [async () => { throw new Error("boom"); }, "SYNC_FAILED"],
  ];
  for (const [sync, code] of cases) {
    const { deps, store, photos } = fakeDeps({ sync, store: fakeStore({ "2027-01": { sentAt: 1, sentDays: { keep: "me" } } }) });
    store.days["2027-01"] = fullMonth("2027-01");
    const outcome = await reconcile(deps, "2027-01", "2027-01-10");
    assert.deepEqual([outcome.result, outcome.errorCode], ["notReady", code]);
    assert.deepEqual(store.state["2027-01"].sentDays, { keep: "me" });
    assert.equal(photos.length, 0);
  }
  const { deps, store } = fakeDeps();
  store.days["2027-01"] = fullMonth("2027-01").slice(1);
  assert.equal((await reconcile(deps, "2027-01", "2027-01-10")).errorCode, "INCOMPLETE_MONTH");
  const readFails = fakeDeps();
  readFails.store.loadDays = async () => { throw new Error("deadline exceeded"); };
  assert.equal((await reconcile(readFails.deps, "2027-01", "2027-01-10")).errorCode, "NOTICE_FAILED", "同步成功後讀日文件失敗不歸咎來源");
  store.days["2027-01"] = fullMonth("2027-01", () => [{ nickname: "海棠" }]);
  const unresolved = await reconcile(deps, "2027-01", "2027-01-10");
  assert.deepEqual([unresolved.errorCode, unresolved.unlistedCount], ["UNRESOLVED_EMPTY", 31]);
  assert.equal(store.state["2027-01"].lastAttempt.unlistedCount, 31);
});

test("service：整月名單為空且職能皆可辨識仍發送；未列入人數只進 lastAttempt", async () => {
  const { deps, store, photos } = fakeDeps();
  store.days["2027-01"] = fullMonth("2027-01", () => [QA("kevin", { jobTitle: "Backend Developer" })]);
  assert.equal((await reconcile(deps, "2027-01", "2027-01-10")).result, "sent");
  assert.equal(photos.length, 1);
  store.days["2027-01"] = fullMonth("2027-01", date => date === "2027-01-12" ? [QA("ben"), { nickname: "海棠" }] : [QA("kevin", { jobTitle: "Backend Developer" })]);
  const outcome = await reconcile(deps, "2027-01", "2027-01-10");
  assert.equal(outcome.unlistedCount, 1);
  assert.equal(store.state["2027-01"].lastAttempt.unlistedCount, 1);
  assert.doesNotMatch(photos[1], /未列入|1 位/);
});

test("service：Telegram 拒收、逾時、5xx、繪圖失敗、設定錯誤都記 failed 不拋錯；下次仍以首次格式送出", async () => {
  for (const [override, code] of [
    [{ telegram: () => ({ sendPhoto: async () => { throw new TelegramError("TELEGRAM_REJECTED"); } }) }, "TELEGRAM_REJECTED"],
    [{ telegram: () => ({ sendPhoto: async () => { throw new TelegramError("TELEGRAM_TIMEOUT"); } }) }, "TELEGRAM_TIMEOUT"],
    [{ telegram: () => ({ sendPhoto: async () => { throw new TelegramError("TELEGRAM_SERVER"); } }) }, "TELEGRAM_SERVER"],
    [{ telegram: () => { throw new TelegramError("TELEGRAM_CONFIG"); } }, "TELEGRAM_CONFIG"],
    [{ rasterize: () => { const { NoticeError } = require("../lib/duty-notify/model.js"); throw new NoticeError("RENDER_FAILED"); } }, "RENDER_FAILED"],
    [{ telegram: () => ({ sendPhoto: async () => { throw new Error("unexpected"); } }) }, "NOTICE_FAILED"],
  ]) {
    const { deps, store } = fakeDeps(override);
    store.days["2027-01"] = fullMonth("2027-01");
    const outcome = await reconcile(deps, "2027-01", "2027-01-10");
    assert.deepEqual([outcome.result, outcome.errorCode, outcome.kind], ["failed", code, "initial"]);
    assert.equal(store.state["2027-01"].sentAt, undefined);
    const retry = fakeDeps({ store });
    assert.equal((await reconcile(retry.deps, "2027-01", "2027-01-11")).kind, "initial");
  }
});

test("runDailyNotice：月底先下月再當月、兩者獨立；平日只處理當月；Firestore 錯誤不拋出", async () => {
  const order = [];
  const { deps, store } = fakeDeps({
    now: () => Date.parse("2027-01-31T01:00:00Z"),
    sync: async month => { order.push(month); if (month === "2027-02") throw new DutyError("failed-precondition", "SOURCE_EMPTY"); return { result: "synced" }; },
  });
  store.days["2027-01"] = fullMonth("2027-01");
  const outcomes = await runDailyNotice(deps);
  assert.deepEqual(order, ["2027-02", "2027-01"]);
  assert.deepEqual(outcomes.map(o => [o.month, o.result]), [["2027-02", "notReady"], ["2027-01", "sent"]]);

  const weekday = fakeDeps({ now: () => Date.parse("2027-01-15T01:00:00Z") });
  weekday.store.days["2027-01"] = fullMonth("2027-01");
  assert.deepEqual((await runDailyNotice(weekday.deps)).map(o => o.month), ["2027-01"]);

  const broken = fakeDeps({ now: () => Date.parse("2027-01-31T01:00:00Z") });
  broken.store.loadSent = async month => { if (month === "2027-02") throw new Error("firestore down"); return null; };
  broken.store.days["2027-01"] = fullMonth("2027-01");
  const results = await runDailyNotice(broken.deps);
  assert.deepEqual(results.map(o => [o.month, o.result, o.errorCode]), [["2027-02", "failed", "NOTICE_FAILED"], ["2027-01", "sent", undefined]]);
});

test("service：同步錯誤代碼與同步時間標籤", () => {
  assert.equal(syncErrorCode(new DutyError("x", "SYNC_IN_PROGRESS")), "SYNC_BUSY");
  assert.equal(syncErrorCode(new DutyError("x", "SOURCE_EMPTY")), "SOURCE_EMPTY");
  assert.equal(syncErrorCode(new Error()), "SYNC_FAILED");
  assert.equal(syncedLabel(Date.parse("2026-12-31T01:05:00Z")), "2026/12/31 09:05");
});

test("http：DUTY_NOTIFY_ENABLED=false 只寫 log、不取依賴；handler 不拋錯", async () => {
  const logs = [];
  const log = { info: (m) => logs.push(["info", m]), warn() {}, error: (m, d) => logs.push(["error", m, d]) };
  await createNotifyHandler(() => assert.fail("不應建立依賴"), () => false, log)();
  assert.match(logs[0][1], /未啟用/);
  await createNotifyHandler(() => { throw new Error("secret token in message"); }, () => true, log)();
  assert.equal(logs[1][0], "error");
  assert.doesNotMatch(JSON.stringify(logs[1]), /secret token/);
});

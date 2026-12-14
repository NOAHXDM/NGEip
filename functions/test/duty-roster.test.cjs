const test = require("node:test");
const assert = require("node:assert/strict");
const month = require("../lib/duty-roster/month.js");
const { nicknameKey, checkNicknameInput, isActiveUser } = require("../lib/duty-roster/nickname.js");
const { parseRosterValues } = require("../lib/duty-roster/sheet.js");
const { parseCalendarEvents, eventDate, splitTitle } = require("../lib/duty-roster/calendar.js");
const { buildDirectory, resolveDay, resolveInfraPerson, resolveMember, unmappedNicknames } = require("../lib/duty-roster/resolve.js");
const { SheetSource, CalendarSource, Deadline, SourceHttpError } = require("../lib/duty-roster/sources.js");
const { stableStringify, sameDay, dayDocument } = require("../lib/duty-roster/store.js");
const { runMonthlySync, runScheduledSync, buildMonth, isDayOff } = require("../lib/duty-roster/service.js");
const { DutyError } = require("../lib/duty-roster/model.js");
const { parseProfileInput, parseAdvancedInput } = require("../lib/duty-roster/profile.js");
// http.js 載入時即組出執行帳號 email，比照 Firebase CLI 部署分析提供專案 ID。
process.env.GCLOUD_PROJECT ??= "demo-duty-roster";
const http = require("../lib/duty-roster/http.js");

const silent = { info() {}, warn() {}, error() {} };
const serial = date => Math.round((Date.parse(`${date}T00:00:00Z`) - Date.UTC(1899, 11, 30)) / 86_400_000);

/* ── 月份 ── */
test("台北月份邊界：timeMin／timeMax 換算 UTC，12 月跨年", () => {
  assert.deepEqual(month.monthRange("2026-12"), { timeMin: "2026-11-30T16:00:00.000Z", timeMax: "2026-12-31T16:00:00.000Z" });
  assert.equal(month.addMonths("2026-12", 1), "2027-01");
  assert.equal(month.addMonths("2027-01", -1), "2026-12");
  assert.equal(month.daysOfMonth("2026-12").length, 31);
  assert.equal(month.daysOfMonth("2028-02").length, 29);
  assert.equal(month.sheetTitle("2026-07"), "2026/7_班表");
  assert.equal(month.taipeiDate(Date.parse("2026-12-10T16:30:00Z")), "2026-12-11");
});

test("序號日期：1899-12-30 為 0，含月初、月底、跨年", () => {
  for (const date of ["2026-12-01", "2026-12-31", "2027-01-01", "2028-02-29"]) assert.equal(month.serialToDate(serial(date)), date);
  assert.equal(month.serialToDate(serial("2026-12-05") + 0.75), "2026-12-05");
  assert.equal(month.serialToDate("2026/12/1"), null);
  assert.equal(month.serialToDate(0), null);
});

test("排程月份：月底前 7 日（含最後一天）加同步下月，含 28／29／30 天月份與台北跨日（016）", () => {
  const at = (taipei) => Date.parse(`${taipei}+08:00`);
  const cases = [
    ["2026-12-10T00:05:00", "2026-12", null],
    ["2026-12-24T00:05:00", "2026-12", null],
    ["2026-12-25T00:05:00", "2026-12", "2027-01"],
    ["2026-12-31T00:05:00", "2026-12", "2027-01"],
    ["2027-02-21T00:05:00", "2027-02", null],
    ["2027-02-22T00:05:00", "2027-02", "2027-03"],
    ["2028-02-22T00:05:00", "2028-02", null],
    ["2028-02-23T00:05:00", "2028-02", "2028-03"],
    ["2026-11-23T00:05:00", "2026-11", null],
    ["2026-11-24T00:05:00", "2026-11", "2026-12"],
    ["2027-01-01T00:05:00", "2027-01", null],
  ];
  for (const [time, current, next] of cases) assert.deepEqual(month.scheduledMonths(at(time)), { current, next }, time);
  // 台北跨日：UTC 12/24 15:59 仍是台北 12/24 23:59；16:00 為台北 12/25。
  assert.equal(month.scheduledMonths(Date.parse("2026-12-24T15:59:00Z")).next, null);
  assert.equal(month.scheduledMonths(Date.parse("2026-12-24T16:00:00Z")).next, "2027-01");
  assert.equal(month.isLastDayOfMonth("2028-02-29"), true);
  assert.equal(month.isLastDayOfMonth("2027-02-28"), true);
  assert.equal(month.isLastDayOfMonth("2028-02-28"), false);
});

test("手動同步月份：2020-01 至台北下個月", () => {
  const now = Date.parse("2026-12-31T17:00:00Z"); // 台北 2027-01-01
  month.assertSyncableMonth("2027-02", now);
  month.assertSyncableMonth("2020-01", now);
  for (const bad of ["2027-03", "2019-12", "2026-13", "2026-1", 202612, null]) {
    assert.throws(() => month.assertSyncableMonth(bad, now), e => e.reason === "INVALID_MONTH" && e.code === "invalid-argument");
  }
});

/* ── 暱稱（與前端 nickname.spec.ts 同一組向量） ── */
const NICKNAME_VECTORS = [
  ["星星", "星星"], ["Kevin", "kevin"], ["nova", "nova"], ["33", "33"], ["３３", "33"], ["Ａ", "a"],
  ["𠀋字", "𠀋字"], ["かな", "かな"], ["café", "café"], ["  Nova  ", "nova"], ["a".repeat(20), "a".repeat(20)],
];
const NICKNAME_REJECTS = ["a".repeat(21), "é", "Kevin/33", "a b", "a　b", "😀", "a-b", "İ", "a\nb"];
test("暱稱格式與比對鍵：全形半形同鍵、大小寫同鍵、組合字元與符號拒絕", () => {
  for (const [input, key] of NICKNAME_VECTORS) assert.equal(nicknameKey(input), key, input);
  for (const input of NICKNAME_REJECTS) {
    assert.equal(nicknameKey(input), null, JSON.stringify(input));
    assert.deepEqual(checkNicknameInput(input), { ok: false, error: "INVALID_NICKNAME" });
  }
  assert.deepEqual(checkNicknameInput("   "), { ok: true, display: "", key: null });
  assert.deepEqual(checkNicknameInput(undefined), { ok: true, display: "", key: null });
  assert.deepEqual(checkNicknameInput(5), { ok: false, error: "INVALID_NICKNAME" });
  assert.ok(isActiveUser("") && isActiveUser(null) && !isActiveUser({ seconds: 1 }));
});

/* ── 試算表 ── */
function sheetValues() {
  return [
    ["班表", "", "", "", "", "", ""],
    ["日期", "星期", "oncall", "oncall", "", "", "王小明", "林雅婷", "陳建宏", ""],
    [serial("2026-12-01"), "二", "王小明", "林雅婷", "", "", "早", "中", "休", "早"],
    [serial("2026-12-02"), "三", "陳建宏", "", "", "", "假", "早", "例會"],
    [serial("2026-12-02"), "三", "重複", "", "", "", "早", "早", "早"],
    [serial("2026-11-30"), "一", "不在本月", "", "", "", "早"],
    ["合計", "", "", "", "", "", 3, 2, 1],
  ];
}
test("試算表整月解析：早／中／休／假／例會、On-call、彙總列與他月略過、重複日期提示", () => {
  const parsed = parseRosterValues(sheetValues(), "2026-12");
  assert.equal(parsed.days.size, 2);
  assert.deepEqual(parsed.days.get("2026-12-01"), {
    early: ["王小明"], middle: ["林雅婷"], onCall: ["王小明", "林雅婷"],
    detail: [{ name: "王小明", code: "早" }, { name: "林雅婷", code: "中" }, { name: "陳建宏", code: "休" }],
  });
  assert.deepEqual(parsed.days.get("2026-12-02").onCall, ["陳建宏"]);
  assert.deepEqual(parsed.days.get("2026-12-02").early, ["林雅婷"]);
  assert.equal(parsed.warnings.length, 1);
  assert.match(parsed.warnings[0], /2026-12-02/);
});

test("試算表缺少 oncall 標頭為格式錯誤", () => {
  assert.throws(() => parseRosterValues([["日期", "", "x"]], "2026-12"), e => e.reason === "SHEET_FORMAT_INVALID");
  assert.throws(() => parseRosterValues("bad", "2026-12"), e => e.reason === "SHEET_FORMAT_INVALID");
});

/* ── 日曆 ── */
test("日曆：定時事件以台北日期歸屬、跨午夜只歸開始日、全天事件、cancelled 略過", () => {
  assert.equal(eventDate({ start: { dateTime: "2026-12-10T17:00:00Z" } }), "2026-12-11"); // UTC 12/10，台北 12/11
  assert.equal(eventDate({ start: { dateTime: "2026-12-11T23:00:00+08:00" } }), "2026-12-11");
  assert.equal(eventDate({ start: { date: "2026-12-12" } }), "2026-12-12");
  assert.equal(eventDate({}), null);
  const parsed = parseCalendarEvents([
    { id: "a", summary: "Kevin/33", htmlLink: "https://calendar.google.com/e?a", start: { dateTime: "2026-12-11T22:00:00+08:00" } },
    { id: "b", summary: "Nova", start: { dateTime: "2026-12-11T09:00:00+08:00" } },
    { id: "c", summary: "A/B/C", start: { dateTime: "2026-12-11T09:00:00+08:00" } },
    { id: "d", summary: "X/Y", status: "cancelled", start: { dateTime: "2026-12-11T09:00:00+08:00" } },
    { id: "e", summary: "X/Y", start: { dateTime: "2026-11-30T15:59:00Z" } }, // 台北 11/30
    { id: "f", summary: " Luna / Pine ", htmlLink: "javascript:alert(1)", start: { dateTime: "2026-12-31T23:30:00+08:00" } },
  ], "2026-12");
  assert.deepEqual(parsed.entries.map(e => [e.date, e.members, e.htmlLink ?? null]), [
    ["2026-12-11", ["Kevin", "33"], "https://calendar.google.com/e?a"],
    ["2026-12-11", ["Nova"], null],
    ["2026-12-31", ["Luna", "Pine"], null],
  ]);
  assert.equal(parsed.eventCount, 4);
  assert.deepEqual(parsed.warnings, ["略過 2026-12-11 的事件「A/B/C」：標題不是一至兩人"]);
});

test("日曆標題：一至兩人有效；三人、空白成員與空標題無效，全形斜線不切分", () => {
  assert.deepEqual(splitTitle("Kevin"), ["Kevin"]);
  assert.deepEqual(splitTitle(" Kevin "), ["Kevin"]);
  assert.deepEqual(splitTitle("33/Kevin"), ["33", "Kevin"]);
  assert.deepEqual(splitTitle(" 33 / Kevin "), ["33", "Kevin"]);
  assert.equal(splitTitle("A/B/C"), null);
  assert.equal(splitTitle("Kevin/"), null);
  assert.equal(splitTitle("/Kevin"), null);
  assert.equal(splitTitle("/"), null);
  assert.equal(splitTitle(""), null);
  assert.equal(splitTitle("   "), null);
  // 全形斜線不切：整段視為一個成員，後續暱稱對應時不會對到人，列為未對應
  assert.deepEqual(splitTitle("33／Kevin"), ["33／Kevin"]);
});

/* ── 對應 ── */
const USERS = [
  { uid: "u1", name: "郭凱文", nickname: "Kevin", jobTitle: "Backend Developer", email: "x@example.com", phone: "0912" },
  { uid: "u2", name: "王小明", nickname: "Ming", jobTitle: "Infrastructure" },
  { uid: "u3", name: "林雅婷", jobTitle: "Infrastructure" },
  { uid: "u4", name: "陳建宏", nickname: "Old", exitDate: { seconds: 1 } },
  { uid: "u5", name: "同名", nickname: "Twin1" },
  { uid: "u6", name: "同名", nickname: "Twin2" },
  { uid: "u7", name: "張", nickname: "dup" },
  { uid: "u8", name: "李", nickname: "DUP" },
  { uid: "u9", name: "無職稱", nickname: "Nova" },
  { uid: "u10", name: "怪", nickname: 42 },
];
test("對應：大小寫、離職者排除、重複暱稱與同名兩人都不對應、非字串暱稱略過、無職稱保留 uid", () => {
  const dir = buildDirectory(USERS);
  assert.deepEqual(resolveMember(dir, "kevin"), { nickname: "kevin", uid: "u1", name: "郭凱文", jobTitle: "Backend Developer", userNickname: "Kevin" });
  assert.deepEqual(resolveMember(dir, "nova"), { nickname: "nova", uid: "u9", name: "無職稱", userNickname: "Nova" });
  assert.deepEqual(resolveMember(dir, "Old"), { nickname: "Old" });
  assert.deepEqual(resolveMember(dir, "dup"), { nickname: "dup" });
  assert.deepEqual(resolveMember(dir, "a/b"), { nickname: "a/b" });
  assert.deepEqual(resolveInfraPerson(dir, "王小明"), { name: "王小明", uid: "u2", jobTitle: "Infrastructure", nickname: "Ming" });
  assert.deepEqual(resolveInfraPerson(dir, "林雅婷"), { name: "林雅婷", uid: "u3", jobTitle: "Infrastructure" });
  assert.deepEqual(resolveInfraPerson(dir, "同名"), { name: "同名" });
  assert.deepEqual(resolveInfraPerson(dir, "陳建宏"), { name: "陳建宏" });
  const dupWarning = dir.warnings.find(w => w.includes("dup"));
  assert.ok(dupWarning.includes("u7") && dupWarning.includes("u8") && dupWarning.includes("張") && dupWarning.includes("李"));
  assert.ok(dir.warnings.some(w => w.includes("u10") && w.includes("不是文字")));
});

test("快照鍵白名單：不含 email、電話等額外欄位", () => {
  const dir = buildDirectory(USERS);
  const day = resolveDay(dir, { early: ["郭凱文"], middle: [], onCall: ["王小明"], detail: [{ name: "郭凱文", code: "早" }] },
    [{ date: "2026-12-11", title: "Kevin/33", members: ["Kevin", "33"], sourceEventId: "e1" }], "DM");
  const allowedInfra = ["name", "uid", "jobTitle", "nickname"];
  const allowedMember = ["nickname", "uid", "name", "jobTitle", "userNickname"];
  for (const p of day.infraPeople) assert.ok(Object.keys(p).every(k => allowedInfra.includes(k)), JSON.stringify(p));
  for (const m of day.other[0].resolved) assert.ok(Object.keys(m).every(k => allowedMember.includes(k)), JSON.stringify(m));
  assert.deepEqual(Object.keys(day.other[0]).sort(), ["members", "resolved", "source", "sourceEventId", "title"]);
  assert.deepEqual(unmappedNicknames([day.other, day.other]), ["33"]);
});

/* ── 假日 ── */
test("放假日：true＝上班日（反向）、週末與國定假日放假、週六補班上班、文件缺失 null", () => {
  const workdays = { "2026-12-25": false, "2026-12-26": false, "2026-12-07": true, "2026-12-12": true };
  assert.equal(isDayOff(workdays, "2026-12-25"), true);
  assert.equal(isDayOff(workdays, "2026-12-26"), true);
  assert.equal(isDayOff(workdays, "2026-12-07"), false);
  assert.equal(isDayOff(workdays, "2026-12-12"), false); // 補班週六
  assert.equal(isDayOff(workdays, "2026-12-01"), null);
  assert.equal(isDayOff(null, "2026-12-25"), null);
});

/* ── 內容比對 ── */
test("內容比對：相同跳過、不同覆寫；鍵順序不影響", () => {
  const content = { dateMillis: Date.parse("2026-12-11T00:00:00+08:00"), month: "2026-12", isDayOff: false, infraEarly: ["a"], infraMiddle: [], infraOnCall: [], infraPeople: [{ uid: "u", name: "a" }], infraDayDetail: [], other: [] };
  const stored = dayDocument(content);
  assert.ok(sameDay({ ...stored, infraPeople: [{ name: "a", uid: "u" }] }, content));
  assert.ok(!sameDay({ ...stored, infraEarly: ["b"] }, content));
  assert.ok(!sameDay(undefined, content));
  assert.equal(stableStringify({ b: 1, a: [2, { d: 1, c: undefined }] }), '{"a":[2,{"d":1}],"b":1}');
});

/* ── 來源讀取 ── */
function fakeHttp(handler) {
  const calls = [];
  return { calls, async get(url, params, timeout) { calls.push({ url, params, timeout }); return handler(url, params, calls.length); } };
}
const roomyDeadline = () => new Deadline(Date.now() + 90_000, Date.now);

test("Sheets：工作表不存在回報未就緒；存在時以引號範圍與序號格式讀值", async () => {
  const missing = fakeHttp(() => ({ sheets: [{ properties: { title: "2026/11_班表" } }] }));
  assert.deepEqual(await new SheetSource(missing, "sid").read("2026-12", roomyDeadline()), { ready: false });
  const ok = fakeHttp((url) => url.includes("/values/") ? { values: [[1]] } : { sheets: [{ properties: { title: "2026/12_班表" } }] });
  assert.deepEqual(await new SheetSource(ok, "sid").read("2026-12", roomyDeadline()), { ready: true, values: [[1]] });
  assert.ok(ok.calls[1].url.endsWith(encodeURIComponent("'2026/12_班表'")));
  assert.deepEqual(ok.calls[1].params, { valueRenderOption: "UNFORMATTED_VALUE", dateTimeRenderOption: "SERIAL_NUMBER" });
  assert.deepEqual(ok.calls[0].params, { fields: "sheets.properties.title" });
  assert.equal(ok.calls[0].timeout, 15_000);
});

test("Sheets 錯誤對應：存在工作表但 values.get 400 為來源錯誤；403／404／429／逾時", async () => {
  const cases = [[400, "SHEET_UNAVAILABLE"], [403, "SHEET_NOT_SHARED"], [404, "SHEET_UNAVAILABLE"], [429, "SHEET_UNAVAILABLE"]];
  for (const [status, reason] of cases) {
    const h = fakeHttp((url) => { if (url.includes("/values/")) throw new SourceHttpError(status); return { sheets: [{ properties: { title: "2026/12_班表" } }] }; });
    await assert.rejects(new SheetSource(h, "sid").read("2026-12", roomyDeadline()), e => e.reason === reason);
  }
  const meta403 = fakeHttp(() => { throw new SourceHttpError(403); });
  await assert.rejects(new SheetSource(meta403, "sid").read("2026-12", roomyDeadline()), e => e.reason === "SHEET_NOT_SHARED");
  const slow = fakeHttp(() => { throw Object.assign(new Error("x"), { name: "AbortError" }); });
  await assert.rejects(new SheetSource(slow, "sid").read("2026-12", roomyDeadline()), e => e.reason === "SHEET_TIMEOUT");
});

test("Calendar：翻頁合併、參數正確；第 10 頁仍有下一頁放棄；403 未授權", async () => {
  const pages = fakeHttp((url, params, n) => ({ items: [{ id: String(n) }], ...(n < 3 ? { nextPageToken: `p${n}` } : {}) }));
  const events = await new CalendarSource(pages, "cal@group").list("2026-12", roomyDeadline());
  assert.deepEqual(events.map(e => e.id), ["1", "2", "3"]);
  assert.equal(pages.calls[1].params.pageToken, "p1");
  assert.equal(pages.calls[0].params.singleEvents, "true");
  assert.equal(pages.calls[0].params.timeMin, "2026-11-30T16:00:00.000Z");
  assert.ok(pages.calls[0].url.includes(encodeURIComponent("cal@group")));
  const endless = fakeHttp((u, p, n) => ({ items: [], nextPageToken: `p${n}` }));
  await assert.rejects(new CalendarSource(endless, "c").list("2026-12", roomyDeadline()), e => e.reason === "CALENDAR_TOO_MANY_PAGES");
  assert.equal(endless.calls.length, 10);
  const denied = fakeHttp(() => { throw new SourceHttpError(403); });
  await assert.rejects(new CalendarSource(denied, "c").list("2026-12", roomyDeadline()), e => e.reason === "CALENDAR_NOT_SHARED" && e.code === "failed-precondition");
  const midway = fakeHttp((u, p, n) => { if (n === 2) throw new SourceHttpError(503); return { items: [{}], nextPageToken: "x" }; });
  await assert.rejects(new CalendarSource(midway, "c").list("2026-12", roomyDeadline()), e => e.reason === "CALENDAR_UNAVAILABLE");
});

test("時間預算：每次外呼取 15 秒與剩餘時間較小值，用完即逾時", () => {
  let now = 0;
  const deadline = new Deadline(90_000, () => now);
  assert.equal(deadline.callTimeout("X"), 15_000);
  now = 80_000;
  assert.equal(deadline.callTimeout("X"), 10_000);
  now = 90_000;
  assert.throws(() => deadline.callTimeout("CALENDAR_TIMEOUT"), e => e.reason === "CALENDAR_TIMEOUT");
});

/* ── 服務流程（假 store） ── */
function fakeStore(overrides = {}) {
  const calls = { acquire: [], commit: [], finish: [] };
  return {
    calls,
    async acquire(m, actor, now) { calls.acquire.push({ m, actor, now }); return { month: m, runId: `run-${m}`, actor }; },
    async loadUsers() { return USERS; },
    async loadWorkdays() { return null; },
    async commit(lock, days, state) { calls.commit.push({ lock, days, state }); return { added: days.length, updated: 0 }; },
    async finish(lock, result) { calls.finish.push({ lock, result }); return "ok"; },
    ...overrides,
  };
}
const goodEvents = [{ id: "e1", summary: "Kevin/33", start: { dateTime: "2026-12-11T09:00:00+08:00" } }];
function deps(store, { sheet, events, now = Date.parse("2026-12-11T01:00:00Z") } = {}) {
  return {
    store,
    sheet: { read: async () => sheet ?? { ready: true, values: sheetValues() }, sourceUrl: () => "https://docs.google.com/spreadsheets/d/sid/edit" },
    calendar: { list: async () => events ?? goodEvents },
    calendarId: "cal",
    now: () => now,
    log: silent,
  };
}

test("同步成功：每天一份文件、未對應清單、假日缺失提示、提交成功狀態", async () => {
  const store = fakeStore();
  const result = await runMonthlySync(deps(store), "2026-12", "admin-uid", "manual");
  assert.equal(result.result, "synced");
  assert.equal(result.added, 31);
  assert.deepEqual(result.unmappedNicknames, ["33"]);
  const { days, state } = store.calls.commit[0];
  assert.equal(days.length, 31);
  assert.equal(state.holidayCalendarAvailable, false);
  assert.equal(state.syncedBy, "admin-uid");
  const dec11 = days.find(d => d.dateMillis === Date.parse("2026-12-11T00:00:00+08:00"));
  assert.equal(dec11.other[0].title, "Kevin/33");
  assert.equal(dec11.isDayOff, null);
  assert.deepEqual(days[0].infraOnCall, ["王小明", "林雅婷"]);
  assert.equal(store.calls.finish.length, 0);
});

test("空結果保護與來源未就緒表格：只有 next 模式略過", async () => {
  const empty = { ready: true, values: [["", "", "oncall"]] };
  const table = [
    ["next", { sheet: { ready: false } }, "skipped"],
    ["next", { events: [] }, "skipped"],
    ["next", { sheet: empty }, "SOURCE_EMPTY"],
    ["manual", { sheet: { ready: false } }, "SOURCE_EMPTY"],
    ["manual", { events: [] }, "SOURCE_EMPTY"],
    ["current", { sheet: { ready: false } }, "SOURCE_EMPTY"],
    ["current", { events: [] }, "SOURCE_EMPTY"],
    ["current", { sheet: empty }, "SOURCE_EMPTY"],
  ];
  for (const [mode, input, expected] of table) {
    const store = fakeStore();
    if (expected === "skipped") {
      assert.deepEqual(await runMonthlySync(deps(store, input), "2026-12", "schedule", mode), { result: "skipped" });
      assert.deepEqual(store.calls.finish[0].result, { ok: true, skipped: "SOURCE_NOT_READY" });
    } else {
      await assert.rejects(runMonthlySync(deps(store, input), "2026-12", "schedule", mode), e => e.reason === expected);
      assert.deepEqual(store.calls.finish[0].result, { ok: false, errorCode: expected });
    }
    assert.equal(store.calls.commit.length, 0, `${mode} ${expected}`);
  }
});

test("來源錯誤：整月不寫，只記錯誤代碼並釋放鎖；收尾發現換手回傳 SYNC_SUPERSEDED", async () => {
  const store = fakeStore();
  const d = deps(store);
  d.calendar.list = async () => { throw new DutyError("failed-precondition", "CALENDAR_NOT_SHARED"); };
  await assert.rejects(runMonthlySync(d, "2026-12", "u", "manual"), e => e.reason === "CALENDAR_NOT_SHARED");
  assert.deepEqual(store.calls.finish[0].result, { ok: false, errorCode: "CALENDAR_NOT_SHARED" });
  assert.equal(store.calls.commit.length, 0);

  const lost = fakeStore({ async finish() { return "superseded"; } });
  const d2 = deps(lost);
  d2.sheet.read = async () => { throw new DutyError("unavailable", "SHEET_UNAVAILABLE"); };
  await assert.rejects(runMonthlySync(d2, "2026-12", "u", "manual"), e => e.code === "aborted" && e.reason === "SYNC_SUPERSEDED");

  const stolen = fakeStore({ async commit() { return "superseded"; } });
  await assert.rejects(runMonthlySync(deps(stolen), "2026-12", "u", "manual"), e => e.code === "aborted" && e.reason === "SYNC_SUPERSEDED");
  assert.equal(stolen.calls.finish.length, 0);
});

test("排程：一般日只同步當月；月底加下月；下月失敗不丟錯；當月失敗才丟錯；撞鎖不丟錯", async () => {
  const normal = fakeStore();
  const r1 = await runScheduledSync(deps(normal, { now: Date.parse("2026-12-10T16:05:00Z") }));
  assert.deepEqual(r1, { current: "2026-12", next: null, results: { "2026-12": "synced" } });
  assert.equal(normal.calls.acquire[0].actor, "schedule");

  const monthEnd = fakeStore();
  const d = deps(monthEnd, { now: Date.parse("2026-12-30T16:05:00Z") });
  d.sheet.read = async (m) => m === "2027-01" ? { ready: false } : { ready: true, values: sheetValues() };
  const r2 = await runScheduledSync(d);
  assert.deepEqual(r2.results, { "2026-12": "synced", "2027-01": "skipped" });

  const nextFails = fakeStore();
  const d3 = deps(nextFails, { now: Date.parse("2026-12-30T16:05:00Z") });
  d3.calendar.list = async (m) => { if (m === "2027-01") throw new DutyError("unavailable", "CALENDAR_UNAVAILABLE"); return goodEvents; };
  assert.equal((await runScheduledSync(d3)).results["2027-01"], "failed");

  const currentFails = fakeStore();
  const d4 = deps(currentFails, { now: Date.parse("2026-12-30T16:05:00Z") });
  d4.calendar.list = async (m) => { if (m === "2026-12") throw new DutyError("unavailable", "CALENDAR_UNAVAILABLE"); return []; };
  await assert.rejects(runScheduledSync(d4), e => e.reason === "CALENDAR_UNAVAILABLE");
  assert.equal(currentFails.calls.acquire.length, 2, "當月失敗仍嘗試下月預同步");

  const locked = fakeStore({ async acquire() { throw new DutyError("failed-precondition", "SYNC_IN_PROGRESS"); } });
  assert.deepEqual((await runScheduledSync(deps(locked))).results, { "2026-12": "inProgress" });
});

test("buildMonth：重複暱稱與同名提示進入 warnings", () => {
  const built = buildMonth({ month: "2026-12", sheetValues: [["", "", "oncall", "", "", "", "同名"], [serial("2026-12-01"), "", "同名", "", "", "", "早"]],
    events: [{ id: "1", summary: "dup/Kevin", start: { date: "2026-12-01" } }], users: USERS, workdays: null });
  assert.ok(built.warnings.some(w => w.includes("同名") && w.includes("u5") && w.includes("u6")));
  assert.ok(built.warnings.some(w => w.includes("dup")));
  assert.deepEqual(built.unmappedNicknames, ["dup"]);
});

test("buildMonth：單一暱稱事件照常對應，未對應時列入 unmappedNicknames", () => {
  const built = buildMonth({ month: "2026-12", sheetValues: sheetValues(),
    events: [
      { id: "s1", summary: "Kevin", start: { date: "2026-12-01" } },
      { id: "s2", summary: "Ghost", start: { date: "2026-12-02" } },
    ], users: USERS, workdays: null });
  const [dec1, dec2] = built.days;
  assert.deepEqual(dec1.other.map(o => [o.title, o.members, o.resolved.map(r => r.uid ?? null)]), [["Kevin", ["Kevin"], ["u1"]]]);
  assert.deepEqual(dec2.other.map(o => [o.title, o.members, o.resolved.map(r => r.uid ?? null)]), [["Ghost", ["Ghost"], [null]]]);
  assert.deepEqual(built.unmappedNicknames, ["Ghost"]);
  assert.ok(!built.warnings.some(w => w.includes("標題")));
});

/* ── 暱稱 callable 輸入 ── */
test("基本資料輸入白名單與格式：拒絕多餘欄位、暱稱含斜線／空白、Telegram 格式", () => {
  const base = { uid: "u1", name: " 王 ", phone: "", birthday: null, telegramUsername: "@ming_01", remoteWorkEligibility: "N/A", remoteWorkRecommender: [], nickname: " Ming " };
  assert.deepEqual(parseProfileInput(base), { ...base, name: "王", telegramUsername: "ming_01", nickname: "Ming" });
  assert.throws(() => parseProfileInput({ ...base, role: "admin" }), e => e.reason === "INVALID_INPUT");
  assert.throws(() => parseProfileInput({ ...base, nickname: "Kevin/33" }), e => e.reason === "INVALID_NICKNAME");
  assert.throws(() => parseProfileInput({ ...base, nickname: "a b" }), e => e.reason === "INVALID_NICKNAME");
  assert.throws(() => parseProfileInput({ ...base, telegramUsername: "ab" }), e => e.reason === "INVALID_INPUT");
  assert.throws(() => parseProfileInput({ ...base, name: "  " }), e => e.reason === "INVALID_INPUT");
  assert.throws(() => parseProfileInput({ ...base, uid: "../x" }), e => e.reason === "INVALID_INPUT");
  assert.equal(parseProfileInput({ ...base, nickname: "" }).nickname, "");
  assert.throws(() => parseAdvancedInput({ uid: "u1", role: "root" }), e => e.reason === "INVALID_INPUT");
  assert.deepEqual(parseAdvancedInput({ uid: "u1", role: "user", jobTitle: " BE ", jobRank: "", startDate: 1, exitDate: null }),
    { uid: "u1", role: "user", jobTitle: "BE", jobRank: "", startDate: 1, exitDate: null });
});

/* ── trigger adapter ── */
test("callable：未登入、非管理員、月份錯誤；回傳只含四個鍵；錯誤帶 reason 不帶原文", async () => {
  const allow = async () => {};
  const handler = http.createSyncHandler(() => deps(fakeStore()), allow);
  const out = await handler({ auth: { uid: "admin" }, data: { month: "2026-12" } });
  assert.deepEqual(Object.keys(out).sort(), ["added", "unmappedNicknames", "updated", "warnings"]);

  const realAuth = http.createSyncHandler(() => deps(fakeStore()));
  await assert.rejects(realAuth({ auth: undefined, data: { month: "2026-12" } }), e => e.code === "unauthenticated");
  const deny = http.createSyncHandler(() => deps(fakeStore()), async () => { throw new DutyError("permission-denied", "PERMISSION_DENIED"); });
  await assert.rejects(deny({ auth: { uid: "u" }, data: { month: "2026-12" } }), e => e.code === "permission-denied");
  for (const data of [{ month: "2027-02" }, { month: "2026/12" }, { month: "2026-12", extra: 1 }, null]) {
    await assert.rejects(handler({ auth: { uid: "admin" }, data }), e => e.code === "invalid-argument" && e.details.reason === "INVALID_MONTH");
  }
  const boom = http.createSyncHandler(() => { throw new Error("secret-token-in-message"); }, allow);
  await assert.rejects(boom({ auth: { uid: "admin" }, data: { month: "2026-12" } }), e => e.code === "internal" && !e.message.includes("secret"));
});

test("CORS 只允許本專案 Hosting 網域，Emulator 另允許本機；非預期錯誤記 log 但不回傳原文", () => {
  const prod = http.dutyCallableOrigins("noahxdm-eip", false);
  assert.deepEqual(prod, ["https://noahxdm-eip.web.app", "https://noahxdm-eip.firebaseapp.com"]);
  const local = http.dutyCallableOrigins("demo-x", true);
  const allowed = origin => local.some(o => (typeof o === "string" ? o === origin : o.test(origin)));
  assert.ok(allowed("http://localhost:4200") && allowed("http://127.0.0.1:5000"));
  assert.ok(!allowed("https://evil.example") && !allowed("http://localhost.evil.example"));

  const logged = [];
  const err = http.toHttpsError(new Error("secret-token-in-message"), { error: (msg, data) => logged.push({ msg, data }) });
  assert.equal(err.code, "internal");
  assert.ok(!err.message.includes("secret"));
  assert.equal(logged.length, 1);
  assert.match(logged[0].data.error.message, /secret-token-in-message/);
  const known = http.toHttpsError(new DutyError("permission-denied", "PERMISSION_DENIED", "x"), { error: () => assert.fail("不應記錄預期錯誤") });
  assert.equal(known.details.reason, "PERMISSION_DENIED");
});

test("部署設定：asia-east1、callable 150 秒、排程 00:05 台北、重試 2 次退避 420 秒、專用執行帳號", () => {
  const sync = http.syncMonthlyDuty.__endpoint;
  assert.deepEqual(sync.region, ["asia-east1"]);
  assert.equal(sync.timeoutSeconds, 150);
  assert.equal(sync.serviceAccountEmail, http.DUTY_RUNTIME_SERVICE_ACCOUNT);
  assert.ok(sync.callableTrigger);
  const daily = http.syncMonthlyDutyDaily.__endpoint;
  assert.equal(daily.scheduleTrigger.schedule, "5 0 * * *");
  assert.equal(daily.scheduleTrigger.timeZone, "Asia/Taipei");
  assert.equal(daily.scheduleTrigger.retryConfig.retryCount, 2);
  assert.equal(daily.scheduleTrigger.retryConfig.minBackoffSeconds, 420);
  assert.equal(daily.timeoutSeconds, 300);
  assert.equal(daily.serviceAccountEmail, http.DUTY_RUNTIME_SERVICE_ACCOUNT);
  // 排程 job 的 OIDC 帳號直接取用此值，部署時必須是完整 email。
  assert.equal(http.dutyRuntimeServiceAccount("noahxdm-eip"), "duty-roster-sync@noahxdm-eip.iam.gserviceaccount.com");
  assert.equal(http.DUTY_RUNTIME_SERVICE_ACCOUNT, `duty-roster-sync@${process.env.GCLOUD_PROJECT}.iam.gserviceaccount.com`);
  // 取不到專案 ID 時不可退回簡寫，部署須在分析階段失敗。
  assert.throws(() => http.dutyRuntimeServiceAccount(""), /專案 ID/);
  assert.throws(() => http.dutyRuntimeServiceAccount("Bad Project"), /專案 ID/);
  assert.equal(http.deploymentProjectId({ FIREBASE_CONFIG: JSON.stringify({ projectId: "noahxdm-eip" }) }), "noahxdm-eip");
  assert.equal(http.deploymentProjectId({ GCLOUD_PROJECT: "a-project", FIREBASE_CONFIG: "{}" }), "a-project");
  assert.equal(http.deploymentProjectId({ FIREBASE_CONFIG: "not json" }), undefined);
  assert.equal(http.deploymentProjectId({}), undefined);
  for (const fn of [http.updateUserProfile, http.updateUserAdvancedProfile, http.deleteUserProfile]) {
    assert.ok(fn.__endpoint.callableTrigger);
    assert.equal(fn.__endpoint.serviceAccountEmail, http.DUTY_RUNTIME_SERVICE_ACCOUNT);
  }
});

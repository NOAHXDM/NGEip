const test = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { initializeApp, deleteApp } = require("firebase-admin/app");
const { getFirestore, Timestamp } = require("firebase-admin/firestore");
const { initializeTestEnvironment, assertFails } = require("@firebase/rules-unit-testing");
const { doc, setDoc, getDoc, getDocs, collection, deleteDoc } = require("firebase/firestore");
const { FirestoreDutyStore } = require("../functions/lib/duty-roster/store.js");
const { runMonthlySync } = require("../functions/lib/duty-roster/service.js");
const { SCHEDULE_ACTOR } = require("../functions/lib/duty-roster/model.js");
const { daysOfMonth } = require("../functions/lib/duty-roster/month.js");
const { FirestoreNotifyStore } = require("../functions/lib/duty-notify/store.js");
const { runDailyNotice } = require("../functions/lib/duty-notify/service.js");
const { rasterize } = require("../functions/lib/duty-notify/rasterize.js");
const { TelegramError } = require("../functions/lib/shared/telegram.js");
process.env.GCLOUD_PROJECT ??= "demo-duty-roster";
const { createNotifyHandler } = require("../functions/lib/duty-notify/http.js");

// 016 值班 Telegram 通知：Firestore Emulator＋015 真實同步流程（假來源）＋假 Telegram＋可控時鐘。
if (!process.env.FIRESTORE_EMULATOR_HOST || !process.env.FIRESTORE_EMULATOR_HOST.startsWith("127.0.0.1:")) {
  throw new Error("只允許本機 Firestore Emulator");
}
const projectId = "demo-duty-roster";
let app, db, env;
test.before(async () => {
  app = initializeApp({ projectId }, "duty-notify");
  db = getFirestore(app);
  env = await initializeTestEnvironment({ projectId, firestore: { rules: readFileSync("firestore.rules", "utf8") } });
});
test.after(async () => { await env.cleanup(); await deleteApp(app); });
test.beforeEach(async () => { await env.clearFirestore(); await seedUsers(); });

const silent = { info() {}, warn() {}, error() {} };
const serial = date => Math.round((Date.parse(`${date}T00:00:00Z`) - Date.UTC(1899, 11, 30)) / 86_400_000);
const at = taipei => Date.parse(`${taipei}T09:00:00+08:00`);

async function seedUsers() {
  const users = {
    admin: { name: "管理員", role: "admin" },
    amy: { name: "王美玲", role: "user", nickname: "Amy", jobTitle: "Quality Assurance" },
    ben: { name: "鄭柏翰", role: "user", nickname: "Ben", jobTitle: "Quality Assurance" },
    joy: { name: "何佳穎", role: "user", nickname: "Joy", jobTitle: "Project Manager" },
    kevin: { name: "郭凱文", role: "user", nickname: "Kevin", jobTitle: "Backend Developer" },
    ming: { name: "王小明", role: "user", nickname: "Ming", jobTitle: "Infrastructure" },
  };
  for (const [uid, data] of Object.entries(users)) await db.doc(`users/${uid}`).set(data);
}

/**
 * 可變的假來源：roster[month] = { ready, titles(date) → 日曆標題陣列 }。
 * 試算表每天固定王小明 on-call；日曆標題決定 QA／PM 名單。
 */
function world() {
  const roster = {};
  const photos = [];
  let failTelegramFor = null;
  let clock = 0;
  const source = month => roster[month] ?? { ready: false };
  const syncDeps = {
    store: new FirestoreDutyStore(db),
    sheet: {
      read: async month => {
        const r = source(month);
        if (!r.ready) return { ready: false };
        const values = [["日期", "", "oncall", "", "", "", "王小明"]];
        for (const date of daysOfMonth(month)) values.push([serial(date), "", "王小明", "", "", "", "早"]);
        return { ready: true, values };
      },
      sourceUrl: () => "https://docs.google.com/spreadsheets/d/sid/edit",
    },
    calendar: {
      list: async month => {
        const r = source(month);
        if (!r.ready) return [];
        return daysOfMonth(month).flatMap(date => r.titles(date).map((summary, i) => ({
          id: `${date}-${i}`, summary, htmlLink: "https://calendar.google.com/x", start: { dateTime: `${date}T09:00:00+08:00` },
        })));
      },
    },
    calendarId: "cal",
    now: () => clock,
    log: silent,
  };
  const deps = {
    sync: (month, mode) => runMonthlySync(syncDeps, month, SCHEDULE_ACTOR, mode),
    store: new FirestoreNotifyStore(db),
    rasterize: svg => rasterize(svg),
    telegram: () => ({
      sendPhoto: async (png, caption) => {
        const month = caption.match(/(\d{4}) 年 (\d+) 月/);
        const key = `${month[1]}-${month[2].padStart(2, "0")}`;
        if (failTelegramFor === key) throw new TelegramError("TELEGRAM_TIMEOUT");
        photos.push({ month: key, caption, size: png.length });
        return photos.length;
      },
    }),
    jobTitles: ["Quality Assurance", "Project Manager"],
    now: () => clock,
    log: silent,
  };
  return {
    roster, photos, deps, syncDeps,
    setClock: t => { clock = t; },
    failTelegram: month => { failTelegramFor = month; },
    run: async taipeiDay => { clock = at(taipeiDay); return runDailyNotice(deps); },
    manualSync: async (month, taipeiTime) => { clock = Date.parse(`${taipeiTime}+08:00`); return runMonthlySync(syncDeps, month, "admin", "manual"); },
  };
}
const base = () => ["Amy/Kevin", "Joy"];
const state = async month => (await db.doc(`dutyNotifyState/${month}`).get()).data();

test("Rules：前端讀寫 dutyNotifyState 一律拒絕（含管理員）", async () => {
  await db.doc("dutyNotifyState/2027-01").set({ month: "2027-01", sendCount: 1 });
  for (const ctx of [env.unauthenticatedContext(), env.authenticatedContext("amy"), env.authenticatedContext("admin")]) {
    const fs = ctx.firestore();
    await assertFails(getDoc(doc(fs, "dutyNotifyState/2027-01")));
    await assertFails(getDocs(collection(fs, "dutyNotifyState")));
    await assertFails(setDoc(doc(fs, "dutyNotifyState/2027-02"), { month: "2027-02" }));
    await assertFails(deleteDoc(doc(fs, "dutyNotifyState/2027-01")));
  }
});

test("AC-05／06：12/31 下月來源未建立不發送並留紀錄；1/1 補齊後以首次格式送出整月", async () => {
  const w = world();
  w.roster["2026-12"] = { ready: true, titles: base };
  const day1 = await w.run("2026-12-31");
  assert.deepEqual(day1.map(o => [o.month, o.result, o.errorCode]), [["2027-01", "notReady", "SOURCE_NOT_READY"], ["2026-12", "sent", undefined]]);
  assert.deepEqual((await state("2027-01")).lastAttempt.result, "notReady");
  assert.equal((await state("2027-01")).sentAt, undefined);
  assert.equal(w.photos.filter(p => p.month === "2027-01").length, 0);

  w.roster["2027-01"] = { ready: true, titles: base };
  const day2 = await w.run("2027-01-01");
  assert.deepEqual(day2.map(o => [o.month, o.result, o.kind]), [["2027-01", "sent", "initial"]]);
  const sent = w.photos.find(p => p.month === "2027-01");
  assert.equal(sent.caption, "2027 年 1 月 On-call 班表");
  assert.ok(sent.size > 1000);
  const doc1 = await state("2027-01");
  assert.ok(doc1.sentAt instanceof Timestamp);
  assert.equal(doc1.sendCount, 1);
  assert.equal(Object.keys(doc1.sentDays).length, 31);
  assert.deepEqual(doc1.lastAttempt.result, "sent");
  assert.equal(doc1.lastAttempt.errorCode, undefined, "成功後不殘留上次 errorCode");
  // 同步者為排程、日文件已寫入。
  assert.equal((await db.doc("dutySyncState/2027-01").get()).get("syncedBy"), "schedule");
});

test("AC-07：12/31 管理員正在同步 1 月，記 SYNC_BUSY 不拋錯；1/1 送出首次通知", async () => {
  const w = world();
  w.roster["2026-12"] = { ready: true, titles: base };
  w.roster["2027-01"] = { ready: true, titles: base };
  await db.doc("dutySyncLocks/2027-01").set({ runId: "other", actor: "admin", expiresAt: Timestamp.fromMillis(at("2026-12-31") + 60_000) });
  const day1 = await w.run("2026-12-31");
  assert.deepEqual(day1[0], { month: "2027-01", result: "notReady", errorCode: "SYNC_BUSY", unlistedCount: undefined });
  const day2 = await w.run("2027-01-01");
  assert.deepEqual(day2.map(o => [o.result, o.kind]), [["sent", "initial"]]);
});

test("AC-10／11／12／15：手動同步不發送；下次 09:00 只送一次更新；非指定職能異動不送", async () => {
  const w = world();
  w.roster["2027-01"] = { ready: true, titles: base };
  await w.run("2027-01-01");
  assert.equal(w.photos.length, 1);

  // 只改非指定職能：不發送。
  w.roster["2027-01"] = { ready: true, titles: date => date === "2027-01-05" ? ["Amy", "Joy"] : base() };
  await w.manualSync("2027-01", "2027-01-01T14:00:00");
  assert.equal(w.photos.length, 1, "手動同步不觸發通知");
  assert.deepEqual((await w.run("2027-01-02")).map(o => o.result), ["noChange"]);

  // 修改 1/5 的 QA，管理員連按兩次同步。
  w.roster["2027-01"] = { ready: true, titles: date => date === "2027-01-05" ? ["Ben", "Joy"] : base() };
  await w.manualSync("2027-01", "2027-01-02T14:00:00");
  await w.manualSync("2027-01", "2027-01-02T14:01:00");
  assert.equal(w.photos.length, 1);
  assert.deepEqual((await w.run("2027-01-03")).map(o => [o.result, o.kind]), [["sent", "update"]]);
  assert.equal(w.photos[1].caption, "【更新】2027 年 1 月 On-call 班表\n異動：1/5");
  assert.deepEqual((await w.run("2027-01-04")).map(o => o.result), ["noChange"]);
  assert.equal((await state("2027-01")).sendCount, 2);
});

test("AC-13／14／16：修改過去日子不送；A→B→A 送恢復更新；09:00 前改回不送", async () => {
  const w = world();
  w.roster["2027-01"] = { ready: true, titles: base };
  await w.run("2027-01-01");
  // 1/10 修改 1/3（已過去）：不送。
  w.roster["2027-01"] = { ready: true, titles: date => date === "2027-01-03" ? ["Ben"] : base() };
  assert.deepEqual((await w.run("2027-01-10")).map(o => o.result), ["noChange"]);
  // A → B：送更新。
  w.roster["2027-01"] = { ready: true, titles: date => date === "2027-01-15" ? ["Ben"] : base() };
  assert.deepEqual((await w.run("2027-01-11")).map(o => o.kind), ["update"]);
  // B → A：群組最後收到 B，送恢復 A。
  w.roster["2027-01"] = { ready: true, titles: base };
  assert.deepEqual((await w.run("2027-01-12")).map(o => o.kind), ["update"]);
  assert.equal(w.photos.at(-1).caption, "【更新】2027 年 1 月 On-call 班表\n異動：1/15");
  // 改成 B 後在 09:00 前改回 A：不送。
  w.roster["2027-01"] = { ready: true, titles: date => date === "2027-01-20" ? ["Ben"] : base() };
  await w.manualSync("2027-01", "2027-01-12T15:00:00");
  w.roster["2027-01"] = { ready: true, titles: base };
  assert.deepEqual((await w.run("2027-01-13")).map(o => o.result), ["noChange"]);
  assert.equal(w.photos.length, 3);
});

test("AC-17／28：1/31 兩個月份獨立（2 月逾時、1 月更新成功）；2/1 只補送 2 月，1 月不再發送", async () => {
  const w = world();
  w.roster["2027-01"] = { ready: true, titles: base };
  w.roster["2027-02"] = { ready: true, titles: base };
  await w.run("2027-01-01");
  w.roster["2027-01"] = { ready: true, titles: date => date === "2027-01-31" ? ["Ben"] : base() };
  w.failTelegram("2027-02");
  const day31 = await w.run("2027-01-31");
  assert.deepEqual(day31.map(o => [o.month, o.result, o.kind, o.errorCode]), [
    ["2027-02", "failed", "initial", "TELEGRAM_TIMEOUT"], ["2027-01", "sent", "update", undefined],
  ]);
  assert.equal((await state("2027-02")).lastAttempt.errorCode, "TELEGRAM_TIMEOUT");
  w.failTelegram(null);
  w.roster["2027-01"] = { ready: true, titles: () => ["Ben"] }; // 2/1 之後修改 1 月：不送
  const feb1 = await w.run("2027-02-01");
  assert.deepEqual(feb1.map(o => [o.month, o.result, o.kind]), [["2027-02", "sent", "initial"]]);
  assert.equal(w.photos.at(-1).caption, "2027 年 2 月 On-call 班表");
  assert.equal((await state("2027-02")).lastAttempt.errorCode, undefined);
  assert.equal((await state("2027-01")).sendCount, 2);
});

test("AC-22／23：空名單且職能皆可辨識仍送；有未辨識人員則不送並記人數，保留上次 sentDays", async () => {
  const w = world();
  w.roster["2027-01"] = { ready: true, titles: () => ["Kevin"] };
  assert.deepEqual((await w.run("2027-01-01")).map(o => o.result), ["sent"]);
  const sentDays = (await state("2027-01")).sentDays;
  w.roster["2027-01"] = { ready: true, titles: () => ["海棠"] };
  const outcome = await w.run("2027-01-02");
  assert.deepEqual(outcome.map(o => [o.result, o.errorCode, o.unlistedCount]), [["notReady", "UNRESOLVED_EMPTY", 31]]);
  const doc1 = await state("2027-01");
  assert.deepEqual(doc1.sentDays, sentDays);
  assert.equal(doc1.lastAttempt.unlistedCount, 31);
  assert.equal(w.photos.length, 1);
});

test("AC-29：開關關閉時只寫 log，不同步、不發送、不寫 dutyNotifyState；開啟後送出當月首次通知（過去日子淡化）", async () => {
  const w = world();
  w.roster["2026-12"] = { ready: true, titles: base };
  let built = 0;
  await createNotifyHandler(() => { built++; return w.deps; }, () => false, silent)();
  assert.equal(built, 0);
  assert.equal((await db.collection("dutyNotifyState").get()).size, 0);
  assert.equal((await db.collection("dutyRosterDays").get()).size, 0);
  w.setClock(at("2026-12-16"));
  await createNotifyHandler(() => w.deps, () => true, silent)();
  assert.equal(w.photos.length, 1);
  assert.equal(w.photos[0].caption, "2026 年 12 月 On-call 班表");
});

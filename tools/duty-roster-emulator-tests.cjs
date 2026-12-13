const test = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { initializeApp, deleteApp } = require("firebase-admin/app");
const { getFirestore, Timestamp } = require("firebase-admin/firestore");
const { initializeTestEnvironment, assertFails, assertSucceeds } = require("@firebase/rules-unit-testing");
const { doc, setDoc, getDoc, getDocs, updateDoc, deleteDoc, collection, query, where, deleteField, Timestamp: ClientTimestamp } = require("firebase/firestore");
const { FirestoreDutyStore, LOCK_LEASE_MS } = require("../functions/lib/duty-roster/store.js");
const { runMonthlySync, runScheduledSync } = require("../functions/lib/duty-roster/service.js");
const { NicknameStore, reconcileNicknameClaims } = require("../functions/lib/duty-roster/profile.js");
const { DutyError } = require("../functions/lib/duty-roster/model.js");
const http = require("../functions/lib/duty-roster/http.js");

// 015 每月值班：Firestore Emulator 上的 Rules 矩陣、同步交易與暱稱交易。
// callable adapter 直接以假 auth 呼叫 handler（等價於 Functions Emulator 的受控整合測試）。
if (!process.env.FIRESTORE_EMULATOR_HOST || !process.env.FIRESTORE_EMULATOR_HOST.startsWith("127.0.0.1:")) {
  throw new Error("只允許本機 Firestore Emulator");
}
const projectId = "demo-duty-roster";
let app, db, env;
test.before(async () => {
  app = initializeApp({ projectId });
  db = getFirestore(app);
  env = await initializeTestEnvironment({ projectId, firestore: { rules: readFileSync("firestore.rules", "utf8") } });
});
test.after(async () => { await env.cleanup(); await deleteApp(app); });
test.beforeEach(async () => { await env.clearFirestore(); });

const silent = { info() {}, warn() {}, error() {} };
const serial = date => Math.round((Date.parse(`${date}T00:00:00Z`) - Date.UTC(1899, 11, 30)) / 86_400_000);
const NOW = Date.parse("2026-12-11T01:00:00Z");

async function seedUsers(extra = {}) {
  const users = {
    admin: { name: "管理員", role: "admin", email: "admin@example.com" },
    kevin: { name: "郭凱文", role: "user", nickname: "Kevin", jobTitle: "Backend Developer", email: "kevin@example.com", phone: "0912" },
    ming: { name: "王小明", role: "user", nickname: "Ming", jobTitle: "Infrastructure" },
    tina: { name: "林雅婷", role: "user", jobTitle: "Infrastructure" },
    ...extra,
  };
  for (const [uid, data] of Object.entries(users)) await db.doc(`users/${uid}`).set(data);
  return users;
}

function sheetValues(rows = 31) {
  const values = [["日期", "", "oncall", "oncall", "", "", "王小明", "林雅婷"]];
  for (let d = 1; d <= rows; d++) values.push([serial(`2026-12-${String(d).padStart(2, "0")}`), "", "王小明", "林雅婷", "", "", "早", "中"]);
  return values;
}
function events(days = [11]) {
  return days.map(d => ({ id: `e${d}`, summary: "Kevin/33", htmlLink: "https://calendar.google.com/x", start: { dateTime: `2026-12-${String(d).padStart(2, "0")}T09:00:00+08:00` } }));
}
function deps(overrides = {}) {
  return {
    store: new FirestoreDutyStore(db),
    sheet: { read: async () => ({ ready: true, values: sheetValues() }), sourceUrl: () => "https://docs.google.com/spreadsheets/d/sid/edit" },
    calendar: { list: async () => events() },
    calendarId: "cal",
    now: () => NOW,
    log: silent,
    ...overrides,
  };
}
const ctx = uid => env.authenticatedContext(uid, { email: `${uid}@example.com` }).firestore();

/* ── Rules 矩陣 ── */
test("Rules：班表與同步狀態僅登入可讀、前端一律不可寫；鎖與暱稱保留拒絕所有前端存取", async () => {
  await seedUsers();
  await db.doc("dutyRosterDays/2026-12-11").set({ month: "2026-12", isDayOff: false });
  await db.doc("dutySyncState/2026-12").set({ lastAttempt: { ok: true } });
  await db.doc("dutySyncLocks/2026-12").set({ runId: "r" });
  await db.doc("dutyNicknameClaims/kevin").set({ uid: "kevin" });
  const anon = env.unauthenticatedContext().firestore();
  const user = ctx("tina");
  const admin = ctx("admin");

  await assertFails(getDoc(doc(anon, "dutyRosterDays/2026-12-11")));
  await assertFails(getDocs(query(collection(anon, "dutyRosterDays"), where("month", "==", "2026-12"))));
  await assertFails(getDoc(doc(anon, "dutySyncState/2026-12")));
  await assertSucceeds(getDoc(doc(user, "dutyRosterDays/2026-12-11")));
  await assertSucceeds(getDocs(query(collection(user, "dutyRosterDays"), where("month", "==", "2026-12"))));
  await assertSucceeds(getDoc(doc(user, "dutySyncState/2026-12")));
  for (const db2 of [user, admin]) {
    await assertFails(setDoc(doc(db2, "dutyRosterDays/2026-12-12"), { month: "2026-12" }));
    await assertFails(updateDoc(doc(db2, "dutyRosterDays/2026-12-11"), { isDayOff: true }));
    await assertFails(deleteDoc(doc(db2, "dutyRosterDays/2026-12-11")));
    await assertFails(setDoc(doc(db2, "dutySyncState/2027-01"), { lastAttempt: { ok: true } }));
    await assertFails(updateDoc(doc(db2, "dutySyncState/2026-12"), { lastAttempt: { ok: false } }));
    await assertFails(deleteDoc(doc(db2, "dutySyncState/2026-12")));
    await assertFails(getDoc(doc(db2, "dutySyncLocks/2026-12")));
    await assertFails(setDoc(doc(db2, "dutySyncLocks/2027-01"), { runId: "x" }));
    await assertFails(getDoc(doc(db2, "dutyNicknameClaims/kevin")));
    await assertFails(setDoc(doc(db2, "dutyNicknameClaims/nova"), { uid: "tina" }));
  }
});

test("Rules：前端不可直接寫入或清除 nickname；持有暱稱者不可直接改離職日或刪除（含管理員）；本人仍不可改 role", async () => {
  await seedUsers({ left: { name: "離職者", role: "user", nickname: "Gone", exitDate: Timestamp.fromMillis(NOW) } });
  const admin = ctx("admin");
  const tina = ctx("tina");
  const kevin = ctx("kevin");
  await assertFails(updateDoc(doc(tina, "users/tina"), { nickname: "Nova" }));
  await assertFails(updateDoc(doc(admin, "users/tina"), { nickname: "Nova" }));
  await assertFails(updateDoc(doc(kevin, "users/kevin"), { nickname: deleteField() }));
  await assertFails(updateDoc(doc(admin, "users/kevin"), { nickname: "Other" }));
  await assertFails(updateDoc(doc(admin, "users/kevin"), { exitDate: ClientTimestamp.fromMillis(NOW) }));
  await assertFails(updateDoc(doc(admin, "users/left"), { exitDate: deleteField() }));
  await assertFails(updateDoc(doc(admin, "users/left"), { exitDate: null }));
  await assertFails(deleteDoc(doc(admin, "users/kevin")));
  await assertFails(deleteDoc(doc(admin, "users/left")));
  await assertFails(updateDoc(doc(tina, "users/tina"), { role: "admin" }));
  // 既有合法操作沿用：本人改一般欄位、管理員改未持有暱稱者的離職日與刪除。
  await assertSucceeds(updateDoc(doc(kevin, "users/kevin"), { phone: "0999" }));
  await assertSucceeds(updateDoc(doc(admin, "users/kevin"), { jobTitle: "Frontend Developer" }));
  await assertSucceeds(updateDoc(doc(admin, "users/tina"), { exitDate: ClientTimestamp.fromMillis(NOW) }));
  await assertSucceeds(deleteDoc(doc(admin, "users/tina")));
  // 註冊不可帶 nickname。
  await assertFails(setDoc(doc(ctx("newbie"), "users/newbie"), {
    email: "newbie@example.com", name: "新人", remainingLeaveHours: 0, remoteWorkEligibility: "N/A",
    remoteWorkRecommender: [], role: "user", nickname: "Newbie",
  }));
});

/* ── 同步交易 ── */
test("首次同步：31 份日文件、成功狀態與刪鎖一起生效；重跑冪等；快照欄位為白名單", async () => {
  await seedUsers();
  const first = await runMonthlySync(deps(), "2026-12", "admin", "manual");
  assert.equal(first.added, 31);
  const days = await db.collection("dutyRosterDays").where("month", "==", "2026-12").get();
  assert.equal(days.size, 31);
  assert.equal((await db.doc("dutySyncLocks/2026-12").get()).exists, false);
  const state = (await db.doc("dutySyncState/2026-12").get()).data();
  assert.equal(state.syncedBy, "admin");
  assert.equal(state.added, 31);
  assert.deepEqual(state.unmappedNicknames, ["33"]);
  assert.deepEqual(state.lastAttempt.ok, true);
  assert.equal(state.holidayCalendarAvailable, false);
  const dec11 = (await db.doc("dutyRosterDays/2026-12-11").get()).data();
  assert.equal(dec11.date.toMillis(), Date.parse("2026-12-11T00:00:00+08:00"));
  assert.deepEqual(dec11.infraPeople[0], { name: "王小明", uid: "ming", jobTitle: "Infrastructure", nickname: "Ming" });
  assert.deepEqual(dec11.other[0].resolved, [
    { nickname: "Kevin", uid: "kevin", name: "郭凱文", jobTitle: "Backend Developer", userNickname: "Kevin" },
    { nickname: "33" },
  ]);
  assert.ok(!JSON.stringify(dec11).includes("example.com") && !JSON.stringify(dec11).includes("0912"));

  const before = JSON.stringify((await db.collection("dutyRosterDays").get()).docs.map(d => d.updateTime.toMillis()));
  const again = await runMonthlySync(deps(), "2026-12", "schedule", "current");
  assert.deepEqual([again.added, again.updated], [0, 0]);
  const after = JSON.stringify((await db.collection("dutyRosterDays").get()).docs.map(d => d.updateTime.toMillis()));
  assert.equal(after, before, "內容沒變的日子不寫");
});

test("來源刪事件後該天不殘留；放假日依辦公日曆寫入", async () => {
  await seedUsers();
  await runMonthlySync(deps(), "2026-12", "admin", "manual");
  const workdays = {};
  for (let d = 1; d <= 31; d++) {
    const date = `2026-12-${String(d).padStart(2, "0")}`;
    workdays[date] = ![0, 6].includes(new Date(date).getUTCDay()) && date !== "2026-12-25";
  }
  await db.doc("jsmWeeklyReportCalendars/2026").set({ days: workdays });
  const result = await runMonthlySync(deps({ calendar: { list: async () => events([12]) } }), "2026-12", "admin", "manual");
  assert.ok(result.updated >= 2);
  assert.deepEqual((await db.doc("dutyRosterDays/2026-12-11").get()).get("other"), []);
  assert.equal((await db.doc("dutyRosterDays/2026-12-12").get()).get("other").length, 1);
  assert.equal((await db.doc("dutyRosterDays/2026-12-25").get()).get("isDayOff"), true);
  assert.equal((await db.doc("dutyRosterDays/2026-12-26").get()).get("isDayOff"), true);
  assert.equal((await db.doc("dutyRosterDays/2026-12-24").get()).get("isDayOff"), false);
  assert.equal((await db.doc("dutySyncState/2026-12").get()).get("holidayCalendarAvailable"), true);
});

test("來源失敗不寫入且不覆蓋上次成功紀錄；lastAttempt 只含錯誤代碼", async () => {
  await seedUsers();
  await runMonthlySync(deps(), "2026-12", "admin", "manual");
  const success = (await db.doc("dutySyncState/2026-12").get()).data();
  const failing = deps({ calendar: { list: async () => { throw new DutyError("failed-precondition", "CALENDAR_NOT_SHARED"); } }, sheet: { read: async () => ({ ready: true, values: sheetValues(3) }), sourceUrl: () => "x" } });
  await assert.rejects(runMonthlySync(failing, "2026-12", "admin", "manual"), e => e.reason === "CALENDAR_NOT_SHARED");
  const state = (await db.doc("dutySyncState/2026-12").get()).data();
  assert.equal(state.lastSyncedAt.toMillis(), success.lastSyncedAt.toMillis());
  assert.equal(state.added, 31);
  assert.deepEqual(Object.keys(state.lastAttempt).sort(), ["actor", "at", "errorCode", "ok"]);
  assert.equal(state.lastAttempt.errorCode, "CALENDAR_NOT_SHARED");
  assert.equal((await db.doc("dutySyncLocks/2026-12").get()).exists, false);
  assert.deepEqual((await db.doc("dutyRosterDays/2026-12-30").get()).get("infraEarly"), ["王小明"]);
  // 下一次成功會取代整個 lastAttempt，不殘留舊錯誤代碼。
  await runMonthlySync(deps(), "2026-12", "admin", "manual");
  assert.equal((await db.doc("dutySyncState/2026-12").get()).get("lastAttempt.errorCode"), undefined);
});

test("並行兩次同步：第二個 SYNC_IN_PROGRESS，資料只被一次寫入；租約 6 分鐘到期前拒絕、到期後可重取", async () => {
  await seedUsers();
  let release;
  const gate = new Promise(r => { release = r; });
  const slow = deps({ calendar: { list: async () => { await gate; return events(); } } });
  const first = runMonthlySync(slow, "2026-12", "admin", "manual");
  await new Promise(r => setTimeout(r, 200));
  await assert.rejects(runMonthlySync(deps(), "2026-12", "admin", "manual"), e => e.code === "failed-precondition" && e.reason === "SYNC_IN_PROGRESS");
  release();
  assert.equal((await first).added, 31);

  const store = new FirestoreDutyStore(db);
  const lock = await store.acquire("2027-01", "schedule", NOW);
  await assert.rejects(store.acquire("2027-01", "admin", NOW + LOCK_LEASE_MS - 1), e => e.reason === "SYNC_IN_PROGRESS");
  const taken = await store.acquire("2027-01", "admin", NOW + LOCK_LEASE_MS + 1);
  assert.notEqual(taken.runId, lock.runId);
});

test("換手：舊執行者來源失敗收尾時不覆寫 lastAttempt、不刪新鎖、不改舊資料；提交路徑同樣放棄", async () => {
  await seedUsers();
  await runMonthlySync(deps(), "2026-12", "admin", "manual");
  const store = new FirestoreDutyStore(db);
  let clock = NOW;
  let release;
  const gate = new Promise(r => { release = r; });
  const old = deps({ now: () => clock, calendar: { list: async () => { await gate; throw new DutyError("unavailable", "CALENDAR_UNAVAILABLE"); } } });
  const oldRun = runMonthlySync(old, "2026-12", "admin", "manual");
  await new Promise(r => setTimeout(r, 200));
  const newLock = await store.acquire("2026-12", "schedule", NOW + LOCK_LEASE_MS + 1);
  release();
  await assert.rejects(oldRun, e => e.code === "aborted" && e.reason === "SYNC_SUPERSEDED");
  assert.equal((await db.doc("dutySyncLocks/2026-12").get()).get("runId"), newLock.runId);
  assert.equal((await db.doc("dutySyncState/2026-12").get()).get("lastAttempt.ok"), true);

  // 提交路徑：鎖被搶走時不寫日文件。
  await db.doc("dutySyncLocks/2026-12").delete();
  let release2;
  const gate2 = new Promise(r => { release2 = r; });
  const committing = runMonthlySync(deps({ calendar: { list: async () => { await gate2; return events([1]); } } }), "2026-12", "admin", "manual");
  await new Promise(r => setTimeout(r, 200));
  await store.acquire("2026-12", "schedule", NOW + LOCK_LEASE_MS + 1);
  release2();
  await assert.rejects(committing, e => e.reason === "SYNC_SUPERSEDED");
  assert.equal((await db.doc("dutyRosterDays/2026-12-01").get()).get("other").length, 0);
  assert.equal((await db.doc("dutyRosterDays/2026-12-11").get()).get("other").length, 1);
});

test("排程：月底預同步遇下月未建立記 SKIPPED、不丟錯；當月失敗才丟錯；撞鎖不丟錯", async () => {
  await seedUsers();
  const monthEnd = Date.parse("2026-12-30T16:05:00Z");
  const d = deps({ now: () => monthEnd, sheet: { read: async m => m === "2027-01" ? { ready: false } : { ready: true, values: sheetValues() }, sourceUrl: () => "x" } });
  const outcome = await runScheduledSync(d);
  assert.deepEqual(outcome.results, { "2026-12": "synced", "2027-01": "skipped" });
  const next = (await db.doc("dutySyncState/2027-01").get()).data();
  assert.deepEqual({ ok: next.lastAttempt.ok, skipped: next.lastAttempt.skipped }, { ok: true, skipped: "SOURCE_NOT_READY" });
  assert.equal(next.lastSyncedAt, undefined);
  assert.equal((await db.collection("dutyRosterDays").where("month", "==", "2027-01").get()).size, 0);

  await new FirestoreDutyStore(db).acquire("2026-12", "admin", Date.now());
  const locked = await runScheduledSync(deps({ now: () => Date.parse("2026-12-10T16:05:00Z") }));
  assert.deepEqual(locked.results, { "2026-12": "inProgress" });
});

test("callable adapter：非管理員 permission-denied；管理員成功只回四個鍵", async () => {
  await seedUsers();
  const handler = http.createSyncHandler(() => deps());
  await assert.rejects(handler({ auth: { uid: "tina" }, data: { month: "2026-12" } }), e => e.code === "permission-denied");
  await assert.rejects(handler({ auth: undefined, data: { month: "2026-12" } }), e => e.code === "unauthenticated");
  const result = await handler({ auth: { uid: "admin" }, data: { month: "2026-12" } });
  assert.deepEqual(Object.keys(result).sort(), ["added", "unmappedNicknames", "updated", "warnings"]);
  await assert.rejects(handler({ auth: { uid: "admin" }, data: { month: "2027-02" } }), e => e.code === "invalid-argument");
});

/* ── 暱稱交易 ── */
const profile = (uid, nickname, extra = {}) => ({ uid, name: extra.name ?? uid, phone: "", birthday: null, telegramUsername: "", remoteWorkEligibility: "N/A", remoteWorkRecommender: [], nickname, ...extra });
const advanced = (uid, exitDate, extra = {}) => ({ uid, jobRank: "", jobTitle: "", role: "user", startDate: null, exitDate, ...extra });

test("暱稱並行認領：大小寫不同的同一鍵只成功一次，users 與 claims 一致", async () => {
  await seedUsers({ a: { name: "甲", role: "user" }, b: { name: "乙", role: "user" } });
  const store = new NicknameStore(db);
  const results = await Promise.allSettled([store.updateProfile("a", profile("a", "Nova")), store.updateProfile("b", profile("b", "ｎｏｖａ"))]);
  assert.equal(results.filter(r => r.status === "fulfilled").length, 1);
  const rejected = results.find(r => r.status === "rejected").reason;
  assert.equal(rejected.code, "already-exists");
  assert.equal(rejected.reason, "NICKNAME_TAKEN");
  const winner = results[0].status === "fulfilled" ? "a" : "b";
  const loser = winner === "a" ? "b" : "a";
  assert.equal((await db.doc("dutyNicknameClaims/nova").get()).get("uid"), winner);
  assert.ok((await db.doc(`users/${winner}`).get()).get("nickname"));
  assert.equal((await db.doc(`users/${loser}`).get()).get("nickname"), undefined);
});

test("暱稱：大小寫調整保留同鍵、改名釋放舊鍵、清空釋放；本人與管理員可改，他人不可", async () => {
  await seedUsers({ a: { name: "甲", role: "user" } });
  const store = new NicknameStore(db);
  await store.updateProfile("a", profile("a", "nova"));
  const claimedAt = (await db.doc("dutyNicknameClaims/nova").get()).get("claimedAt").toMillis();
  await store.updateProfile("a", profile("a", "Nova"));
  assert.equal((await db.doc("dutyNicknameClaims/nova").get()).get("claimedAt").toMillis(), claimedAt);
  assert.equal((await db.doc("users/a").get()).get("nickname"), "Nova");
  await store.updateProfile("admin", profile("a", "Luna"));
  assert.equal((await db.doc("dutyNicknameClaims/nova").get()).exists, false);
  assert.equal((await db.doc("dutyNicknameClaims/luna").get()).get("uid"), "a");
  await assert.rejects(store.updateProfile("tina", profile("a", "Pine")), e => e.code === "permission-denied");
  await assert.rejects(store.updateProfile(undefined, profile("a", "Pine")), e => e.code === "unauthenticated");
  await store.updateProfile("a", profile("a", ""));
  assert.equal((await db.doc("dutyNicknameClaims/luna").get()).exists, false);
  assert.equal((await db.doc("users/a").get()).get("nickname"), undefined);
  // 管理員代填排除被編輯者本人：替 kevin 存同一暱稱不衝突。
  await store.updateProfile("admin", profile("kevin", "kevin"));
});

test("離職釋放、離職後重用、復職衝突整筆回復、刪除釋放", async () => {
  await seedUsers({ a: { name: "甲", role: "user" }, b: { name: "乙", role: "user" } });
  const store = new NicknameStore(db);
  await reconcileNicknameClaims(db, true);
  await store.updateProfile("a", profile("a", "Nova"));
  const exit = Timestamp.fromMillis(NOW).toMillis();
  const res = await store.updateAdvanced("admin", advanced("a", exit));
  assert.equal(res.avatarCleared, true);
  assert.equal((await db.doc("dutyNicknameClaims/nova").get()).exists, false);
  await store.updateProfile("b", profile("b", "nova"));
  assert.equal((await db.doc("dutyNicknameClaims/nova").get()).get("uid"), "b");
  await assert.rejects(store.updateAdvanced("admin", advanced("a", null)), e => e.reason === "REHIRE_NICKNAME_TAKEN" && e.code === "already-exists");
  assert.equal((await db.doc("users/a").get()).get("exitDate").toMillis(), exit, "復職失敗保留原離職日");
  assert.equal((await db.doc("dutyNicknameClaims/nova").get()).get("uid"), "b");
  await assert.rejects(store.updateAdvanced("tina", advanced("a", null)), e => e.code === "permission-denied");
  // 管理員改名後可復職。
  await store.updateProfile("admin", profile("a", "Atlas"));
  await store.updateAdvanced("admin", advanced("a", null));
  assert.equal((await db.doc("dutyNicknameClaims/atlas").get()).get("uid"), "a");
  await store.deleteUser("admin", "a");
  assert.equal((await db.doc("users/a").get()).exists, false);
  assert.equal((await db.doc("dutyNicknameClaims/atlas").get()).exists, false);
});

test("復職與新認領競爭已釋放的同一鍵：失敗的一方維持原狀", async () => {
  await seedUsers({ a: { name: "甲", role: "user", nickname: "Nova", exitDate: Timestamp.fromMillis(NOW) }, b: { name: "乙", role: "user" } });
  const store = new NicknameStore(db);
  const results = await Promise.allSettled([store.updateAdvanced("admin", advanced("a", null)), store.updateProfile("b", profile("b", "NOVA"))]);
  assert.equal(results.filter(r => r.status === "fulfilled").length, 1);
  const holder = (await db.doc("dutyNicknameClaims/nova").get()).get("uid");
  if (holder === "a") {
    assert.equal((await db.doc("users/b").get()).get("nickname"), undefined);
  } else {
    assert.ok((await db.doc("users/a").get()).get("exitDate"));
  }
});

test("盤點：建立在職暱稱保留、回報衝突、移除過期保留", async () => {
  await seedUsers({ x: { name: "X", role: "user", nickname: "dup" }, y: { name: "Y", role: "user", nickname: "DUP" } });
  await db.doc("dutyNicknameClaims/stale").set({ uid: "gone" });
  const dry = await reconcileNicknameClaims(db, false);
  assert.deepEqual(dry.created.sort(), ["kevin", "ming"]);
  assert.deepEqual(dry.conflicts, [{ key: "dup", uids: ["x", "y"] }]);
  assert.equal((await db.doc("dutyNicknameClaims/kevin").get()).exists, false);
  await reconcileNicknameClaims(db, true);
  assert.equal((await db.doc("dutyNicknameClaims/kevin").get()).get("uid"), "kevin");
  assert.equal((await db.doc("dutyNicknameClaims/stale").get()).exists, false);
});

test("callable adapter：暱稱格式錯誤 invalid-argument；重複回 already-exists 並帶 reason", async () => {
  await seedUsers({ a: { name: "甲", role: "user" } });
  const handler = http.createProfileHandler();
  await assert.rejects(handler({ auth: { uid: "a" }, data: profile("a", "a/b") }), e => e.code === "invalid-argument" && e.details.reason === "INVALID_NICKNAME");
  await reconcileNicknameClaims(db, true);
  await assert.rejects(handler({ auth: { uid: "a" }, data: profile("a", "KEVIN") }), e => e.code === "already-exists" && e.details.reason === "NICKNAME_TAKEN" && e.message.includes("郭凱文"));
  assert.deepEqual(await handler({ auth: { uid: "a" }, data: profile("a", "Nova") }), { nickname: "Nova" });
});

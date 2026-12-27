const test = require("node:test");
const assert = require("node:assert/strict");
const { initializeApp, deleteApp } = require("firebase-admin/app");
const { getAuth } = require("firebase-admin/auth");
const { getFirestore, Timestamp } = require("firebase-admin/firestore");
const { authHost, authRequest, firestoreHost, signIn, signUpThenSignIn, startCallables } = require("./callable-test-harness.cjs");
const { AccountCreator } = require("../functions/lib/user-account/service.js");
const { NicknameStore } = require("../functions/lib/duty-roster/profile.js");
const { createUserAccount } = require("../functions/lib/user-account/http.js");
const { deleteUserProfile, syncMonthlyDuty, updateUserAdvancedProfile, updateUserProfile } = require("../functions/lib/duty-roster/http.js");

const projectId = "demo-user-account";
const PAST = Timestamp.fromMillis(Date.now() - 60_000);
const FUTURE = Timestamp.fromMillis(Date.now() + 86_400_000);
const newcomer = { name: "新同仁", email: "new@example.com" };
const silent = { error() {} };
let app, db, auth, callables;

test.before(async () => {
  app = initializeApp({ projectId });
  db = getFirestore(app);
  auth = getAuth(app);
  callables = await startCallables({
    createUserAccount, deleteUserProfile, syncMonthlyDuty, updateUserAdvancedProfile, updateUserProfile,
  });
});
test.after(async () => { await callables.close(); await deleteApp(app); });
test.beforeEach(async () => {
  await fetch(`http://${firestoreHost}/emulator/v1/projects/${projectId}/databases/(default)/documents`, { method: "DELETE" });
  await fetch(`http://${authHost}/emulator/v1/projects/${projectId}/accounts`, { method: "DELETE" });
  await db.doc("systemConfig/license").set({ maxUsers: 10 });
  await db.doc("users/admin").set({ name: "管理員", role: "admin", email: "admin@example.com" });
});

const authCount = async () => (await auth.listUsers()).users.length;
const userCount = async () => (await db.collection("users").get()).size;
const creator = (authClient = auth, log = silent) => new AccountCreator(db, authClient, log);
const rejectsWith = (promise, reason) => assert.rejects(promise, error => error.reason === reason);

async function signedInAs(profile, email = "caller@example.com") {
  const session = await signUpThenSignIn(email);
  if (profile) await db.doc(`users/${session.uid}`).set({ name: "呼叫者", email, ...profile });
  return session;
}

test("在職管理員建立帳號：Auth 與 users 使用同一 uid，欄位為固定初始值，email 正規化", async () => {
  for (const [index, exitDate] of [undefined, null, "", FUTURE].entries()) {
    const { idToken } = await signedInAs({ role: "admin", ...(exitDate === undefined ? {} : { exitDate }) }, `admin${index}@example.com`);
    const result = await callables.call("createUserAccount", { name: ` 新同仁${index} `, email: ` New${index}@Example.com ` }, {
      idToken, origin: `https://${projectId}.web.app`,
    });
    assert.equal(result.status, 200, JSON.stringify(result.body));
    assert.equal(result.headers.get("access-control-allow-origin"), `https://${projectId}.web.app`);
    const { uid } = result.body.result;
    assert.equal((await auth.getUser(uid)).email, `new${index}@example.com`);
    const { startDate, ...profile } = (await db.doc(`users/${uid}`).get()).data();
    assert.ok(startDate instanceof Timestamp);
    assert.deepEqual(profile, {
      email: `new${index}@example.com`, name: `新同仁${index}`, remainingLeaveHours: 0,
      remoteWorkEligibility: "N/A", remoteWorkRecommender: [], role: "user",
    });
  }
});

test("建立後可由重設密碼信設定密碼並登入", async () => {
  await creator().create("admin", newcomer);
  await authRequest("sendOobCode", { requestType: "PASSWORD_RESET", email: newcomer.email });
  const { oobCodes } = await (await fetch(`http://${authHost}/emulator/v1/projects/${projectId}/oobCodes`)).json();
  await authRequest("resetPassword", { oobCode: oobCodes.at(-1).oobCode, newPassword: "new-password" });
  assert.ok((await signIn(newcomer.email, "new-password")).idToken);
});

test("未登入、無同仁資料、一般同仁與離職管理員不可建立帳號，也不留下任何資料", async () => {
  const anonymous = await callables.call("createUserAccount", newcomer);
  assert.equal(anonymous.status, 401);
  for (const [index, profile] of [null, { role: "user" }, { role: "admin", exitDate: PAST }].entries()) {
    const { idToken } = await signedInAs(profile, `caller${index}@example.com`);
    const before = [await authCount(), await userCount()];
    const result = await callables.call("createUserAccount", newcomer, { idToken });
    assert.equal(result.status, 403, JSON.stringify(result.body));
    assert.equal(result.body.error.details.reason, "PERMISSION_DENIED");
    assert.deepEqual([await authCount(), await userCount()], before);
  }
});

test("離職者不可使用既有 callable，離職管理員不可復職自己", async () => {
  const leaver = await signedInAs({ role: "admin", exitDate: PAST });
  const requests = [
    ["updateUserProfile", { uid: leaver.uid, name: "改名" }],
    ["updateUserAdvancedProfile", { uid: leaver.uid, role: "admin", exitDate: null }],
    ["deleteUserProfile", { uid: "admin" }],
    ["syncMonthlyDuty", { month: "2026-12" }],
  ];
  for (const [name, data] of requests) {
    const result = await callables.call(name, data, { idToken: leaver.idToken });
    assert.equal(result.status, 403, `${name} ${JSON.stringify(result.body)}`);
  }
  assert.ok((await db.doc(`users/${leaver.uid}`).get()).get("exitDate").isEqual(PAST));
  assert.ok((await db.doc("users/admin").get()).exists);
});

test("未來離職日仍可更新本人資料；沒有同仁資料者不可", async () => {
  await db.doc("users/leaving").set({ name: "甲", role: "user", exitDate: FUTURE });
  const store = new NicknameStore(db);
  const input = uid => ({
    uid, name: "乙", phone: "", birthday: null, telegramUsername: "", remoteWorkEligibility: "N/A", remoteWorkRecommender: [], nickname: "",
  });
  await store.updateProfile("leaving", input("leaving"));
  assert.equal((await db.doc("users/leaving").get()).get("name"), "乙");
  await rejectsWith(store.updateProfile("ghost", input("ghost")), "PERMISSION_DENIED");
});

test("輸入只接受 name 與 email，且格式須正確", async () => {
  const { idToken } = await signedInAs({ role: "admin" });
  const invalid = [
    null, {}, { name: "甲" }, { email: newcomer.email }, { ...newcomer, role: "admin" }, { ...newcomer, name: "  " },
    { ...newcomer, name: "同".repeat(51) }, { ...newcomer, email: "not-an-email" }, { ...newcomer, email: 1 },
  ];
  for (const data of invalid) {
    const result = await callables.call("createUserAccount", data, { idToken });
    assert.equal(result.status, 400, JSON.stringify(data));
    assert.equal(result.body.error.details.reason, "INVALID_INPUT");
  }
  assert.equal(await authCount(), 1);
});

test("email 重複：users 比對不分大小寫；只存在於 Auth 的帳號不被刪除或修改", async () => {
  await db.doc("users/legacy").set({ name: "舊資料", role: "user", email: " New@Example.com", exitDate: PAST });
  await rejectsWith(creator().create("admin", newcomer), "EMAIL_TAKEN");
  assert.equal(await authCount(), 0);

  await auth.createUser({ uid: "existing", email: "orphan@example.com" });
  await rejectsWith(creator().create("admin", { name: "甲", email: "orphan@example.com" }), "AUTH_EMAIL_EXISTS");
  assert.equal((await auth.getUserByEmail("orphan@example.com")).uid, "existing");
  assert.equal(await userCount(), 2);
});

test("名額：有離職日者不占名額；已滿或未設定上限時拒絕且不建立 Auth 帳號", async () => {
  await db.doc("systemConfig/license").set({ maxUsers: 2 });
  await db.doc("users/left").set({ role: "user", email: "left@example.com", exitDate: PAST });
  await db.doc("users/leaving").set({ role: "user", email: "leaving@example.com", exitDate: FUTURE });
  await creator().create("admin", newcomer);
  await rejectsWith(creator().create("admin", { name: "乙", email: "second@example.com" }), "USER_LIMIT_REACHED");
  await db.doc("systemConfig/license").delete();
  await rejectsWith(creator().create("admin", { name: "乙", email: "second@example.com" }), "LICENSE_MISSING");
  assert.equal(await authCount(), 1);
});

test("並發建立不超過名額，也不會產生重複 email；失敗者的 Auth 帳號已清除", async () => {
  await db.doc("systemConfig/license").set({ maxUsers: 3 });
  const attempts = await Promise.allSettled(Array.from({ length: 5 }, (_, i) =>
    creator().create("admin", { name: `同仁${i}`, email: `user${i}@example.com` })));
  assert.equal(attempts.filter(({ status }) => status === "fulfilled").length, 2);
  assert.ok(attempts.every(({ status, reason }) => status === "fulfilled" || reason.reason === "USER_LIMIT_REACHED"));
  assert.deepEqual([await userCount(), await authCount()], [3, 2]);

  await db.doc("systemConfig/license").set({ maxUsers: 10 });
  const duplicates = await Promise.allSettled([1, 2, 3].map(() => creator().create("admin", newcomer)));
  assert.equal(duplicates.filter(({ status }) => status === "fulfilled").length, 1);
  assert.deepEqual([await userCount(), await authCount()], [4, 3]);
});

test("建立途中失去管理員身分時，清除剛建立的 Auth 帳號", async () => {
  const revoking = {
    createUser: async properties => {
      const user = await auth.createUser(properties);
      await db.doc("users/admin").update({ exitDate: PAST });
      return user;
    },
    deleteUser: uid => auth.deleteUser(uid),
  };
  await rejectsWith(creator(revoking).create("admin", newcomer), "PERMISSION_DENIED");
  assert.deepEqual([await userCount(), await authCount()], [1, 0]);
});

test("Auth 結果不明時仍清除已建立的帳號；清除失敗只記錄 uid，並回報原本的錯誤", async () => {
  const lostResponse = {
    createUser: async properties => { await auth.createUser(properties); throw new Error("timeout"); },
    deleteUser: uid => auth.deleteUser(uid),
  };
  await assert.rejects(creator(lostResponse).create("admin", newcomer), /timeout/);
  assert.deepEqual([await userCount(), await authCount()], [1, 0]);

  const logged = [];
  const failingCleanup = { ...lostResponse, deleteUser: async () => { throw Object.assign(new Error("down"), { code: "auth/internal-error" }); } };
  await assert.rejects(creator(failingCleanup, { error: (_, data) => logged.push(data) }).create("admin", newcomer), /timeout/);
  assert.equal(logged.length, 1);
  assert.equal(logged[0].errorCode, "auth/internal-error");
  assert.ok(!JSON.stringify(logged).includes(newcomer.email));
});

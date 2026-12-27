const test = require("node:test");
const assert = require("node:assert/strict");
const { getApps, deleteApp } = require("firebase-admin/app");
const { getFirestore } = require("firebase-admin/firestore");
const { firestoreHost, signUpThenSignIn, startCallables } = require("./callable-test-harness.cjs");

// 015 callable 端到端整合測試：經過 firebase-functions 的 onCall 包裝（CORS、請求格式、
// 以 Auth Emulator 驗證 ID token），而非直接呼叫 handler。
// 必須在獨立 process 執行且不得預先建立預設 Firebase App：firebase-functions 驗證登入時會先建立
// 命名內部 App，這正是直呼 handler 的測試抓不到的「預設 App 不存在」500（PR #65）。
const projectId = "demo-duty-roster";
if (process.env.GCLOUD_PROJECT !== projectId) throw new Error(`GCLOUD_PROJECT 必須為 ${projectId}`);

const http = require("../functions/lib/duty-roster/http.js");

// 透過 Emulator REST API 寫入，避免準備資料時先建立任何 Admin App。
async function seedUser(uid, name, email) {
  const response = await fetch(
    `http://${firestoreHost}/v1/projects/${projectId}/databases/(default)/documents/users/${uid}`,
    {
      method: "PATCH",
      headers: { Authorization: "Bearer owner", "Content-Type": "application/json" },
      body: JSON.stringify({
        fields: {
          name: { stringValue: name },
          role: { stringValue: "user" },
          email: { stringValue: email },
        },
      }),
    },
  );
  assert.equal(response.status, 200, await response.text());
}

let callables;
const call = (...args) => callables.call(...args);

test.before(async () => {
  callables = await startCallables({
    updateUserProfile: http.updateUserProfile,
    syncMonthlyDuty: http.syncMonthlyDuty,
  });
});

test.after(async () => {
  await callables.close();
  await Promise.all(getApps().map(app => deleteApp(app)));
});

test("真實 callable 流程：登入者經 SDK 驗證後可儲存暱稱，users 與暱稱保留一致", async () => {
  const { uid, idToken } = await signUpThenSignIn("louis@example.com");
  await seedUser(uid, "劉晏軒", "louis@example.com");

  assert.deepEqual(getApps(), [], "首次呼叫前不得已有任何 Firebase App");
  const result = await call("updateUserProfile", { uid, name: "劉晏軒", nickname: "Louis" }, {
    idToken,
    origin: `https://${projectId}.web.app`,
  });

  assert.equal(result.status, 200, JSON.stringify(result.body));
  assert.equal(result.headers.get("access-control-allow-origin"), `https://${projectId}.web.app`);
  assert.ok(getApps().some(app => app.name === "__FIREBASE_FUNCTIONS_SDK__"), "SDK 驗證登入時建立命名 App");
  assert.ok(getApps().some(app => app.name === "[DEFAULT]"), "handler 取 Firestore 時建立預設 App");
  const db = getFirestore();
  assert.equal((await db.doc(`users/${uid}`).get()).get("nickname"), "Louis");
  assert.equal((await db.doc("dutyNicknameClaims/louis").get()).get("uid"), uid);
});

test("真實 callable 流程：非管理員同步回 permission-denied（requireAdmin 經同一路徑讀 Firestore）", async () => {
  const { uid, idToken } = await signUpThenSignIn("member@example.com");
  await seedUser(uid, "一般同仁", "member@example.com");

  const result = await call("syncMonthlyDuty", { month: "2026-12" }, { idToken });

  assert.equal(result.status, 403, JSON.stringify(result.body));
  assert.equal(result.body.error.status, "PERMISSION_DENIED");
  assert.equal(result.body.error.details.reason, "PERMISSION_DENIED");
});

test("真實 callable 流程：未登入回 unauthenticated；ID token 無效回 401", async () => {
  const anonymous = await call("updateUserProfile", { uid: "x", name: "x" });
  assert.equal(anonymous.status, 401, JSON.stringify(anonymous.body));
  assert.equal(anonymous.body.error.details.reason, "UNAUTHENTICATED");

  const forged = await call("updateUserProfile", { uid: "x", name: "x" }, { idToken: "not-a-token" });
  assert.equal(forged.status, 401, JSON.stringify(forged.body));
  assert.equal(forged.body.error.status, "UNAUTHENTICATED");
  assert.equal(forged.body.error.details, undefined, "SDK 應在進入 handler 前拒絕無效 Token");
});

test("真實 callable 流程：非本專案網域的瀏覽器來源不會取得 CORS 允許", async () => {
  const { uid, idToken } = await signUpThenSignIn("cors@example.com");
  await seedUser(uid, "跨站測試", "cors@example.com");

  const result = await call("updateUserProfile", { uid, name: "跨站測試" }, { idToken, origin: "https://evil.example" });
  assert.equal(result.headers.get("access-control-allow-origin"), null);
});

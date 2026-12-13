const test = require("node:test");
const assert = require("node:assert/strict");
const { getApps, initializeApp } = require("firebase-admin/app");

// 獨立檔案：node --test 以獨立 process 執行每個測試檔，不受其他測試先建立預設 App 影響。
test("adminFirestore：firebase-functions 已建立命名內部 App 時仍會建立預設 App（修正 callable 500）", () => {
  assert.deepEqual(getApps().map(app => app.name), [], "測試前不得已有任何 Firebase App");
  initializeApp({ projectId: "demo-admin-app" }, "__FIREBASE_FUNCTIONS_SDK__");
  process.env.GCLOUD_PROJECT ??= "demo-admin-app";
  const { adminFirestore } = require("../lib/admin-app.js");

  const db = adminFirestore();
  assert.ok(getApps().some(app => app.name === "[DEFAULT]"));
  assert.equal(adminFirestore(), db, "重複呼叫沿用同一個預設 App");
});

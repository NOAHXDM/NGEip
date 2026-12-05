/**
 * 申請附件 reference 稽核。預設僅回報；只有明確旗標才會變更資料。
 *
 * 前置：GOOGLE_APPLICATION_CREDENTIALS 與 firebase-admin。
 * 用法：
 *   node tools/request-attachment-orphan-audit.js
 *   node tools/request-attachment-orphan-audit.js --delete-orphans
 *   node tools/request-attachment-orphan-audit.js --process-cleanup
 *
 * 注意：請在無人操作時段執行。每次執行會全量 get() 三個 collection 與
 * Storage 全量 getFiles()，讀取數約等於文件／物件總數。
 */

const PREFIX = 'request-attachments/';

function classifyReferences(storagePaths, parentPaths, sessionPaths, queuePaths) {
  const storage = new Set(storagePaths);
  const governed = new Set([...parentPaths, ...sessionPaths, ...queuePaths]);
  return {
    formal: [...storage].filter((path) => parentPaths.has(path)),
    sessions: [...storage].filter((path) => sessionPaths.has(path)),
    cleanup: [...storage].filter((path) => queuePaths.has(path)),
    orphans: [...storage].filter((path) => !governed.has(path)),
    brokenReferences: [...governed].filter((path) => !storage.has(path)),
  };
}

/**
 * 處理單筆 cleanup queue：先刪 Storage 物件，再刪 queue 文件。
 * 兩段刪除分開標記錯誤碼（issue #32，統一與 service 端的寫入語意）：
 * - Storage 刪除失敗 → recordFailure('storage-delete-failed')，且不嘗試刪 queue 文件。
 * - queue 文件刪除失敗 → recordFailure('queue-delete-failed')（此時 Storage 物件已刪除）。
 * 不再共用單一 catch 並以 error.code 混標，避免 queue 刪失敗被誤標為 storage-delete-failed。
 * recordFailure 本身拋錯時吞掉並視為清理失敗（best-effort），不中斷呼叫端的整批迴圈。
 * 回傳是否完成清理。
 */
async function processCleanupEntry(operations) {
  const record = async (lastErrorCode, error) => {
    try {
      await operations.recordFailure(lastErrorCode, error);
    } catch (recordError) {
      console.error(`[CLEANUP FAILURE RECORD FAILED] ${lastErrorCode}`, recordError.message);
    }
  };
  try {
    await operations.deleteStorage();
  } catch (error) {
    await record('storage-delete-failed', error);
    return false;
  }
  try {
    await operations.deleteQueue();
  } catch (error) {
    await record('queue-delete-failed', error);
    return false;
  }
  return true;
}

/**
 * 從 cleanup queue 挑出可安全清理的 path：同一份快照內仍被 parent 參照的
 * path 跳過（快照期間若有並行更新，刪到仍有效的檔案），留待下次執行。
 */
function selectCleanupPaths(queuePaths, parentPaths) {
  return [...queuePaths].filter((path) => !parentPaths.has(path));
}

/**
 * 建立 cleanup queue 失敗寫回 payload（與 service 端 buildCleanupFailureUpdate 同語意）。
 * fieldValue 注入 firebase-admin 的 FieldValue，以便單元測試不依賴 SDK 內部表示。
 */
function buildCleanupFailureUpdate(fieldValue, lastErrorCode) {
  return {
    attemptCount: fieldValue.increment(1),
    lastAttemptAt: fieldValue.serverTimestamp(),
    lastErrorCode,
  };
}

async function main() {
  const fixtureIndex = process.argv.indexOf('--fixture');
  if (fixtureIndex >= 0) {
    const fixturePath = process.argv[fixtureIndex + 1];
    if (!fixturePath) throw new Error('--fixture requires a JSON path');
    const fixture = JSON.parse(require('node:fs').readFileSync(fixturePath, 'utf8'));
    const report = classifyReferences(
      new Set(fixture.storagePaths), new Set(fixture.parentPaths),
      new Set(fixture.sessionPaths), new Set(fixture.queuePaths)
    );
    console.log(JSON.stringify(report, null, 2));
    if (report.orphans.length) process.exitCode = 2;
    return;
  }
  const { initializeApp, applicationDefault } = require('firebase-admin/app');
  const { getFirestore, FieldValue } = require('firebase-admin/firestore');
  const { getStorage } = require('firebase-admin/storage');
  const deleteOrphans = process.argv.includes('--delete-orphans');
  const processCleanup = process.argv.includes('--process-cleanup');

  initializeApp({
    credential: applicationDefault(),
    storageBucket: process.env.FIREBASE_STORAGE_BUCKET || 'noahxdm-eip.firebasestorage.app',
  });
  const db = getFirestore();
  const bucket = getStorage().bucket();
  const [attendance, subsidies, sessions, cleanup, [files]] = await Promise.all([
    db.collection('attendanceLogs').get(),
    db.collection('subsidyApplications').get(),
    db.collection('requestAttachmentUploadSessions').get(),
    db.collection('requestAttachmentCleanupQueue').get(),
    bucket.getFiles({ prefix: PREFIX }),
  ]);

  const parentPaths = new Set();
  for (const snapshot of [attendance, subsidies]) {
    snapshot.forEach((item) => (item.data().attachments || []).forEach((a) => parentPaths.add(a.storagePath)));
  }
  const sessionPaths = new Set();
  sessions.forEach((item) => (item.data().plannedPaths || []).forEach((path) => sessionPaths.add(path)));
  const queuePaths = new Set();
  const queueByPath = new Map();
  cleanup.forEach((item) => {
    const path = item.data().attachment?.storagePath;
    if (path) { queuePaths.add(path); queueByPath.set(path, item); }
  });

  const report = classifyReferences(new Set(files.map((file) => file.name)), parentPaths, sessionPaths, queuePaths);
  console.log(JSON.stringify({
    formal: report.formal.length,
    sessionHeld: report.sessions.length,
    cleanupPending: report.cleanup.length,
    orphans: report.orphans,
    brokenReferences: report.brokenReferences,
  }, null, 2));

  if (deleteOrphans) {
    for (const path of report.orphans) {
      try { await bucket.file(path).delete({ ignoreNotFound: true }); console.log(`[DELETED ORPHAN] ${path}`); }
      catch (error) { console.error(`[DELETE FAILED] ${path}`, error.message); }
    }
  }
  if (processCleanup) {
    const skipped = [...queuePaths].filter((path) => parentPaths.has(path));
    if (skipped.length) console.log(`[SKIPPED STILL REFERENCED] ${skipped.join(', ')}`);
    for (const path of selectCleanupPaths(queuePaths, parentPaths)) {
      const queueDoc = queueByPath.get(path);
      const cleaned = await processCleanupEntry({
        deleteStorage: () => bucket.file(path).delete({ ignoreNotFound: true }),
        deleteQueue: () => queueDoc.ref.delete(),
        recordFailure: async (lastErrorCode, error) => {
          // 先記原始錯誤與 path：update 本身若拋錯，這行 log 仍已留下紀錄。
          console.error(`[CLEANUP FAILED] ${path}`, error.message);
          await queueDoc.ref.update(buildCleanupFailureUpdate(FieldValue, lastErrorCode));
        },
      });
      if (cleaned) console.log(`[CLEANED] ${path}`);
    }
  }
}

module.exports = { classifyReferences, processCleanupEntry, buildCleanupFailureUpdate, selectCleanupPaths };
if (require.main === module) main().catch((error) => { console.error('稽核中止：', error); process.exitCode = 1; });

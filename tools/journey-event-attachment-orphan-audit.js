/**
 * journey 事件附件 reference 稽核。預設僅回報；只有明確旗標才會變更資料。
 *
 * 與 request 版（tools/request-attachment-orphan-audit.js）同結構，差異僅在
 * domain 的 collection 與 Storage prefix；分類、cleanup 兩段刪除與寫回 payload
 * 等純邏輯直接共用 request 版已抽出的函式，不複製一份（issue #47）。
 *
 * 前置：GOOGLE_APPLICATION_CREDENTIALS 與 firebase-admin。
 * 用法：
 *   node tools/journey-event-attachment-orphan-audit.js
 *   node tools/journey-event-attachment-orphan-audit.js --delete-orphans
 *   node tools/journey-event-attachment-orphan-audit.js --process-cleanup
 *
 * 注意：請在無人操作時段執行。每次執行會全量 get() 三個 collection 與
 * Storage 全量 getFiles()，讀取數約等於文件／物件總數。
 * --delete-orphans 與 --process-cleanup 同時指定時共用同一份快照。
 * --fixture 模式發現孤兒時 exit code 為 2；正式模式僅回報孤兒、不設
 * exit code（刪除失敗才設為 1），兩者語意不同，排程請勿混用判斷。
 */

const {
  classifyReferences,
  processCleanupEntry,
  buildCleanupFailureUpdate,
  selectCleanupPaths,
  filterOrphansByAge,
} = require('./request-attachment-orphan-audit');

const PREFIX = 'journey-event-attachments/';

/**
 * 從三個 collection 的文件資料彙整 reference 集合（純函式，供單元測試）。
 * 每個元素統一為 `{ data, ref }`：ref 放在 data 外層，避免與文件內
 * 名為 ref 的欄位衝突。
 */
function collectReferencePaths(events, sessions, cleanup) {
  const parentPaths = new Set();
  for (const event of events) {
    (event.data.attachments || []).forEach((a) => { if (a?.storagePath) parentPaths.add(a.storagePath); });
  }
  const sessionPaths = new Set();
  sessions.forEach((item) => (item.data.plannedPaths || []).forEach((path) => sessionPaths.add(path)));
  const queuePaths = new Set();
  const queueByPath = new Map();
  cleanup.forEach((item) => {
    const path = item.data.attachment?.storagePath;
    if (path) {
      // 同一 path 多份 queue 文件時後者覆蓋前者，被覆蓋者不會被處理；
      // 實務上同一 attachment 只會有一份 queue 文件，出現重複請人工檢視。
      if (queueByPath.has(path)) console.warn(`[DUPLICATE QUEUE PATH] ${path}`);
      queuePaths.add(path); queueByPath.set(path, item);
    }
  });
  return { parentPaths, sessionPaths, queuePaths, queueByPath };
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
  // 變更模式先印出目標 bucket：預設值寫死為正式專案，執行前請確認專案正確。
  if (deleteOrphans || processCleanup) console.log(`[TARGET BUCKET] ${bucket.name}`);
  // 只取稽核需要的欄位（field mask），降低傳輸量與記憶體；讀取數不變。
  const [events, sessions, cleanup, [files]] = await Promise.all([
    db.collection('userJourneyEvents').select('attachments').get(),
    db.collection('journeyEventAttachmentUploadSessions').select('plannedPaths').get(),
    db.collection('journeyEventAttachmentCleanupQueue').select('attachment').get(),
    bucket.getFiles({ prefix: PREFIX }),
  ]);

  const toData = (snapshot) => {
    const items = [];
    snapshot.forEach((item) => items.push({ data: item.data(), ref: item.ref }));
    return items;
  };
  const { parentPaths, sessionPaths, queuePaths, queueByPath } = collectReferencePaths(
    toData(events), toData(sessions), toData(cleanup)
  );

  const report = classifyReferences(new Set(files.map((file) => file.name)), parentPaths, sessionPaths, queuePaths);
  console.log(JSON.stringify({
    formal: report.formal.length,
    sessionHeld: report.sessions.length,
    cleanupPending: report.cleanup.length,
    orphans: report.orphans,
    brokenReferences: report.brokenReferences,
  }, null, 2));

  if (deleteOrphans) {
    // 年齡門檻防快照競態（與 request 版共用 filterOrphansByAge）：建立未滿
    // ORPHAN_MIN_AGE_MS 的孤兒一律跳過，留待下次執行再判定。
    const timeCreatedByPath = new Map(files.map((file) => [file.name, file.metadata?.timeCreated]));
    const { deletable, skippedRecent } = filterOrphansByAge(report.orphans, timeCreatedByPath, Date.now());
    if (skippedRecent.length) console.log(`[SKIPPED RECENT ORPHAN] ${skippedRecent.join(', ')}`);
    for (const path of deletable) {
      try { await bucket.file(path).delete({ ignoreNotFound: true }); console.log(`[DELETED ORPHAN] ${path}`); }
      catch (error) { console.error(`[DELETE FAILED] ${path}`, error.message); process.exitCode = 1; }
    }
  }
  if (processCleanup) {
    const { selected, skipped } = selectCleanupPaths(queuePaths, parentPaths, sessionPaths);
    // 被跳過者不會收斂：若同一 path 長期被參照，請人工檢視是否為殘留 queue 文件。
    if (skipped.length) console.log(`[SKIPPED STILL REFERENCED - REVIEW MANUALLY IF PERSISTENT] ${skipped.join(', ')}`);
    for (const path of selected) {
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

module.exports = { collectReferencePaths, classifyReferences, processCleanupEntry, buildCleanupFailureUpdate, selectCleanupPaths, filterOrphansByAge };
if (require.main === module) main().catch((error) => { console.error('稽核中止：', error); process.exitCode = 1; });

const test = require('node:test');
const assert = require('node:assert/strict');
const { classifyReferences, processCleanupEntry, buildCleanupFailureUpdate, selectCleanupPaths, filterOrphansByAge } = require('./request-attachment-orphan-audit');

test('classifies parent, session, cleanup, orphan and broken references', () => {
  const result = classifyReferences(
    new Set(['formal', 'session', 'cleanup', 'orphan']),
    new Set(['formal', 'broken']),
    new Set(['session']),
    new Set(['cleanup'])
  );
  assert.deepEqual(result.formal, ['formal']);
  assert.deepEqual(result.sessions, ['session']);
  assert.deepEqual(result.cleanup, ['cleanup']);
  assert.deepEqual(result.orphans, ['orphan']);
  assert.deepEqual(result.brokenReferences, ['broken']);
});

test('processCleanupEntry cleans storage and queue without recording a failure', async () => {
  const calls = [];
  const cleaned = await processCleanupEntry({
    deleteStorage: async () => { calls.push('storage'); },
    deleteQueue: async () => { calls.push('queue'); },
    recordFailure: async (code) => { calls.push(code); },
  });
  assert.equal(cleaned, true);
  assert.deepEqual(calls, ['storage', 'queue']);
});

test('processCleanupEntry marks storage failures as storage-delete-failed and keeps the queue doc', async () => {
  const failures = [];
  let queueDeleted = false;
  const cleaned = await processCleanupEntry({
    deleteStorage: async () => { throw new Error('storage unavailable'); },
    deleteQueue: async () => { queueDeleted = true; },
    recordFailure: async (code, error) => { failures.push([code, error.message]); },
  });
  assert.equal(cleaned, false);
  assert.equal(queueDeleted, false);
  assert.deepEqual(failures, [['storage-delete-failed', 'storage unavailable']]);
});

test('processCleanupEntry marks queue failures as queue-delete-failed, not storage-delete-failed', async () => {
  const failures = [];
  const cleaned = await processCleanupEntry({
    deleteStorage: async () => {},
    // 刻意不帶 .code 的錯誤：舊實作會被 fallback 誤標為 storage-delete-failed。
    deleteQueue: async () => { throw new Error('firestore unavailable'); },
    recordFailure: async (code, error) => { failures.push([code, error.message]); },
  });
  assert.equal(cleaned, false);
  assert.deepEqual(failures, [['queue-delete-failed', 'firestore unavailable']]);
});

test('processCleanupEntry swallows recordFailure errors so the batch loop is not aborted', async () => {
  const cleaned = await processCleanupEntry({
    deleteStorage: async () => { throw new Error('storage unavailable'); },
    deleteQueue: async () => {},
    recordFailure: async () => { throw new Error('queue update failed'); },
  });
  assert.equal(cleaned, false);

  const cleanedQueuePath = await processCleanupEntry({
    deleteStorage: async () => {},
    deleteQueue: async () => { throw new Error('firestore unavailable'); },
    recordFailure: async () => { throw new Error('queue update failed'); },
  });
  assert.equal(cleanedQueuePath, false);
});

test('buildCleanupFailureUpdate writes attemptCount++, lastAttemptAt and the given lastErrorCode', () => {
  const fakeFieldValue = {
    increment: (n) => ({ op: 'increment', n }),
    serverTimestamp: () => ({ op: 'serverTimestamp' }),
  };
  for (const code of ['storage-delete-failed', 'queue-delete-failed']) {
    assert.deepEqual(buildCleanupFailureUpdate(fakeFieldValue, code), {
      attemptCount: { op: 'increment', n: 1 },
      lastAttemptAt: { op: 'serverTimestamp' },
      lastErrorCode: code,
    });
  }
});

test('buildCleanupFailureUpdate only writes the keys allowed by firestore.rules', () => {
  const { FieldValue } = require('firebase-admin/firestore');
  const payload = buildCleanupFailureUpdate(FieldValue, 'queue-delete-failed');
  assert.deepEqual(Object.keys(payload).sort(), ['attemptCount', 'lastAttemptAt', 'lastErrorCode']);
  assert.equal(payload.lastErrorCode, 'queue-delete-failed');
});

test('selectCleanupPaths skips queue paths still referenced by a parent in the same snapshot', () => {
  assert.deepEqual(
    selectCleanupPaths(new Set(['still-used', 'stale', 'also-stale']), new Set(['still-used'])),
    { selected: ['stale', 'also-stale'], skipped: ['still-used'] }
  );
  assert.deepEqual(selectCleanupPaths(new Set([]), new Set(['a'])), { selected: [], skipped: [] });
});

test('selectCleanupPaths also skips queue paths still held by an upload session', () => {
  assert.deepEqual(
    selectCleanupPaths(new Set(['in-session', 'stale']), new Set(), new Set(['in-session'])),
    { selected: ['stale'], skipped: ['in-session'] }
  );
});

test('filterOrphansByAge only deletes orphans older than the minimum age', () => {
  const now = Date.parse('2026-12-05T00:00:00Z');
  const created = new Map([
    ['old', '2026-12-01T00:00:00Z'],
    ['just-now', '2026-12-04T23:59:59Z'],
    ['unknown-age', undefined],
  ]);
  const { deletable, skippedRecent } = filterOrphansByAge(['old', 'just-now', 'unknown-age'], created, now);
  assert.deepEqual(deletable, ['old']);
  assert.deepEqual(skippedRecent, ['just-now', 'unknown-age']);
});

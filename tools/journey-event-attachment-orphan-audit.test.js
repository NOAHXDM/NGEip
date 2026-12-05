const test = require('node:test');
const assert = require('node:assert/strict');
const {
  collectReferencePaths,
  classifyReferences,
  buildCleanupFailureUpdate,
} = require('./journey-event-attachment-orphan-audit');

test('collects journey parent, session and cleanup queue paths from collection data', () => {
  const queueRef = { path: 'journeyEventAttachmentCleanupQueue/a3' };
  const { parentPaths, sessionPaths, queuePaths, queueByPath } = collectReferencePaths(
    [{ attachments: [{ storagePath: 'journey-event-attachments/u/e/s/a1' }, { storagePath: 'journey-event-attachments/u/e/s/a2' }] }],
    [{ plannedPaths: ['journey-event-attachments/u/e/s2/a4'] }],
    [{ attachment: { storagePath: 'journey-event-attachments/u/e/s/a3' }, ref: queueRef }, { attachment: {} }]
  );
  assert.deepEqual([...parentPaths], ['journey-event-attachments/u/e/s/a1', 'journey-event-attachments/u/e/s/a2']);
  assert.deepEqual([...sessionPaths], ['journey-event-attachments/u/e/s2/a4']);
  assert.deepEqual([...queuePaths], ['journey-event-attachments/u/e/s/a3']);
  assert.equal(queueByPath.get('journey-event-attachments/u/e/s/a3').ref, queueRef);
});

test('classifies journey storage objects against the collected references', () => {
  const { parentPaths, sessionPaths, queuePaths } = collectReferencePaths(
    [{ attachments: [{ storagePath: 'formal' }] }],
    [{ plannedPaths: ['session'] }],
    [{ attachment: { storagePath: 'cleanup' } }]
  );
  const result = classifyReferences(new Set(['formal', 'session', 'cleanup', 'orphan']), parentPaths, sessionPaths, queuePaths);
  assert.deepEqual(result.formal, ['formal']);
  assert.deepEqual(result.sessions, ['session']);
  assert.deepEqual(result.cleanup, ['cleanup']);
  assert.deepEqual(result.orphans, ['orphan']);
  assert.deepEqual(result.brokenReferences, []);
});

test('builds the shared cleanup failure update with the injected FieldValue', () => {
  const fieldValue = {
    increment: (operand) => `increment(${operand})`,
    serverTimestamp: () => 'serverTimestamp',
  };
  for (const code of ['storage-delete-failed', 'queue-delete-failed']) {
    assert.deepEqual(buildCleanupFailureUpdate(fieldValue, code), {
      attemptCount: 'increment(1)',
      lastAttemptAt: 'serverTimestamp',
      lastErrorCode: code,
    });
  }
});

test('builds the cleanup failure update with only the rules-allowed keys using real FieldValue', () => {
  const { FieldValue } = require('firebase-admin/firestore');
  const payload = buildCleanupFailureUpdate(FieldValue, 'queue-delete-failed');
  assert.deepEqual(Object.keys(payload).sort(), ['attemptCount', 'lastAttemptAt', 'lastErrorCode']);
  assert.equal(payload.lastErrorCode, 'queue-delete-failed');
});

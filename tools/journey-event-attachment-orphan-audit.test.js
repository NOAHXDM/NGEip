const test = require('node:test');
const assert = require('node:assert/strict');
const {
  collectReferencePaths,
  classifyReferences,
} = require('./journey-event-attachment-orphan-audit');

test('collects journey parent, session and cleanup queue paths from collection data', () => {
  const queueRef = { path: 'journeyEventAttachmentCleanupQueue/a3' };
  const { parentPaths, sessionPaths, queuePaths, queueByPath } = collectReferencePaths(
    [{ data: { attachments: [{ storagePath: 'journey-event-attachments/u/e/s/a1' }, { storagePath: 'journey-event-attachments/u/e/s/a2' }] } }],
    [{ data: { plannedPaths: ['journey-event-attachments/u/e/s2/a4'] } }],
    [{ data: { attachment: { storagePath: 'journey-event-attachments/u/e/s/a3' } }, ref: queueRef }, { data: { attachment: {} } }]
  );
  assert.deepEqual([...parentPaths], ['journey-event-attachments/u/e/s/a1', 'journey-event-attachments/u/e/s/a2']);
  assert.deepEqual([...sessionPaths], ['journey-event-attachments/u/e/s2/a4']);
  assert.deepEqual([...queuePaths], ['journey-event-attachments/u/e/s/a3']);
  assert.equal(queueByPath.get('journey-event-attachments/u/e/s/a3').ref, queueRef);
});

test('collectReferencePaths reads { data, ref } wrappers without clobbering a data field named ref', () => {
  const queueRef = { path: 'journeyEventAttachmentCleanupQueue/a3' };
  const { queuePaths, queueByPath } = collectReferencePaths(
    [{ data: { attachments: [{ storagePath: 'formal' }], ref: 'not-a-firestore-ref' } }],
    [],
    [{ data: { attachment: { storagePath: 'cleanup' } }, ref: queueRef }]
  );
  assert.deepEqual([...queuePaths], ['cleanup']);
  assert.equal(queueByPath.get('cleanup').ref, queueRef);
  assert.equal(queueByPath.get('cleanup').data.ref, undefined);
});

test('filterOrphansByAge boundary cases via the journey re-export', () => {
  const { filterOrphansByAge } = require('./journey-event-attachment-orphan-audit');
  const now = Date.parse('2026-12-05T00:00:00Z');
  const created = new Map([
    ['exactly-24h', '2026-12-04T00:00:00Z'],
    ['future', '2026-12-06T00:00:00Z'],
    ['garbage', 'not-a-date'],
  ]);
  const { deletable, skippedRecent } = filterOrphansByAge(['exactly-24h', 'future', 'garbage'], created, now);
  assert.deepEqual(deletable, ['exactly-24h']);
  assert.deepEqual(skippedRecent, ['future', 'garbage']);
});

test('classifies journey storage objects against the collected references', () => {
  const { parentPaths, sessionPaths, queuePaths } = collectReferencePaths(
    [{ data: { attachments: [{ storagePath: 'formal' }] } }],
    [{ data: { plannedPaths: ['session'] } }],
    [{ data: { attachment: { storagePath: 'cleanup' } } }]
  );
  const result = classifyReferences(new Set(['formal', 'session', 'cleanup', 'orphan']), parentPaths, sessionPaths, queuePaths);
  assert.deepEqual(result.formal, ['formal']);
  assert.deepEqual(result.sessions, ['session']);
  assert.deepEqual(result.cleanup, ['cleanup']);
  assert.deepEqual(result.orphans, ['orphan']);
  assert.deepEqual(result.brokenReferences, []);
});

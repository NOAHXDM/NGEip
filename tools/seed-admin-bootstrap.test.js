const test = require('node:test');
const assert = require('node:assert/strict');
const { parseArgs, pickBootstrapAdmin } = require('./seed-admin-bootstrap.cjs');

const ts = (ms) => ({ toMillis: () => ms });

test('挑最早到職的管理員', () => {
  assert.equal(pickBootstrapAdmin([{ uid: 'b', startDate: ts(200) }, { uid: 'a', startDate: ts(100) }]).uid, 'a');
});

test('沒有 startDate 的排最後，同時間以 uid 排序', () => {
  assert.equal(pickBootstrapAdmin([{ uid: 'x' }, { uid: 'c', startDate: ts(5) }]).uid, 'c');
  assert.equal(pickBootstrapAdmin([{ uid: 'z' }, { uid: 'y' }]).uid, 'y');
});

test('沒有管理員回傳 null', () => {
  assert.equal(pickBootstrapAdmin([]), null);
});

test('parseArgs：必須明確給合法專案 ID，缺值不可退回預設專案', () => {
  assert.deepEqual(parseArgs(['--project', 'my-prod-1', '--apply']), { projectId: 'my-prod-1', apply: true });
  assert.deepEqual(parseArgs(['--project', 'my-prod-1']), { projectId: 'my-prod-1', apply: false });
  assert.throws(() => parseArgs([]));
  assert.throws(() => parseArgs(['--apply', '--project']));
  assert.throws(() => parseArgs(['--project', '--apply']));
  assert.throws(() => parseArgs(['--project', 'Bad_ID']));
});

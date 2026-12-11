const test = require('node:test');
const assert = require('node:assert/strict');
const { pickBootstrapAdmin } = require('./seed-admin-bootstrap.cjs');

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

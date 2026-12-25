import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { runAll, runTask } from './verify.mjs';

const logDir = mkdtempSync(path.join(tmpdir(), 'ngeip-verify-test-'));
after(() => rmSync(logDir, { recursive: true, force: true }));

test('runTask 以結束碼判斷成敗並保留輸出', async () => {
  const passed = await runTask({ name: 'ok', command: 'echo hello' }, logDir);
  const failed = await runTask({ name: 'bad', command: 'echo broken >&2; exit 3' }, logDir);
  assert.equal(passed.passed, true);
  assert.equal(readFileSync(passed.logPath, 'utf8'), 'hello\n');
  assert.equal(failed.passed, false);
  assert.equal(readFileSync(failed.logPath, 'utf8'), 'broken\n');
});

test('runTask 逾時會終止整個程序群組並視為失敗', async () => {
  const result = await runTask({ name: 'hang', command: 'sleep 30 & sleep 30' }, logDir, 200);
  assert.equal(result.timedOut, true);
  assert.equal(result.passed, false);
  assert.ok(result.seconds < 5);
});

test('runTask 主程序結束後不等待殘留的子程序', async () => {
  const result = await runTask({ name: 'orphan', command: 'sleep 30 & exit 2' }, logDir);
  assert.equal(result.passed, false);
  assert.equal(result.timedOut, false);
  assert.ok(result.seconds < 5);
});

test('runAll 執行全部工作且不超過並行上限', async () => {
  let running = 0;
  let peak = 0;
  const results = await runAll([1, 2, 3, 4, 5], 2, async (task) => {
    peak = Math.max(peak, ++running);
    await new Promise((resolve) => setTimeout(resolve, 10));
    running--;
    return task;
  });
  assert.deepEqual(results.sort(), [1, 2, 3, 4, 5]);
  assert.equal(peak, 2);
});

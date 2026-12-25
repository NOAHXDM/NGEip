import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdirSync, mkdtempSync, readdirSync, rmSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { emulatorConfig, findFreePorts, removeExpiredConfigDirs, withSupportedJdk } from './run-with-emulators.mjs';

test('findFreePorts 為每個名稱配置不同的 port', async () => {
  const ports = await findFreePorts(['firestore', 'auth', 'hub']);
  assert.deepEqual(Object.keys(ports), ['firestore', 'auth', 'hub']);
  assert.equal(new Set(Object.values(ports)).size, 3);
});

test('emulatorConfig 只綁定本機並套用指定 port', () => {
  const { emulators } = emulatorConfig({ firestore: 1, websocket: 2, auth: 3, storage: 4, hub: 5, logging: 6 });
  assert.deepEqual(emulators.firestore, { host: '127.0.0.1', port: 1, websocketPort: 2 });
  assert.deepEqual(emulators.hub, { host: '127.0.0.1', port: 5 });
  for (const name of ['firestore', 'auth', 'storage', 'hub', 'logging']) assert.equal(emulators[name].host, '127.0.0.1');
});

test('withSupportedJdk 在預設 JDK 已支援時不改環境', () => {
  const env = { PATH: '/usr/bin' };
  assert.equal(withSupportedJdk(env, () => 21), env);
});

test('withSupportedJdk 在預設 JDK 過舊時改用 Homebrew 的 JDK 21', () => {
  const majors = { java: 17, '/usr/local/opt/openjdk@21/bin/java': 21 };
  const env = withSupportedJdk({ PATH: '/usr/bin' }, (java) => majors[java] ?? 0);
  assert.equal(env.JAVA_HOME, '/usr/local/opt/openjdk@21');
  assert.equal(env.PATH, '/usr/local/opt/openjdk@21/bin:/usr/bin');
});

test('withSupportedJdk 找不到支援的 JDK 時說明安裝方式', () => {
  assert.throws(() => withSupportedJdk({ PATH: '' }, () => 17), /brew install openjdk@21/);
});

test('removeExpiredConfigDirs 只刪除超過 24 小時的 Emulator 暫存資料夾', (t) => {
  const parentDir = mkdtempSync(path.join(tmpdir(), 'run-with-emulators-test-'));
  t.after(() => rmSync(parentDir, { recursive: true, force: true }));
  const now = Date.now();
  const addDir = (name, ageHours) => {
    const dir = path.join(parentDir, name);
    mkdirSync(dir);
    writeFileSync(path.join(dir, 'firestore-debug.log'), '');
    const modifiedAt = new Date(now - ageHours * 60 * 60 * 1000);
    utimesSync(dir, modifiedAt, modifiedAt);
  };
  addDir('ngeip-emulators-expired', 25);
  addDir('ngeip-emulators-recent', 23);
  addDir('other-expired', 25);
  writeFileSync(path.join(parentDir, 'ngeip-emulators-file'), '');
  symlinkSync(path.join(parentDir, 'other-expired'), path.join(parentDir, 'ngeip-emulators-link'));
  utimesSync(path.join(parentDir, 'ngeip-emulators-file'), new Date(0), new Date(0));

  removeExpiredConfigDirs(parentDir, now);

  assert.deepEqual(readdirSync(parentDir).sort(), ['ngeip-emulators-file', 'ngeip-emulators-link', 'ngeip-emulators-recent', 'other-expired']);
});

function isRunning(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

test('killLeftoversWhenThisProcessExits 在執行程序被強制終止後清掉群組與其他群組的 Emulator', async (t) => {
  const marker = `leftover-test-${process.pid}`;
  const runner = spawn(process.execPath, ['--input-type=module', '-e', `
    import { spawn } from 'node:child_process';
    import { killLeftoversWhenThisProcessExits } from ${JSON.stringify(new URL('./run-with-emulators.mjs', import.meta.url).href)};
    const start = (...args) => spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)', ...args], { detached: true, stdio: 'ignore' }).pid;
    const pids = [start(), start('${marker}'), start('unrelated')];
    killLeftoversWhenThisProcessExits(pids[0], '${marker}');
    console.log(JSON.stringify(pids));
    setInterval(() => {}, 1000);
  `], { stdio: ['ignore', 'pipe', 'inherit'] });
  const [output] = await once(runner.stdout, 'data');
  const [groupLeader, emulator, unrelated] = JSON.parse(output);
  t.after(() => [groupLeader, emulator, unrelated].filter(isRunning).forEach((pid) => process.kill(pid, 'SIGKILL')));

  runner.kill('SIGKILL');
  for (let attempt = 0; attempt < 200 && (isRunning(groupLeader) || isRunning(emulator)); attempt += 1) await delay(50);

  assert.deepEqual([groupLeader, emulator, unrelated].map(isRunning), [false, false, true]);
});

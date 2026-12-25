import assert from 'node:assert/strict';
import { test } from 'node:test';
import { emulatorConfig, findFreePorts, withSupportedJdk } from './run-with-emulators.mjs';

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

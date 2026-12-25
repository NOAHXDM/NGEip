import assert from 'node:assert/strict';
import { test } from 'node:test';
import { emulatorConfig, findFreePorts } from './run-with-emulators.mjs';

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

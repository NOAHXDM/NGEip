import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { resolveFunctionsLock, sameLockedVersions, seedFunctionsLock } from './functions-lockfile.mjs';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const functionsPackage = {
  name: 'ngeip-functions',
  version: '1.0.0',
  private: true,
  main: 'lib/index.js',
  engines: { node: '22' },
  scripts: { build: 'tsc' },
  dependencies: { 'firebase-admin': '^14.6.0' },
  devDependencies: { typescript: '~5.8.0' },
};

const rootLock = {
  name: 'angular-eip',
  lockfileVersion: 3,
  packages: {
    '': { name: 'angular-eip', workspaces: ['functions'] },
    functions: { name: 'ngeip-functions', version: '1.0.0' },
    'functions/node_modules/@types/express': { version: '5.0.0', dev: true },
    'node_modules/@types/express': { version: '4.17.21', dev: true },
    'node_modules/firebase-admin': { version: '14.6.0', devOptional: true, peer: true },
    'node_modules/fsevents': { version: '2.3.3', optional: true, dev: true },
    'node_modules/ngeip-functions': { resolved: 'functions', link: true },
  },
};

test('seedFunctionsLock 以 functions 的 package.json 作為根套件', () => {
  assert.deepEqual(seedFunctionsLock(rootLock, functionsPackage).packages[''], {
    name: 'ngeip-functions',
    version: '1.0.0',
    dependencies: { 'firebase-admin': '^14.6.0' },
    devDependencies: { typescript: '~5.8.0' },
    engines: { node: '22' },
  });
});

test('seedFunctionsLock 以 workspace 內的版本優先於根目錄 hoist 的版本', () => {
  const { packages } = seedFunctionsLock(rootLock, functionsPackage);
  assert.equal(packages['node_modules/@types/express'].version, '5.0.0');
  assert.equal(packages['functions/node_modules/@types/express'], undefined);
});

test('seedFunctionsLock 略過 workspace 連結並移除根目錄的依賴分類', () => {
  const { packages, name, lockfileVersion } = seedFunctionsLock(rootLock, functionsPackage);
  assert.equal(name, 'ngeip-functions');
  assert.equal(lockfileVersion, 3);
  assert.equal(packages['node_modules/ngeip-functions'], undefined);
  assert.equal(packages.functions, undefined);
  assert.deepEqual(packages['node_modules/firebase-admin'], { version: '14.6.0' });
  assert.deepEqual(packages['node_modules/fsevents'], { version: '2.3.3', optional: true });
});

test('resolveFunctionsLock 鎖定與根目錄 package-lock.json 相同的 Firebase SDK 版本', () => {
  const root = JSON.parse(readFileSync(path.join(rootDir, 'package-lock.json'), 'utf8')).packages;
  const versionInRoot = (name) =>
    (root[`functions/node_modules/${name}`] ?? root[`node_modules/${name}`]).version;
  const { packages } = JSON.parse(resolveFunctionsLock(rootDir));
  for (const name of ['firebase-functions', 'firebase-admin', '@google-cloud/firestore']) {
    assert.equal(packages[`node_modules/${name}`].version, versionInRoot(name), name);
  }
  assert.equal(packages['node_modules/@angular/core'], undefined);
});

test('sameLockedVersions 只比較版本鎖定，不受欄位與格式差異影響', () => {
  const entry = { version: '7.4.0', resolved: 'https://r/f-7.4.0.tgz', integrity: 'sha512-a' };
  const lock = (packages) => JSON.stringify({ packages: { '': { name: 'f' }, ...packages } });
  const base = lock({ 'node_modules/firebase-functions': entry });
  assert.equal(
    sameLockedVersions(
      base,
      JSON.stringify(JSON.parse(lock({ 'node_modules/firebase-functions': { ...entry, license: 'MIT', peer: true } })), null, 2),
    ),
    true,
  );
  assert.equal(
    sameLockedVersions(base, lock({ 'node_modules/firebase-functions': { ...entry, version: '7.4.1' } })),
    false,
  );
  assert.equal(
    sameLockedVersions(base, lock({ 'node_modules/firebase-functions': entry, 'node_modules/extra': entry })),
    false,
  );
});

test('sameLockedVersions 偵測 functions 直接依賴的版本範圍變動', () => {
  const entry = { version: '7.4.0', resolved: 'https://r/f-7.4.0.tgz', integrity: 'sha512-a' };
  const lock = (range) =>
    JSON.stringify({
      packages: {
        '': { name: 'f', dependencies: { 'firebase-functions': range } },
        'node_modules/firebase-functions': entry,
      },
    });
  assert.equal(sameLockedVersions(lock('^7.4.0'), lock('^7.4.0')), true);
  assert.equal(sameLockedVersions(lock('^7.4.0'), lock('~7.4.0')), false);
});

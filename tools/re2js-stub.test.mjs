import assert from 'node:assert/strict';
import { readFileSync, readdirSync, realpathSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const requireFromRoot = createRequire(path.join(rootDir, 'package.json'));
const firestorePackagePath = requireFromRoot.resolve('@firebase/firestore/package.json');
const firestoreDist = path.join(path.dirname(firestorePackagePath), 'dist');
const browserBundles = readdirSync(firestoreDist)
  .filter((file) => file.endsWith('.esm.js'))
  .map((file) => readFileSync(path.join(firestoreDist, file), 'utf8'));

function classesUsingRe2js(source) {
  let currentClass = null;
  const users = [];
  for (const line of source.split('\n')) {
    if (/^\S/.test(line) && !line.startsWith('}')) currentClass = line.match(/^class (\w+)/)?.[1] ?? line;
    if (/\bRE2JS\b/.test(line) && !line.startsWith('import ')) users.push(currentClass);
  }
  return users;
}

test('@firebase/firestore 解析到的 re2js 是本專案的 stub', () => {
  const resolved = createRequire(firestorePackagePath).resolve('re2js');
  assert.equal(realpathSync(resolved), realpathSync(path.join(rootDir, 'tools/re2js-stub/index.js')));
});

test('stub 被呼叫時說明原因與移除方式', async () => {
  const { RE2JS } = await import('re2js');
  assert.throws(() => RE2JS.compile('a'), /pipelines.*移除 package\.json/s);
});

test('@firebase/firestore 只在 pipelines 的 like 與 regex 求值使用 re2js', () => {
  assert.deepEqual(browserBundles.flatMap(classesUsingRe2js).sort(), [
    '__PRIVATE_CoreLike',
    '__PRIVATE_CoreRegexContains',
    '__PRIVATE_CoreRegexMatch',
  ]);
  const importedNames = browserBundles.flatMap((source) =>
    [...source.matchAll(/^import (.*?)\s*from ['"]re2js['"]/gm)].map(([, names]) => names),
  );
  assert.deepEqual(importedNames, ['{ RE2JS }']);
});

test('前端沒有使用 Firestore pipelines', () => {
  const sourceDir = path.join(rootDir, 'src');
  const users = readdirSync(sourceDir, { recursive: true })
    .filter((file) => file.endsWith('.ts'))
    .filter((file) => /firestore\/(lite\/)?pipelines/.test(readFileSync(path.join(sourceDir, file), 'utf8')));
  assert.deepEqual(users, []);
});

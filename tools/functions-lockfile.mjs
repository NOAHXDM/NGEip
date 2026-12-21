import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const WORKSPACE_PREFIX = 'functions/';
const DEPENDENCY_FLAGS = ['dev', 'devOptional', 'peer'];

export function seedFunctionsLock(rootLock, functionsPackage) {
  const { name, version, dependencies, devDependencies, engines } = functionsPackage;
  const packages = { '': { name, version, dependencies, devDependencies, engines } };
  const workspaceEntries = Object.entries(rootLock.packages).filter(([key]) =>
    key.startsWith(`${WORKSPACE_PREFIX}node_modules/`),
  );
  const hoistedEntries = Object.entries(rootLock.packages).filter(([key]) =>
    key.startsWith('node_modules/'),
  );
  for (const [key, entry] of workspaceEntries) {
    packages[key.slice(WORKSPACE_PREFIX.length)] = withoutDependencyFlags(entry);
  }
  for (const [key, entry] of hoistedEntries) {
    if (entry.link || packages[key]) continue;
    packages[key] = withoutDependencyFlags(entry);
  }
  return { name, version, lockfileVersion: rootLock.lockfileVersion, requires: true, packages };
}

function withoutDependencyFlags(entry) {
  const copy = { ...entry };
  for (const flag of DEPENDENCY_FLAGS) delete copy[flag];
  return copy;
}

export function lockedVersions(lockText) {
  const { '': root, ...installed } = JSON.parse(lockText).packages;
  const byPath = Object.keys(installed)
    .sort()
    .map((key) => {
      const { version, resolved, integrity } = installed[key];
      return [key, { version, resolved, integrity }];
    });
  return {
    dependencies: sortedRanges(root?.dependencies),
    devDependencies: sortedRanges(root?.devDependencies),
    packages: Object.fromEntries(byPath),
  };
}

function sortedRanges(ranges = {}) {
  return Object.fromEntries(Object.keys(ranges).sort().map((name) => [name, ranges[name]]));
}

export function sameLockedVersions(actualText, expectedText) {
  return (
    JSON.stringify(lockedVersions(actualText)) === JSON.stringify(lockedVersions(expectedText))
  );
}

export function resolveFunctionsLock(rootDir) {
  const read = (file) => JSON.parse(readFileSync(path.join(rootDir, file), 'utf8'));
  const functionsPackage = read('functions/package.json');
  const workDir = mkdtempSync(path.join(tmpdir(), 'functions-lock-'));
  try {
    writeFileSync(path.join(workDir, 'package.json'), JSON.stringify(functionsPackage, null, 2));
    writeFileSync(
      path.join(workDir, 'package-lock.json'),
      JSON.stringify(seedFunctionsLock(read('package-lock.json'), functionsPackage), null, 2),
    );
    execFileSync(
      'npm',
      ['install', '--package-lock-only', '--ignore-scripts', '--no-audit', '--no-fund', '--prefer-offline'],
      { cwd: workDir, stdio: ['ignore', 'ignore', 'inherit'] },
    );
    return readFileSync(path.join(workDir, 'package-lock.json'), 'utf8');
  } finally {
    rmSync(workDir, { recursive: true, force: true });
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const target = path.join(rootDir, 'functions/package-lock.json');
  const expected = resolveFunctionsLock(rootDir);
  if (!process.argv.includes('--check')) {
    writeFileSync(target, expected);
    console.log('已由根目錄 package-lock.json 產生 functions/package-lock.json');
  } else if (!sameLockedVersions(readFileSync(target, 'utf8'), expected)) {
    console.error('functions/package-lock.json 與根目錄 package-lock.json 不一致，請執行 npm run functions:lock');
    process.exit(1);
  } else {
    console.log('functions/package-lock.json 與根目錄一致');
  }
}

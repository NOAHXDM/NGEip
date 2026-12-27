import { spawn } from 'node:child_process';
import { createWriteStream, mkdtempSync, readFileSync } from 'node:fs';
import { availableParallelism, tmpdir, totalmem } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const TASK_TIMEOUT_MS = 90_000;
const FAILURE_LOG_LINES = 60;
const MAX_CONCURRENCY = 6;
const GROUP_ALREADY_EXITING = new Set(['ESRCH', 'EPERM']);
const CORES_PER_TASK = 2;
const MEMORY_PER_TASK_BYTES = 5 * 1024 ** 3;

const functionsBuild = { name: 'functions:build', command: 'npm run functions:build' };

const independentTasks = [
  'test:evaluation-integration',
  'build',
  'test:journey-integration',
  'test:meal-integration',
  'test -- --watch=false',
  'test:attachment-rules',
  'test:journey-rules',
  'test:users-rules',
  'test:member-access-rules',
  'test:system-config-rules',
  'test:attendance-rules',
  'test:subsidy-rules',
  'test:attachment-audit',
  'test:journey-audit',
  'test:functions-lock',
  'functions:lock:check',
  'test:re2js-stub',
  'test:material-icons',
  'test:docs-check',
  'docs:check',
  'test:emulator-runner',
].map((script) => ({ name: script.split(' ')[0], command: `npm run ${script}` }));

const typecheck = { name: 'typecheck', command: 'npx tsc -p tsconfig.spec.json --noEmit' };

const tasksUsingFunctionsBuild = [
  { name: 'test:duty-roster', command: 'npm run test:duty-roster:prebuilt' },
  { name: 'test:user-account', command: 'npm run test:user-account:prebuilt' },
  { name: 'test:jsm-weekly', command: 'npm run test:jsm-weekly:prebuilt' },
  { name: 'functions:test', command: 'npm --prefix functions run test:prebuilt' },
  { name: 'test:jsm-weekly-deployment', command: 'npm run test:jsm-weekly-deployment:prebuilt' },
];

export const allTasks = [functionsBuild, ...tasksUsingFunctionsBuild, ...independentTasks, typecheck];

export function runTask({ name, command }, logDir, timeoutMs = TASK_TIMEOUT_MS) {
  const logPath = path.join(logDir, `${name.replaceAll(':', '-')}.log`);
  const startedAt = Date.now();
  return new Promise((resolve) => {
    const log = createWriteStream(logPath);
    const child = spawn(command, { shell: true, detached: true, stdio: ['ignore', 'pipe', 'pipe'] });
    let timedOut = false;
    const killGroup = (signal) => {
      try {
        process.kill(-child.pid, signal);
      } catch (error) {
        if (!GROUP_ALREADY_EXITING.has(error.code)) throw error;
      }
    };
    const stop = () => killGroup('SIGTERM');
    process.once('exit', stop);
    const timer = setTimeout(() => {
      timedOut = true;
      killGroup('SIGKILL');
    }, timeoutMs);
    child.stdout.pipe(log, { end: false });
    child.stderr.pipe(log, { end: false });
    let exitCode = null;
    child.once('error', (error) => log.write(`無法啟動：${error.message}\n`));
    child.once('exit', (code) => {
      exitCode = code;
      killGroup('SIGKILL');
    });
    child.once('close', () => {
      clearTimeout(timer);
      process.off('exit', stop);
      log.end(() => resolve({
        name,
        logPath,
        timedOut,
        passed: exitCode === 0 && !timedOut,
        seconds: (Date.now() - startedAt) / 1000,
      }));
    });
  });
}

export function concurrencyFor(cores, memoryBytes) {
  const affordable = Math.floor(Math.min(cores / CORES_PER_TASK, memoryBytes / MEMORY_PER_TASK_BYTES));
  return Math.min(MAX_CONCURRENCY, Math.max(1, affordable));
}

export async function runAll(tasks, limit, run) {
  const queue = [...tasks];
  const results = [];
  await Promise.all(Array.from({ length: Math.min(limit, queue.length) }, async () => {
    while (queue.length) results.push(await run(queue.shift()));
  }));
  return results;
}

function report(result) {
  const status = result.timedOut ? '逾時' : result.passed ? '通過' : '失敗';
  console.log(`${status}  ${result.seconds.toFixed(1).padStart(5)}s  ${result.name}`);
  if (result.passed) return;
  console.log(readFileSync(result.logPath, 'utf8').split('\n').slice(-FAILURE_LOG_LINES).join('\n'));
  console.log(`完整紀錄：${result.logPath}`);
}

async function main() {
  const logDir = mkdtempSync(path.join(tmpdir(), 'ngeip-verify-'));
  const startedAt = Date.now();
  for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => process.exit(1));
  const run = async (task) => {
    const result = await runTask(task, logDir);
    report(result);
    return result;
  };
  const build = await run(functionsBuild);
  const tasks = [...(build.passed ? tasksUsingFunctionsBuild : []), ...independentTasks, typecheck];
  const concurrency = concurrencyFor(availableParallelism(), totalmem());
  const results = [build, ...await runAll(tasks, concurrency, run)];
  const failed = results.filter((result) => !result.passed);
  console.log(`\n${results.length - failed.length}/${results.length} 通過，${((Date.now() - startedAt) / 1000).toFixed(1)}s，紀錄：${logDir}`);
  if (!build.passed) console.log(`因 functions:build 失敗而略過：${tasksUsingFunctionsBuild.map((task) => task.name).join('、')}`);
  if (failed.length) console.log(`未通過：${failed.map((result) => result.name).join('、')}`);
  return failed.length ? 1 : 0;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) process.exitCode = await main();

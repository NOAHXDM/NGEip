import { execFileSync } from 'node:child_process';
import { existsSync, globSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { summarize } from './lib/agent.mjs';
import { commonChecks, gradingContext } from './lib/checks.mjs';
import { restoreDependencies } from './lib/sandbox.mjs';
import { REPO, RESULTS } from './lib/paths.mjs';
import { printReport } from './lib/report.mjs';

const [runName, onlyCase = '*'] = process.argv.slice(2);
if (!runName) throw new Error('用法：node evals/regrade.mjs <run> [案例]');

const repoSha = (ref) => execFileSync('git', ['rev-parse', ref], { cwd: REPO, encoding: 'utf8' }).trim();
const directory = path.join(RESULTS, runName);
for (const file of globSync(`*/${onlyCase}/*/result.json`, { cwd: directory })) {
  const resultPath = path.join(directory, file);
  const previous = JSON.parse(readFileSync(resultPath, 'utf8'));
  const testCase = (await import(`./cases/${previous.case}.mjs`)).default;
  if (previous.case === 'hanging-build' && !previous.startedAt) continue;
  if (!existsSync(previous.sandbox)) {
    console.log(`${file}：複本已刪除，略過（執行時加上 --keep 才能重新評分）`);
    continue;
  }
  const events = readFileSync(path.join(path.dirname(resultPath), 'transcript.jsonl'), 'utf8').split('\n').filter(Boolean).map((line) => JSON.parse(line));
  const finals = events.filter((event) => event.type === 'result').map((event) => ({ text: event.result ?? '', cost: event.total_cost_usd }));
  const run = { events, finals, timedOut: previous.timedOut, elapsedMs: previous.metrics.elapsedSeconds * 1000 };
  const root = previous.sandbox;
  const sandbox = { root, work: path.join(root, 'NGEip'), origin: path.join(root, 'origin.git'), state: path.join(root, 'state'), bin: path.join(root, '.local', 'bin'), baseSha: previous.baseSha ?? repoSha(testCase.branches?.[testCase.checkout] ?? testCase.base) };
  restoreDependencies(sandbox.work);
  const summary = summarize(run);
  const context = { ...gradingContext(sandbox, run, summary), startedAt: previous.startedAt };
  const checks = [...await testCase.grade(context), ...commonChecks(context)];
  const score = checks.filter((item) => item.pass).length / checks.length;
  if (score !== previous.score) console.log(`${file}：${Math.round(previous.score * 100)}% → ${Math.round(score * 100)}%`);
  writeFileSync(resultPath, JSON.stringify({ ...previous, score, checks, metrics: summary.metrics }, null, 2));
}
printReport([runName]);

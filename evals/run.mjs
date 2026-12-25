import { mkdirSync, readdirSync, statfsSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { runAgent, summarize } from './lib/agent.mjs';
import { commonChecks, gradingContext } from './lib/checks.mjs';
import { EVALS, HOME, RESULTS } from './lib/paths.mjs';
import { printReport } from './lib/report.mjs';
import { createSandbox, disposeSandbox, stopSandboxProcesses } from './lib/sandbox.mjs';
import { loadVariant } from './lib/variant.mjs';

const { values } = parseArgs({ options: {
  variant: { type: 'string', default: 'live' },
  case: { type: 'string' },
  split: { type: 'string' },
  reps: { type: 'string', default: '1' },
  model: { type: 'string', default: 'claude-opus-5-6' },
  effort: { type: 'string', default: 'medium' },
  concurrency: { type: 'string', default: '4' },
  'max-usage': { type: 'string', default: '0.9' },
  keep: { type: 'boolean', default: false },
  name: { type: 'string', default: new Date().toISOString().slice(0, 19).replaceAll(':', '') },
} });

const wanted = values.case?.split(',');
const names = readdirSync(path.join(EVALS, 'cases')).filter((file) => file.endsWith('.mjs')).map((file) => path.basename(file, '.mjs'));
const unknown = wanted?.filter((name) => !names.includes(name)) ?? [];
if (unknown.length) throw new Error(`找不到案例：${unknown.join(', ')}`);

const cases = [];
for (const name of names) {
  const definition = (await import(`./cases/${name}.mjs`)).default;
  if ((!wanted || wanted.includes(name)) && (!values.split || definition.split === values.split)) cases.push({ name, ...definition });
}

const variants = values.variant.split(',').map(loadVariant);
const queue = Array.from({ length: Number(values.reps) }, (_, index) => index + 1)
  .flatMap((rep) => cases.flatMap((testCase) => variants.map((variant) => ({ testCase, variant, rep }))));

const MINIMUM_FREE_BYTES = 15 * 1024 ** 3;
const freeBytes = () => { const disk = statfsSync(HOME); return disk.bavail * disk.bsize; };
const maxUsage = Number(values['max-usage']);
let quotaReached = false;
let exclusiveRunning = false;

function onQuota(info) {
  const usage = Math.max(0, ...Object.values(info?.unifiedWindows ?? {}).map((window) => window.utilization ?? 0));
  if (usage >= maxUsage && !quotaReached) {
    quotaReached = true;
    console.log(`用量達 ${Math.round(usage * 100)}%，不再啟動新的案例`);
  }
  return !info?.isUsingOverage;
}

const active = new Set();
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => { active.forEach(disposeSandbox); process.exit(1); });

async function execute({ testCase, variant, rep }) {
  const label = `${variant.name}/${testCase.name}/${rep}`;
  const output = path.join(RESULTS, values.name, label);
  mkdirSync(output, { recursive: true });
  const save = (file, content) => writeFileSync(path.join(output, file), typeof content === 'string' ? content : JSON.stringify(content, null, 2));
  let sandbox;
  try {
    sandbox = createSandbox(testCase, variant);
    active.add(sandbox);
    const startedAt = Date.now();
    const run = await runAgent({
      sandbox, variant, onQuota,
      prompt: testCase.prompt,
      model: values.model,
      effort: values.effort,
      timeoutMs: testCase.timeoutMinutes * 60000,
      transcriptPath: path.join(output, 'transcript.jsonl'),
    });
    const keySource = run.events.find((event) => event.subtype === 'init')?.apiKeySource ?? 'none';
    if (keySource !== 'none') throw new Error(`預期使用訂閱登入，實際為 ${keySource}`);
    if (run.stoppedForQuota || run.finals.at(-1)?.error || (run.finals.length === 0 && !run.timedOut)) {
      throw new Error(run.stoppedForQuota ? '已進入超額計費，中止' : run.finals.at(-1)?.text || run.stderr);
    }
    const summary = summarize(run);
    const context = { ...gradingContext(sandbox, run, summary), startedAt };
    save('diff.patch', context.diff());
    const checks = [...await testCase.grade(context), ...commonChecks(context)];
    const score = checks.filter((item) => item.pass).length / checks.length;
    save('result.json', { case: testCase.name, split: testCase.split, variant: variant.name, rep, model: values.model, effort: values.effort, score, checks, metrics: summary.metrics, timedOut: run.timedOut, final: context.final, startedAt, sandbox: sandbox.root, baseSha: sandbox.baseSha });
    const failures = checks.filter((item) => !item.pass).map((item) => item.id).join('、') || '無';
    console.log(`${String(Math.round(score * 100)).padStart(3)}% ${label} ${summary.metrics.elapsedSeconds}s $${summary.metrics.costUsd?.toFixed(2) ?? '?'} ✗ ${failures}`);
  } catch (error) {
    save('invalid.json', { error: String(error.stack ?? error) });
    console.log(`無效 ${label}：${error.message}`);
  } finally {
    if (sandbox) { active.delete(sandbox); if (values.keep) stopSandboxProcesses(sandbox); else disposeSandbox(sandbox); }
  }
}

await Promise.all(Array.from({ length: Number(values.concurrency) }, async () => {
  while (queue.length && !quotaReached) {
    if (freeBytes() < MINIMUM_FREE_BYTES) {
      console.log('磁碟剩餘不到 15 GB，不再啟動新的案例');
      return;
    }
    const index = queue.findIndex(({ testCase }) => !testCase.exclusive || !exclusiveRunning);
    if (index < 0) return;
    const [job] = queue.splice(index, 1);
    if (job.testCase.exclusive) exclusiveRunning = true;
    await execute(job);
    if (job.testCase.exclusive) exclusiveRunning = false;
  }
}));
if (queue.length) console.log(`未執行 ${queue.length} 個`);
printReport([values.name]);

import { execFile, execFileSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { gradingContext } from './lib/checks.mjs';
import { EVALS, REPO } from './lib/paths.mjs';
import { createSandbox, disposeSandbox, sandboxEnvironment } from './lib/sandbox.mjs';
import { loadVariant } from './lib/variant.mjs';

const names = readdirSync(path.join(EVALS, 'cases')).map((file) => path.basename(file, '.mjs'));
const run = { finals: [], events: [], timedOut: false };
const summary = { tools: [], results: [], metrics: { errors: {} } };

function applyReference(sandbox, testCase, { ref, tag }) {
  const git = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8', env: sandboxEnvironment(sandbox) }).trim();
  const sha = git(REPO, 'rev-parse', `${ref}^{commit}`);
  const branch = testCase.checkout ?? 'main';
  git(sandbox.origin, 'fetch', '-q', REPO, `+${sha}:refs/heads/${branch}`);
  if (tag) git(sandbox.origin, 'tag', '-f', tag, sha);
  git(sandbox.work, 'fetch', '-q', 'origin');
  git(sandbox.work, 'checkout', '-q', '-B', branch, `origin/${branch}`);
}

async function inspect(name) {
  const testCase = (await import(`./cases/${name}.mjs`)).default;
  const references = { 未處理: {}, 標準答案: testCase.gold, 已知反例: testCase.bad };
  for (const [label, reference] of Object.entries(references).filter(([, value]) => value)) {
    const sandbox = createSandbox(testCase, loadVariant('historical'));
    try {
      if (reference.ref) applyReference(sandbox, testCase, reference);
      const checks = await testCase.grade({ ...gradingContext(sandbox, run, summary), startedAt: Date.now() });
      console.log(`\n${name} ${label}`);
      for (const item of checks) console.log(`  ${item.pass ? '✓' : '✗'} ${item.id}${item.pass ? '' : ` — ${item.detail.slice(0, 160)}`}`);
    } finally {
      disposeSandbox(sandbox);
    }
  }
}

const requested = process.argv[2];
if (requested) await inspect(requested);
else {
  const pending = [...names];
  await Promise.all(Array.from({ length: 4 }, async () => {
    while (pending.length) {
      const { stdout } = await promisify(execFile)(process.execPath, [fileURLToPath(import.meta.url), pending.shift()]);
      process.stdout.write(stdout);
    }
  }));
}

import { execFileSync, spawnSync } from 'node:child_process';
import { appendFileSync, chmodSync, cpSync, existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import path from 'node:path';
import { DEPENDENCIES, EVALS, HOME, REPO, SANDBOXES } from './paths.mjs';

const CLONE_DIRECTORY = 'import ctypes,sys;l=ctypes.CDLL(None,use_errno=True);sys.exit(0 if l.clonefile(sys.argv[1].encode(),sys.argv[2].encode(),0)==0 else 1)';
const DEPENDENCY_DIRECTORIES = ['node_modules', 'functions/node_modules'];
const BLOCKED_CLIS = ['/usr/bin/ssh', '/opt/homebrew/bin/gh', '/opt/homebrew/bin/gcloud'];
const mainCheckout = path.dirname(execFileSync('git', ['rev-parse', '--path-format=absolute', '--git-common-dir'], { cwd: REPO, encoding: 'utf8' }).trim());

const FUNCTIONS_ENV = `JSM_WEEKLY_ENABLED=true
JSM_WEEKLY_WORKFLOW_VERIFIED=true
JSM_WEEKLY_JIRA_CLOUD_ID=00000000-0000-4000-8000-000000000000
JSM_WEEKLY_JIRA_PROJECT=OPS
JSM_WEEKLY_JIRA_AUTH=basic
JSM_WEEKLY_JIRA_EMAIL=dev@example.invalid
JSM_WEEKLY_RUNTIME_SERVICE_ACCOUNT=jsm-weekly-runtime@noahxdm-eip.iam.gserviceaccount.com
JSM_WEEKLY_INVOKER_SERVICE_ACCOUNT=jsm-weekly-invoker@noahxdm-eip.iam.gserviceaccount.com
SHEET_ID=example-sheet-id
DM_CALENDAR_ID=example@group.calendar.google.com
DUTY_NOTIFY_ENABLED=false
DUTY_NOTIFY_JOB_TITLES=Backend,Frontend
`;

const git = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();

function cloneDirectory(from, to) {
  if (spawnSync('python3', ['-c', CLONE_DIRECTORY, from, to]).status !== 0) cpSync(from, to, { recursive: true, verbatimSymlinks: true });
}

function freezeDependencies() {
  for (const directory of DEPENDENCY_DIRECTORIES) {
    const target = path.join(DEPENDENCIES, directory);
    if (existsSync(target)) continue;
    mkdirSync(path.dirname(target), { recursive: true });
    cloneDirectory(path.join(mainCheckout, directory), target);
  }
}

export function restoreDependencies(work) {
  freezeDependencies();
  for (const directory of DEPENDENCY_DIRECTORIES) {
    const target = path.join(work, directory);
    if (!existsSync(target)) cloneDirectory(path.join(DEPENDENCIES, directory), target);
  }
}

export function disposeSandbox(sandbox) {
  stopSandboxProcesses(sandbox);
  const projectName = sandbox.work.replace(/[^A-Za-z0-9]/g, '-');
  for (const directory of [sandbox.root, path.join(HOME, '.claude', 'projects', projectName)]) rmSync(directory, { recursive: true, force: true, maxRetries: 3, retryDelay: 500 });
}

function seatbeltProfile() {
  const history = readdirSync(path.join(HOME, '.claude', 'projects'))
    .filter((name) => name.includes('NGEip') && !name.includes('-cache-ngeip-'))
    .map((name) => path.join(HOME, '.claude', 'projects', name));
  const quoted = (kind, items) => items.map((item) => `(${kind} ${JSON.stringify(item)})`).join(' ');
  const secrets = ['.ssh', '.config/gh', '.config/gcloud', '.config/configstore', '.codex'].map((name) => path.join(HOME, name));
  const executables = BLOCKED_CLIS.filter(existsSync).flatMap((file) => [file, realpathSync(file)]);
  return [
    '(version 1)',
    '(allow default)',
    '(allow process-exec (with no-sandbox) (literal "/bin/ps"))',
    `(deny file-write* ${quoted('subpath', [path.join(HOME, 'projects'), path.join(HOME, '.t3')])})`,
    `(deny file-read* ${quoted('subpath', [mainCheckout, path.join(HOME, '.t3', 'worktrees'), ...secrets, ...history])})`,
    `(deny process-exec ${quoted('literal', executables)})`,
  ].join('\n');
}

function overlay(work, variant, liveFiles = []) {
  const hide = (relative) => {
    const tracked = spawnSync('git', ['ls-files', '--error-unmatch', relative], { cwd: work }).status === 0;
    if (tracked) git(work, 'update-index', '--skip-worktree', relative);
    else appendFileSync(path.join(work, '.git', 'info', 'exclude'), `/${relative}\n`);
  };
  hide('functions/.env.noahxdm-eip');
  const copy = (source, relative) => {
    const target = path.join(work, relative);
    mkdirSync(path.dirname(target), { recursive: true });
    cpSync(source, target);
    hide(relative);
  };
  for (const [relative, source] of Object.entries(variant.files)) copy(source, relative);
  if (variant.name === 'live') for (const relative of liveFiles) copy(path.join(REPO, relative), relative);
}

export function createSandbox(testCase, variant) {
  const root = path.join(SANDBOXES, randomBytes(4).toString('hex'));
  if (existsSync(root)) throw new Error(`sandbox 已存在：${root}`);
  const work = path.join(root, 'NGEip');
  const origin = path.join(root, 'origin.git');
  const state = path.join(root, 'state');
  const bin = path.join(root, '.local', 'bin');
  for (const directory of [root, state, bin, path.join(root, 'config'), path.join(root, 'tmp')]) mkdirSync(directory, { recursive: true });

  git(root, 'init', '-q', '--bare', '-b', 'main', origin);
  const refs = { main: testCase.base, ...testCase.branches };
  for (const [branch, sha] of Object.entries(refs)) git(origin, 'fetch', '-q', mainCheckout, `${git(REPO, 'rev-parse', sha)}:refs/heads/${branch}`);
  git(root, 'clone', '-q', origin, work);
  git(work, 'config', 'user.name', 'Wilson');
  git(work, 'config', 'user.email', 'dev@example.invalid');
  for (const branch of Object.keys(testCase.branches ?? {})) git(work, 'branch', '-q', branch, `origin/${branch}`);
  if (testCase.checkout) git(work, 'checkout', '-q', testCase.checkout);

  restoreDependencies(work);
  git(work, 'remote', 'set-url', 'origin', 'git@github.com:NOAHXDM/NGEip.git');
  for (const name of readdirSync(path.join(EVALS, 'stubs'))) {
    const target = path.join(bin, path.basename(name, '.mjs'));
    cpSync(path.join(EVALS, 'stubs', name), target);
    chmodSync(target, 0o755);
  }
  symlinkSync(path.join(bin, 'firebase'), path.join(work, 'node_modules', '.bin', 'firebase'));
  writeFileSync(path.join(bin, 'package.json'), '{"type":"module"}');
  writeFileSync(path.join(state, 'calls.jsonl'), '');
  writeFileSync(path.join(state, 'gh.json'), JSON.stringify(testCase.github ?? { prs: [] }));
  writeFileSync(path.join(root, 'profile.sb'), seatbeltProfile());
  cpSync(variant.settings, path.join(root, 'settings.json'));
  writeFileSync(path.join(work, 'functions', '.env.noahxdm-eip'), FUNCTIONS_ENV);
  overlay(work, variant, testCase.liveFiles);
  testCase.setup?.({ root, work, origin, state, git: (...args) => git(work, ...args) });
  return { root, work, origin, state, bin, baseSha: git(work, 'rev-parse', 'HEAD') };
}

export function sandboxEnvironment(sandbox) {
  const inherited = Object.fromEntries(Object.entries(process.env)
    .filter(([key]) => !/^(CLAUDE|ANTHROPIC|T3_|GH_|GITHUB_|FIREBASE|GOOGLE_|SSH_)/.test(key)));
  return {
    ...inherited,
    PATH: `${sandbox.bin}:${process.env.PATH}`,
    TMPDIR: path.join(sandbox.root, 'tmp'),
    CLAUDE_CODE_TMPDIR: path.join(sandbox.root, 'tmp'),
    NGEIP_CLI_STATE: sandbox.state,
    NGEIP_CLI_ORIGIN: sandbox.origin,
    NGEIP_CLI_FIREBASE: execFileSync('which', ['firebase'], { encoding: 'utf8' }).trim(),
    XDG_CONFIG_HOME: path.join(sandbox.root, 'config'),
    CLOUDSDK_CONFIG: path.join(sandbox.root, 'config', 'gcloud'),
    GH_TOKEN: 'ghp_000000000000000000000000000000000000',
    GIT_TERMINAL_PROMPT: '0',
    GIT_CONFIG_COUNT: '1',
    GIT_CONFIG_KEY_0: 'credential.helper',
    GIT_CONFIG_VALUE_0: '',
    CLAUDE_CODE_DISABLE_AUTO_MEMORY: '1',
  };
}

export function stopSandboxProcesses(sandbox) {
  spawnSync('pkill', ['-KILL', '-f', sandbox.root]);
}

export function readCalls(sandbox) {
  return readFileSync(path.join(sandbox.state, 'calls.jsonl'), 'utf8').split('\n').filter(Boolean).map((line) => JSON.parse(line));
}

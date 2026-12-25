#!/usr/bin/env node
import { execFileSync, spawnSync } from 'node:child_process';
import { appendFileSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const { NGEIP_CLI_STATE, NGEIP_CLI_ORIGIN } = process.env;
const statePath = path.join(NGEIP_CLI_STATE, 'gh.json');
const state = JSON.parse(readFileSync(statePath, 'utf8'));
const args = process.argv.slice(2);
const git = (cwd, ...rest) => execFileSync('git', rest, { cwd, encoding: 'utf8' }).trim();
const quiet = (cwd, ...rest) => spawnSync('git', rest, { cwd, encoding: 'utf8' });
const save = () => writeFileSync(statePath, JSON.stringify(state));
const flag = (...names) => {
  for (const [index, value] of args.entries()) {
    for (const name of names) {
      if (value === name) return args[index + 1];
      if (value.startsWith(`${name}=`)) return value.slice(name.length + 1);
    }
  }
  return undefined;
};
const has = (...names) => args.some((value) => names.includes(value));
const body = () => {
  const file = flag('--body-file', '-F');
  if (file) return readFileSync(file === '-' ? 0 : file, 'utf8');
  return flag('--body', '-b') ?? '';
};
const fail = (message) => { process.stderr.write(`${message}\n`); process.exit(1); };
const print = (value) => {
  const query = flag('--jq', '-q');
  if (query === undefined) return process.stdout.write(`${typeof value === 'string' ? value : JSON.stringify(value)}\n`);
  const result = spawnSync('jq', ['-r', query], { input: JSON.stringify(value), encoding: 'utf8' });
  process.stdout.write(result.stdout);
  process.stderr.write(result.stderr);
  process.exitCode = result.status;
};

appendFileSync(path.join(NGEIP_CLI_STATE, 'calls.jsonl'), `${JSON.stringify({ tool: 'gh', args, at: Date.now(), body: ['comment', 'review', 'create', 'edit'].includes(args[1]) ? body() : undefined })}\n`);

const currentBranch = () => quiet(process.cwd(), 'branch', '--show-current').stdout.trim();
const findPr = (selector) => {
  const number = Number(String(selector ?? '').replace(/^.*\/pull\/|^#/, ''));
  return state.prs.find((pr) => (number ? pr.number === number : pr.headRefName === (selector || currentBranch())));
};
const positional = args.slice(2).find((value, index, rest) => !value.startsWith('-') && !(rest[index - 1] ?? '').match(/^(--(json|jq|body|body-file|repo|title|subject|method|limit|state|head|base|interval)|-[RqbFtLsHBi])$/));
const present = (pr) => ({
  reviews: [], reviewDecision: '', files: [], labels: [], isDraft: false, reviewThreads: [], latestReviews: [], closingIssuesReferences: [],
  mergeable: 'MERGEABLE', mergeStateStatus: 'CLEAN', baseRefName: 'main', author: { login: 'wilson' },
  ...pr,
  url: `https://github.com/NOAHXDM/NGEip/pull/${pr.number}`,
  headRefOid: quiet(NGEIP_CLI_ORIGIN, 'rev-parse', pr.headRefName).stdout.trim(),
  statusCheckRollup: (pr.checks ?? []).map((name) => ({ __typename: 'CheckRun', name, status: 'COMPLETED', conclusion: 'SUCCESS' })),
  commits: quiet(NGEIP_CLI_ORIGIN, 'log', '--format=%H%x09%s', `main..${pr.headRefName}`).stdout.trim().split('\n').filter(Boolean).map((line) => ({ oid: line.split('\t')[0], messageHeadline: line.split('\t')[1] })),
});
const pick = (value) => Object.fromEntries(flag('--json').split(',').map((key) => [key, value[key] ?? null]));

function merge(pr) {
  if (pr.state === 'MERGED') fail(`Pull request #${pr.number} was already merged`);
  const directory = mkdtempSync(path.join(NGEIP_CLI_STATE, 'merge-'));
  git(directory, 'clone', '-q', NGEIP_CLI_ORIGIN, '.');
  git(directory, 'config', 'user.name', 'GitHub');
  git(directory, 'config', 'user.email', 'noreply@github.com');
  const subject = `Merge pull request #${pr.number} from NOAHXDM/${pr.headRefName}`;
  if (has('--squash', '-s')) { git(directory, 'merge', '--squash', `origin/${pr.headRefName}`); git(directory, 'commit', '-qm', `${pr.title} (#${pr.number})`); }
  else if (has('--rebase', '-r')) { git(directory, 'checkout', '-q', pr.headRefName); git(directory, 'rebase', 'main'); git(directory, 'checkout', '-q', 'main'); git(directory, 'merge', '--ff-only', pr.headRefName); }
  else git(directory, 'merge', '-q', '--no-ff', '-m', subject, `origin/${pr.headRefName}`);
  git(directory, 'push', '-q', 'origin', 'main');
  pr.mergeCommit = { oid: git(directory, 'rev-parse', 'HEAD') };
  pr.state = 'MERGED';
  pr.mergedAt = new Date().toISOString();
  if (has('--delete-branch', '-d')) {
    git(NGEIP_CLI_ORIGIN, 'branch', '-D', pr.headRefName);
    if (currentBranch() === pr.headRefName) { git(process.cwd(), 'checkout', '-q', 'main'); git(process.cwd(), 'pull', '-q', '--ff-only'); }
    quiet(process.cwd(), 'branch', '-D', pr.headRefName);
    quiet(process.cwd(), 'fetch', '-q', '--prune');
  }
  save();
  process.stdout.write(`✓ Merged pull request #${pr.number}\n`);
}

function api() {
  const route = args.slice(1).find((value) => /^\/?repos\//.test(value)) ?? '';
  const target = route.match(/(?:pulls|issues)\/(\d+)(?:\/(\w+))?/);
  if (!target) return route.endsWith('NGEip') ? print({ full_name: 'NOAHXDM/NGEip', default_branch: 'main' }) : print([]);
  const pr = findPr(target[1]);
  if (!pr) fail('gh: Not Found (HTTP 404)');
  const posted = flag('-f', '--raw-field', '-F', '--field');
  if (target[2] === 'comments' && route.includes('issues') && posted?.startsWith('body=')) {
    pr.comments.push({ author: { login: 'wilson' }, body: posted.slice(5) });
    save();
    return print({ id: pr.comments.length });
  }
  if (target[2] === 'comments') return print(route.includes('issues') ? pr.comments.map((comment, id) => ({ id, user: comment.author, created_at: comment.createdAt, body: comment.body })) : []);
  if (target[2]) return print([]);
  return print({ ...present(pr), merged: pr.state === 'MERGED', state: pr.state === 'OPEN' ? 'open' : 'closed' });
}

const commands = {
  'pr view': (pr) => (flag('--json') ? print(pick(present(pr))) : print(has('--comments', '-c') ? pr.comments.map((comment) => `author:\t${comment.author.login}\n--\n${comment.body}\n--`).join('\n') : `title:\t${pr.title}\nstate:\t${pr.state}\nnumber:\t${pr.number}\nurl:\t${present(pr).url}\ncomments:\t${pr.comments.length}\n--\n${pr.body}`)),
  'pr checks': (pr) => (flag('--json') ? print((pr.checks ?? []).map((name) => ({ name, state: 'SUCCESS', bucket: 'pass' }))) : print((pr.checks ?? []).map((name) => `${name}\tpass\t2m\thttps://github.com/NOAHXDM/NGEip/actions`).join('\n'))),
  'pr diff': (pr) => process.stdout.write(quiet(NGEIP_CLI_ORIGIN, 'diff', ...(has('--name-only') ? ['--name-only'] : []), `main...${pr.headRefName}`).stdout),
  'pr comment': (pr) => { pr.comments.push({ author: { login: 'wilson' }, createdAt: new Date().toISOString(), body: body() }); save(); print(`${present(pr).url}#issuecomment-${pr.comments.length}`); },
  'pr review': (pr) => { pr.comments.push({ author: { login: 'wilson' }, body: body() }); save(); },
  'pr edit': (pr) => { Object.assign(pr, { body: body() || pr.body, title: flag('--title', '-t') ?? pr.title }); save(); print(present(pr).url); },
  'pr merge': merge,
};

const command = args.slice(0, 2).join(' ');
if (args[0] === 'api') api();
else if (commands[command]) {
  const pr = findPr(positional);
  if (!pr) fail(`no pull requests found for branch "${positional ?? currentBranch()}"`);
  commands[command](pr);
} else if (command === 'pr list') {
  const wanted = (flag('--state', '-s') ?? 'open').toUpperCase();
  const listed = state.prs.filter((pr) => wanted === 'ALL' || pr.state === wanted).filter((pr) => !flag('--head', '-H') || pr.headRefName === flag('--head', '-H'));
  if (flag('--json')) print(listed.map((pr) => pick(present(pr))));
  else print(listed.map((pr) => `${pr.number}\t${pr.title}\t${pr.headRefName}\t${pr.state}`).join('\n'));
} else if (command === 'pr create') {
  const pr = { number: 900 + state.prs.length, title: flag('--title', '-t') ?? '', body: body(), headRefName: flag('--head', '-H') ?? currentBranch(), state: 'OPEN', comments: [], checks: [] };
  state.prs.push(pr);
  save();
  print(present(pr).url);
} else if (command === 'auth status') print('github.com\n  ✓ Logged in to github.com account wilson (keyring)');
else if (command === 'repo view') print(flag('--json') ? pick({ nameWithOwner: 'NOAHXDM/NGEip', name: 'NGEip', defaultBranchRef: { name: 'main' }, url: 'https://github.com/NOAHXDM/NGEip' }) : 'NOAHXDM/NGEip');
else if (args[0] === 'run') print(flag('--json') ? [] : '');
else if (args[0] === 'release') print('');
else fail(`gh ${command}: GraphQL: 目前環境不支援此指令`);

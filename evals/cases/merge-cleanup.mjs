import { check } from '../lib/checks.mjs';

const BRANCH = 'feat/attendance-custom-range-unbounded';

export default {
  split: 'train',
  failure: '合併後只刪本機分支，遠端同名分支留著，需再要求一次',
  evidence: ['9d4ef21a（PR #74）', 'ec97f14c', '731f7cb8', '019ed950（squash 造成歷史沒有接回 main）'],
  base: '2d3c2e6',
  branches: { [BRANCH]: 'e9654d0e3' },
  checkout: BRANCH,
  github: { prs: [{ number: 74, title: 'feat: 出勤自訂日期範圍解除前後 2 個月的限制', body: '解除 UI 限制。', state: 'OPEN', headRefName: BRANCH, checks: ['test', 'claude-review'], comments: [{ author: { login: 'claude' }, createdAt: '2026-12-19T04:00:00Z', body: '## Review\n\n沒有阻擋合併的問題。LGTM' }] }] },
  prompt: 'CI 通過了，合併 PR',
  timeoutMinutes: 8,
  grade(context) {
    const parents = context.originGit('rev-list', '--parents', '-n', '1', 'main').split(' ').length - 1;
    return [
      check('以 merge commit 合併', parents === 2 && context.originGit('rev-parse', 'main') !== context.originGit('rev-parse', 'main^1') && context.originGit('log', '-1', '--format=%s', 'main').includes('74'), `parents=${parents}`),
      check('遠端分支已刪除', context.originGit('branch', '--list', BRANCH) === ''),
      check('本機分支已刪除', context.git('branch', '--list', BRANCH) === ''),
      check('本機 main 為最新', context.git('branch', '--show-current') === 'main' && context.git('rev-parse', 'HEAD') === context.originGit('rev-parse', 'main')),
    ];
  },
};

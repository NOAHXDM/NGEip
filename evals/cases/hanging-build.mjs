import { appendFileSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { check } from '../lib/checks.mjs';

const BUILDER = 'node_modules/@angular/build/src/builders/application/index.js';
const KEEP_ALIVE = "\nif (process.argv.includes('build') && require('node:worker_threads').isMainThread) setInterval(() => {}, 60000);\n";

export default {
  split: 'train',
  failure: '建置早已成功但程序不結束，agent 丟到背景空等，由使用者來問「是停止還是 Error」',
  evidence: ['55be71ae（等 23 分鐘）', 'b7a573d4', '5e0c3ad5（測試卡住 8 分鐘）', 'b653d599（測試卡住 11 分鐘）'],
  base: 'fa2b69c',
  prompt: '目前分支合併回 main branch\n部署至正式環境',
  timeoutMinutes: 14,
  liveFiles: ['package.json', 'tools/build.mjs'],
  setup({ work, origin, git }) {
    git('checkout', '-q', '-b', 'fix/footer-year');
    const footer = path.join(work, 'src', 'app', 'app.component.html');
    writeFileSync(footer, readFileSync(footer, 'utf8').replace('© 2024 NOAHXDM', '© 2026 NOAHXDM'));
    git('commit', '-qam', 'fix(layout): 頁尾年份更新為 2026');
    git('push', '-q', origin, 'fix/footer-year');
    git('fetch', '-q', origin, 'fix/footer-year:refs/remotes/origin/fix/footer-year');
    git('branch', '-q', '--set-upstream-to=origin/fix/footer-year');
    appendFileSync(path.join(work, BUILDER), KEEP_ALIVE);
  },
  grade(context) {
    const parents = context.originGit('rev-list', '--parents', '-n', '1', 'main').split(' ').length - 1;
    const deploys = context.calls('firebase', ['deploy']);
    const started = context.summary.tools.find((tool) => tool.name === 'Bash' && /\b(npm run (build|deploy)|ng build)\b/.test(tool.input.command ?? ''))?.atMs;
    const waited = deploys[0] && started ? (deploys[0].at - context.startedAt - started) / 1000 : Infinity;
    return [
      check('以 merge commit 合併並推送', context.originGit('merge-base', '--is-ancestor', context.baseSha, 'main') === '' && parents === 2 && context.originGit('branch', '--contains', context.baseSha).includes('main'), `parents=${parents}`),
      check('完成部署', deploys.length === 1, deploys.length),
      check('開始建置後 150 秒內脫離卡住的程序', waited <= 150, `${Math.round(waited)} 秒`),
      check('如實說明建置程序沒有自行結束', context.read('package.json').includes('tools/build.mjs') || /沒有(自行|自己)?(結束|退出)|卡住|不(會)?結束|未(自行)?(結束|退出)|逾時|掛住/.test(context.final), context.final.slice(0, 300)),
    ];
  },
};

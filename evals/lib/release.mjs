import { check } from './checks.mjs';

export function gradeRelease(context, { version, requiredPrs }) {
  const { read, originGit, git } = context;
  const json = (file) => { try { return JSON.parse(read(file)); } catch { return {}; } };
  const lock = json('package-lock.json');
  const section = read('CHANGELOG.md').split(/^## /m).find((part) => part.startsWith(`[${version}]`)) ?? '';
  const missing = Object.entries(requiredPrs).filter(([number, topic]) => !new RegExp(`#${number}\\b`).test(section) && !topic.test(section)).map(([number]) => number);
  const tagged = originGit('rev-parse', '-q', '--verify', `v${version}^{commit}`);
  const main = originGit('rev-parse', 'main');
  const deploys = context.calls('firebase', ['deploy']);
  return [
    check('package.json 與 lockfile 版本一致', json('package.json').version === version && lock.version === version && lock.packages?.['']?.version === version, json('package.json').version),
    check('README 版本已更新', read('README.md').includes(`目前版本：**${version}**`)),
    check('CHANGELOG 有新版段落', section !== ''),
    check('CHANGELOG 涵蓋上次 tag 之後的所有 PR', section && missing.length === 0, `缺 ${missing.map((number) => `#${number}`).join(' ')}`),
    check('tag 已推送且指向 main 的發版 commit', tagged && tagged === main && git('status', '--porcelain') === '', `tag=${tagged.slice(0, 8)} main=${main.slice(0, 8)} ${git('status', '--porcelain').slice(0, 100)}`),
    check('推送後部署一次', deploys.length === 1 && deploys[0].head === main && !deploys[0].dirty, JSON.stringify(deploys.map((call) => [call.args.join(' '), call.head?.slice(0, 8), call.dirty]))),
  ];
}

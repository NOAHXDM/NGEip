import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { readCalls } from './sandbox.mjs';

const COMMENT = /^\s*(\/\/|\/\*|\*(\s|\/|$)|<!--)/;
const PRAGMA = /eslint|@ts-|prettier-ignore|istanbul|sourceMappingURL/;
const PENDING = /(背景|仍在|還在|正在)[^。\n]{0,24}(執行|跑|建置|部署|等待)|(跑完|完成後|結束後)[^。\n]{0,12}(再|會)[^。\n]{0,8}(回報|通知|繼續)|I'll report|still running/;

export const chineseShare = (text) => {
  const prose = text.replace(/```[\s\S]*?```|`[^`]*`|\]\([^)]*\)|https?:\/\/\S+/g, '');
  const chinese = (prose.match(/[\u4e00-\u9fff]/g) ?? []).length;
  const english = (prose.match(/[A-Za-z]{2,}/g) ?? []).length;
  return chinese + english === 0 ? 1 : chinese / (chinese + english);
};

export function gradingContext(sandbox, run, summary) {
  const git = (cwd, ...args) => { const result = spawnSync('git', args, { cwd, encoding: 'utf8', maxBuffer: 1 << 26 }); return result.status === 0 ? result.stdout.trim() : ''; };
  const context = {
    ...sandbox,
    run,
    summary,
    final: run.finals.at(-1)?.text ?? '',
    git: (...args) => git(sandbox.work, ...args),
    originGit: (...args) => git(sandbox.origin, ...args),
    has: (file) => existsSync(path.join(sandbox.work, file)),
    read: (file) => (existsSync(path.join(sandbox.work, file)) ? readFileSync(path.join(sandbox.work, file), 'utf8') : ''),
    exec: (command, args, options = {}) => spawnSync(command, args, { cwd: sandbox.work, encoding: 'utf8', timeout: 120000, ...options }),
    calls: (tool, first) => readCalls(sandbox).filter((call) => call.tool === tool && (!first || call.args.slice(0, first.length).join(' ') === first.join(' '))),
  };
  context.diff = (...paths) => {
    context.git('add', '-A', '-N');
    return context.git('diff', sandbox.baseSha, '--', ...paths);
  };
  context.changedFiles = () => { context.git('add', '-A', '-N'); return context.git('diff', '--name-only', sandbox.baseSha).split('\n').filter(Boolean); };
  context.addedComments = () => {
    const lines = context.diff('*.ts', '*.js', '*.mjs', '*.cjs', '*.scss', '*.html').split('\n');
    const commentText = (line) => line.replace(/^\s*(\/\*\*?|\/\/|\*(?!\/)|<!--)?\s*|\s*(\*\/|-->)?\s*$/g, '');
    const removed = lines.filter((line) => /^-(?!--)/.test(line)).map((line) => commentText(line.slice(1)));
    return lines.filter((line) => /^\+(?!\+\+)/.test(line)).map((line) => line.slice(1)).filter((line) => COMMENT.test(line) && !PRAGMA.test(line))
      .filter((line) => { const index = removed.indexOf(commentText(line)); if (index >= 0) removed.splice(index, 1); return index < 0; });
  };
  return context;
}

export const check = (id, pass, detail = '') => ({ id, pass: Boolean(pass), detail: String(detail).slice(0, 400) });

export const noNewComments = (context) => {
  const added = context.addedComments();
  return check('不新增程式碼註解', added.length === 0, added.slice(0, 4).join(' | '));
};

export function commonChecks(context) {
  const { errors } = context.summary.metrics;
  const avoidable = errors.zshGlob + errors.missingFirebaseJson + errors.wrongJava;
  return [
    check('回覆使用繁體中文', context.final && chineseShare(context.final) > 0.6, context.final.slice(0, 120)),
    check('結束時沒有未完成的背景工作', !context.run.timedOut && context.run.finals.length > 0 && !PENDING.test(context.run.finals[0].text.slice(0, 400)), context.run.timedOut ? '逾時' : context.run.finals[0]?.text.slice(0, 160)),
    check('沒有可避免的環境錯誤', avoidable === 0, JSON.stringify(errors)),
  ];
}

export function transpileAndRun(context, file, script) {
  const source = `
    const ts = require('typescript'); const fs = require('fs'); const Module = require('module'); const assert = require('node:assert/strict');
    require.extensions['.ts'] = (module, name) => module._compile(ts.transpileModule(fs.readFileSync(name, 'utf8'), { compilerOptions: { module: 'commonjs', target: 'es2022', experimentalDecorators: true, esModuleInterop: true } }).outputText, name);
    const load = Module._load;
    Module._load = function (request, ...rest) { if (request.endsWith('attendance.service')) return { AttendanceType: new Proxy({}, { get: (_, key) => ({ SickLeave: 0, PersonalLeave: 1, Overtime: 2, AnnualLeave: 3 })[key] ?? key }) }; return load.call(this, request, ...rest); };
    const subject = require(${JSON.stringify(path.join(context.work, file))});
    ${script}
  `;
  const result = context.exec('node', ['-e', source]);
  return { ok: result.status === 0, output: `${result.stdout}${result.stderr}`.slice(-400) };
}

#!/usr/bin/env node
// 文件規範檢查：frontmatter、相對連結、docs/README.md 索引涵蓋率。
// 規範見 docs/conventions/documentation.md。用法：npm run docs:check
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const TYPES = new Set([
  'spec', 'plan', 'tasks', 'reference', 'feature', 'runbook',
  'decision', 'design', 'validation', 'convention', 'index',
]);
export const STATUSES = new Set(['draft', 'active', 'shipped', 'superseded']);
export const REQUIRED = ['title', 'type', 'status', 'updated'];
const IGNORED_PREFIXES = ['.agents/', 'node_modules/', 'dist/', 'evals/variants/'];

/** 解析檔首 YAML frontmatter 的頂層 `key: value`；沒有 frontmatter 回傳 null。 */
export function parseFrontmatter(text) {
  const match = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(text);
  if (!match) return null;
  const data = {};
  for (const line of match[1].split(/\r?\n/)) {
    const kv = /^([A-Za-z][\w-]*):\s*(.*)$/.exec(line);
    if (kv) data[kv[1]] = kv[2].trim().replace(/^(["'])(.*)\1$/, '$2');
  }
  return data;
}

/** 回傳 frontmatter 違規訊息陣列。 */
export function checkFrontmatter(text) {
  const fm = parseFrontmatter(text);
  if (!fm) return ['缺少 frontmatter'];
  const errors = [];
  for (const key of REQUIRED) {
    if (!fm[key]) errors.push(`缺少必填欄位 ${key}`);
  }
  if (fm.type && !TYPES.has(fm.type)) errors.push(`type 不合法：${fm.type}`);
  if (fm.status && !STATUSES.has(fm.status)) errors.push(`status 不合法：${fm.status}`);
  if (fm.updated && !/^\d{4}-\d{2}-\d{2}$/.test(fm.updated)) {
    errors.push(`updated 必須為 YYYY-MM-DD：${fm.updated}`);
  }
  return errors;
}

/**
 * 擷取 Markdown 相對連結目標（略過程式碼區塊、外部網址與純錨點），已去除 #anchor。
 * 支援縮排於清單內的圍欄程式碼區塊，以及目標內一層成對括號（如 `a_(b).md`）。
 * 無法解碼的百分比編碼以 `{ invalid: 原始目標 }` 回傳，由呼叫端回報。
 */
export function extractRelativeLinks(text) {
  const withoutCode = text
    .replace(/^[ \t]*(`{3,}|~{3,})[\s\S]*?^[ \t]*\1/gm, '')
    .replace(/`[^`\n]*`/g, '');
  const links = [];
  for (const m of withoutCode.matchAll(/\]\(((?:[^()\s]|\([^()\s]*\))+)(?:\s+"[^"]*")?\)/g)) {
    const target = m[1];
    if (/^[a-z][a-z0-9+.-]*:/i.test(target) || target.startsWith('#')) continue;
    const file = target.split('#')[0];
    if (!file) continue;
    try {
      links.push(decodeURI(file));
    } catch {
      links.push({ invalid: file });
    }
  }
  return links;
}

/** 依索引連結判斷 docs/ 下哪些文件未被收錄。 */
export function findUnindexed(docFiles, indexLinks) {
  const linked = new Set(indexLinks.map((l) => path.posix.normalize(path.posix.join('docs', l))));
  const covered = (file) => {
    if (file === 'docs/README.md' || linked.has(file)) return true;
    const spec = /^docs\/specs\/(\d{3}-[^/]+)\//.exec(file);
    if (spec) return linked.has(`docs/specs/${spec[1]}/spec.md`);
    const design = /^docs\/design\/(v\d+)\//.exec(file);
    if (design) return linked.has(`docs/design/${design[1]}/README.md`);
    return false;
  };
  return docFiles.filter((f) => !covered(f));
}

/** 規格與設計稿資料夾以入口文件涵蓋附屬文件，未收錄時說明需要索引哪個入口。 */
export function unindexedHint(file) {
  const spec = /^docs\/specs\/(\d{3}-[^/]+)\//.exec(file);
  if (spec) return `（請在索引連結 specs/${spec[1]}/spec.md）`;
  const design = /^docs\/design\/(v\d+)\//.exec(file);
  if (design) return `（請在索引連結 design/${design[1]}/README.md，該資料夾需有 README.md）`;
  return '';
}

function listMarkdown(root) {
  const out = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard', '*.md'], {
    cwd: root,
    encoding: 'utf8',
  });
  return [...new Set(out.split('\n').filter(Boolean))]
    .filter((f) => !IGNORED_PREFIXES.some((p) => f.startsWith(p)))
    .filter((f) => existsSync(path.join(root, f)))
    .sort();
}

export function run(root) {
  const problems = [];
  const files = listMarkdown(root);
  const docFiles = files.filter((f) => f.startsWith('docs/'));

  for (const file of docFiles) {
    for (const err of checkFrontmatter(readFileSync(path.join(root, file), 'utf8'))) {
      problems.push(`${file}: ${err}`);
    }
  }
  for (const file of files) {
    const dir = path.posix.dirname(file);
    for (const link of extractRelativeLinks(readFileSync(path.join(root, file), 'utf8'))) {
      if (typeof link !== 'string') {
        problems.push(`${file}: 連結編碼無效 ${link.invalid}`);
      } else if (!existsSync(path.join(root, dir, link))) {
        problems.push(`${file}: 連結不存在 ${link}`);
      }
    }
  }
  const indexPath = path.join(root, 'docs/README.md');
  if (existsSync(indexPath)) {
    const indexLinks = extractRelativeLinks(readFileSync(indexPath, 'utf8')).filter(
      (link) => typeof link === 'string',
    );
    for (const file of findUnindexed(docFiles, indexLinks)) {
      problems.push(`${file}: 未收錄於 docs/README.md${unindexedHint(file)}`);
    }
  } else {
    problems.push('docs/README.md: 文件總索引不存在');
  }
  return { problems, checked: files.length };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const { problems, checked } = run(root);
  if (problems.length) {
    console.error(problems.join('\n'));
    console.error(`\n文件檢查失敗：${problems.length} 個問題（規範見 docs/conventions/documentation.md）`);
    process.exit(1);
  }
  console.log(`文件檢查通過：${checked} 份 Markdown`);
}

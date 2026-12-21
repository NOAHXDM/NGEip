import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import {
  checkFrontmatter,
  extractRelativeLinks,
  findUnindexed,
  parseFrontmatter,
  run,
  unindexedHint,
} from './docs-check.mjs';

const valid = '---\ntitle: "標題"\ntype: spec\nid: "015"\nstatus: active\nupdated: 2026-12-12\n---\n\n# 標題\n';

test('parseFrontmatter 解析頂層欄位並去除引號', () => {
  assert.deepEqual(parseFrontmatter(valid), {
    title: '標題', type: 'spec', id: '015', status: 'active', updated: '2026-12-12',
  });
  assert.equal(parseFrontmatter('# 沒有 frontmatter\n'), null);
});

test('checkFrontmatter 接受合法文件', () => {
  assert.deepEqual(checkFrontmatter(valid), []);
});

test('checkFrontmatter 回報缺漏與不合法值', () => {
  assert.deepEqual(checkFrontmatter('# x'), ['缺少 frontmatter']);
  const bad = '---\ntitle: x\ntype: memo\nstatus: done\nupdated: 2026/12/12\n---\n';
  assert.deepEqual(checkFrontmatter(bad), [
    'type 不合法：memo',
    'status 不合法：done',
    'updated 必須為 YYYY-MM-DD：2026/12/12',
  ]);
  assert.deepEqual(checkFrontmatter('---\ntype: spec\n---\n'), [
    '缺少必填欄位 title', '缺少必填欄位 status', '缺少必填欄位 updated',
  ]);
});

test('extractRelativeLinks 略過外部連結、錨點與程式碼', () => {
  const md = [
    '[a](specs/001/spec.md#x) [b](https://example.com) [c](#top) [d](mailto:a@b.c)',
    '`[e](inline.md)`',
    '```',
    '[f](fenced.md)',
    '```',
    '[g](../%E4%B8%AD.md "title")',
  ].join('\n');
  assert.deepEqual(extractRelativeLinks(md), ['specs/001/spec.md', '../中.md']);
});

test('findUnindexed 以規格與設計資料夾入口涵蓋附屬文件', () => {
  const files = [
    'docs/README.md',
    'docs/features/a.md',
    'docs/features/b.md',
    'docs/specs/002-x/spec.md',
    'docs/specs/002-x/contracts/c.md',
    'docs/specs/003-y/plan.md',
    'docs/design/v14/v14-spec.md',
  ];
  const links = ['features/a.md', 'specs/002-x/spec.md', 'design/v14/README.md'];
  assert.deepEqual(findUnindexed(files, links), ['docs/features/b.md', 'docs/specs/003-y/plan.md']);
});

test('extractRelativeLinks 略過清單內縮排的圍欄程式碼區塊', () => {
  const md = ['- 步驟：', '  ```md', '  [x](inside.md)', '  ```', '[y](outside.md)'].join('\n');
  assert.deepEqual(extractRelativeLinks(md), ['outside.md']);
});

test('extractRelativeLinks 支援目標內一層成對括號', () => {
  assert.deepEqual(extractRelativeLinks('[a](notes_(draft).md)'), ['notes_(draft).md']);
});

test('extractRelativeLinks 將無效百分比編碼標為 invalid 而不拋例外', () => {
  assert.deepEqual(extractRelativeLinks('[a](a%zz.md)'), [{ invalid: 'a%zz.md' }]);
});

test('unindexedHint 說明規格與設計稿資料夾需要索引的入口', () => {
  assert.match(unindexedHint('docs/specs/002-x/plan.md'), /specs\/002-x\/spec\.md/);
  assert.match(unindexedHint('docs/design/v15/spec.md'), /design\/v15\/README\.md/);
  assert.equal(unindexedHint('docs/features/a.md'), '');
});

function makeRepo(files) {
  const root = mkdtempSync(path.join(tmpdir(), 'docs-check-'));
  execFileSync('git', ['init', '-q'], { cwd: root });
  for (const [file, content] of Object.entries(files)) {
    mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
    writeFileSync(path.join(root, file), content);
  }
  return root;
}

const fm = (title, type) => `---\ntitle: ${title}\ntype: ${type}\nstatus: active\nupdated: 2026-12-12\n---\n\n# ${title}\n`;

test('run 在合法的文件樹回報零問題', (t) => {
  const root = makeRepo({
    'README.md': '[索引](docs/README.md)\n',
    'docs/README.md': fm('索引', 'index') + '[功能](features/a.md)\n[規格](specs/001-x/spec.md)\n',
    'docs/features/a.md': fm('功能', 'feature') + '[規格](../specs/001-x/spec.md)\n',
    'docs/specs/001-x/spec.md': fm('規格', 'spec'),
    'docs/specs/001-x/plan.md': fm('計畫', 'plan'),
  });
  t.after(() => rmSync(root, { recursive: true, force: true }));
  assert.deepEqual(run(root), { problems: [], checked: 5 });
});

test('run 回報缺 frontmatter、斷連、無效編碼與未收錄', (t) => {
  const root = makeRepo({
    'docs/README.md': fm('索引', 'index') + '[功能](features/a.md)\n',
    'docs/features/a.md': '# 沒有 frontmatter\n[斷連](missing.md)\n[編碼](a%zz.md)\n',
    'docs/features/b.md': fm('未收錄', 'feature'),
    'docs/design/v15/spec.md': fm('設計', 'design'),
  });
  t.after(() => rmSync(root, { recursive: true, force: true }));
  assert.deepEqual(run(root).problems, [
    'docs/features/a.md: 缺少 frontmatter',
    'docs/features/a.md: 連結不存在 missing.md',
    'docs/features/a.md: 連結編碼無效 a%zz.md',
    'docs/design/v15/spec.md: 未收錄於 docs/README.md（請在索引連結 design/v15/README.md，該資料夾需有 README.md）',
    'docs/features/b.md: 未收錄於 docs/README.md',
  ]);
});

test('run 在缺少文件總索引時回報', (t) => {
  const root = makeRepo({ 'docs/features/a.md': fm('功能', 'feature') });
  t.after(() => rmSync(root, { recursive: true, force: true }));
  assert.ok(run(root).problems.includes('docs/README.md: 文件總索引不存在'));
});

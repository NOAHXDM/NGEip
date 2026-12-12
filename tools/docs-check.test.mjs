import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  checkFrontmatter,
  extractRelativeLinks,
  findUnindexed,
  parseFrontmatter,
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

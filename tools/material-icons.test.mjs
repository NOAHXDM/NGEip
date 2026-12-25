import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { UPDATE_INSTRUCTIONS, contentHash, iconNamesInFont, iconProblems, iconsUsedIn, readSources } from './material-icons.mjs';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const fontDir = path.join(rootDir, 'public/fonts');
const fontFiles = readdirSync(fontDir).filter((file) => file.endsWith('.woff2'));
const font = readFileSync(path.join(fontDir, fontFiles[0]));
const fontNames = iconNamesInFont(font);

const namesIn = (sources) => [...iconsUsedIn(sources).names.keys()].sort();
const unresolvedIn = (sources) => iconsUsedIn(sources).unresolved;

test('原始碼使用的圖示都在子集字型內', () => {
  assert.deepEqual(iconProblems(readSources(rootDir), fontNames), []);
});

test('index.html 預載與 @font-face 使用同一個檔名帶內容 hash 的字型', () => {
  const index = readFileSync(path.join(rootDir, 'src/index.html'), 'utf8');
  const urls = [...index.matchAll(/["'](fonts\/[^"']+\.woff2)["']/g)].map(([, url]) => url);
  const expected = `fonts/material-icons-${contentHash(font)}.woff2`;
  assert.deepEqual(fontFiles.map((file) => `fonts/${file}`), [expected]);
  assert.deepEqual(urls, [expected, expected]);
  assert.doesNotMatch(index, /family=Material/);
});

test('子集字型不含未收錄的圖示', () => {
  assert.ok(fontNames.has('check_box_outline_blank'));
  assert.equal(fontNames.has('rocket_launch'), false);
});

test('新增未收錄的圖示會失敗並說明位置與更新方式', () => {
  const sources = {
    ...readSources(rootDir),
    'src/app/new.component.html': '<mat-icon>rocket_launch</mat-icon>',
  };
  const problems = iconProblems(sources, fontNames);
  assert.equal(problems.length, 1);
  assert.match(problems[0], /new\.component\.html.*rocket_launch/);
  assert.ok(problems[0].includes(UPDATE_INSTRUCTIONS));
});

const collected = [
  ['樣板靜態文字', { 'a.html': '<mat-icon class="x" [title]="a > b"> rocket </mat-icon>' }, ['rocket']],
  ['material-icons class', { 'a.html': '<span class="big material-icons">rocket</span>' }, ['rocket']],
  ['控制流程內的圖示', { 'a.html': '@if (a) {<mat-icon>@if (b) {one} @else {two}</mat-icon>}' }, ['one', 'two']],
  ['樣板三元運算不含條件字串', { 'a.html': `<mat-icon>{{ s === 'pending' ? 'one' : s ? "two" : 'three' }}</mat-icon>` }, ['one', 'three', 'two']],
  ['fontIcon 靜態與綁定', { 'a.html': `<mat-icon fontIcon="one" /><mat-icon [fontIcon]="a ? 'two' : 'three'" />` }, ['one', 'three', 'two']],
  ['結構型指令上的 fontIcon', { 'a.html': '<mat-icon *ngIf="a" fontIcon="one"></mat-icon>' }, ['one']],
  ['@let 與 @for 變數', { 'a.html': `@let stateIcon = a ? 'one' : 'two'; @for (icon of ['three']; track icon) {<mat-icon>{{ icon }}</mat-icon>}` }, ['one', 'three', 'two']],
  ['inline template', { 'a.ts': '@Component({ template: `<mat-icon>one</mat-icon>` }) class A {}' }, ['one']],
  ['函式回傳', { 'a.ts': `class A { statusIcon(s: string) { switch (s) { case 'x': return 'one'; default: return a ? 'two' : 'three'; } } }` }, ['one', 'three', 'two']],
  ['getter 與箭頭函式', { 'a.ts': `class A { get icon() { return 'one'; } dayIcon = () => 'two'; }` }, ['one', 'two']],
  ['物件屬性', { 'a.ts': `const items = [{ label: 'x', icon: 'one' }];` }, ['one']],
  ['對照表與預設值', { 'a.ts': `const STATUS_ICON: Record<string, string> = { a: 'one' }; const icon = STATUS_ICON[s] ?? 'two';` }, ['one', 'two']],
  ['位置參數', { 'a.ts': `const row = (label: string, icon: string) => ({ label, icon }); row('x', 'one');` }, ['one']],
  ['稍後指派', { 'a.ts': `class A { icon?: string; f() { this.icon = 'one'; this.icon ??= 'two'; } }` }, ['one', 'two']],
  ['for...of 變數', { 'a.ts': `for (const icon of ['one', 'two']) use(icon);` }, ['one', 'two']],
];

for (const [name, sources, expected] of collected) {
  test(`收集${name}`, () => {
    assert.deepEqual(namesIn(sources), expected);
    assert.deepEqual(unresolvedIn(sources), []);
  });
}

const unresolvable = [
  ['樣板引用的名稱不以 icon 結尾', { 'a.html': '<mat-icon>{{ item.glyph }}</mat-icon>' }],
  ['樣板拼接圖示名稱', { 'a.html': '<mat-icon>arrow_{{ direction }}</mat-icon>' }],
  ['樣板使用 pipe', { 'a.html': '<mat-icon>{{ status | statusGlyph }}</mat-icon>' }],
  ['程式拼接圖示名稱', { 'a.ts': 'const icon = `arrow_${direction}`;' }],
  ['來源函式不以 icon 結尾', { 'a.ts': 'const icon = pick(status);' }],
  ['參數找不到呼叫端', { 'a.ts': 'function row(icon: string) { return { icon }; }' }],
  ['建構子參數', { 'a.ts': 'class A { constructor(private icon: string) {} }' }],
  ['解構改名', { 'a.ts': 'const { glyph: icon } = item;' }],
  ['樣板別名', { 'a.html': '@if (glyph; as icon) {<mat-icon>{{ icon }}</mat-icon>}' }],
  ['樣板 let- 變數', { 'a.html': '<ng-template let-icon="glyph"><mat-icon>{{ icon }}</mat-icon></ng-template>' }],
  ['@Input 的圖示', { 'a.ts': 'class A { @Input() icon = ""; }' }],
];

for (const [name, sources] of unresolvable) {
  test(`無法判定時失敗：${name}`, () => {
    assert.equal(iconProblems(sources, fontNames).length, 1);
  });
}

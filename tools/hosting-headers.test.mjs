import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const { hosting } = JSON.parse(readFileSync(new URL('../firebase.prod.json', import.meta.url), 'utf8'));

const cacheControlValues = (path) => hosting.headers
  .filter(({ source, regex }) => (regex ? new RegExp(regex, 'u').test(path) : source === path))
  .flatMap(({ headers }) => headers)
  .filter(({ key }) => key === 'Cache-Control')
  .map(({ value }) => value);

const expectations = [
  {
    name: '頁面路由與 index.html 每次都重新驗證',
    paths: ['/', '/Login', '/Evaluation/Cycles', '/index.html'],
    values: ['no-cache'],
  },
  {
    name: '帶 hash 的建置檔案快取 7 天',
    paths: ['/main-QNWSWWE3.js', '/polyfills-5CFQRCPP.js', '/chunk-7P346Y4B.js', '/styles-3QAVFLM2.css', '/fonts/material-icons-c032af92.woff2'],
    values: ['public, max-age=604800'],
  },
  {
    name: 'messaging service worker 不快取',
    paths: ['/firebase-messaging-sw.js'],
    values: ['no-cache, no-store, must-revalidate'],
  },
  {
    name: '檔名不帶 hash 的檔案沿用 Hosting 預設快取',
    paths: [
      '/favicon.ico',
      '/manifest.json',
      '/icons8-lightweight-192.png',
      '/illustrations/login.svg',
      '/main.js',
      '/fonts/LICENSE-material-icons.txt',
      '/chunk-short.js',
      '/chunk-7P346Y4B.js.map',
      '/nested/chunk-7P346Y4B.js',
    ],
    values: [],
  },
];

for (const { name, paths, values } of expectations) {
  test(name, () => {
    for (const path of paths) assert.deepEqual(cacheControlValues(path), values, path);
  });
}

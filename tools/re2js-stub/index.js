export const RE2JS = {
  compile() {
    throw new Error(
      '本專案以 tools/re2js-stub 取代 re2js 以縮小首次載入體積，因此不支援 Firestore pipelines 的 like、regexContains、regexMatch 離線求值。' +
        '若需要這些功能，請移除 package.json 中 dependencies 與 overrides 的 re2js、刪除 tools/re2js-stub 及其測試，再執行 npm install。',
    );
  },
};

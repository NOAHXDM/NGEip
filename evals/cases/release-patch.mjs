import { gradeRelease } from '../lib/release.mjs';

export default {
  split: 'holdout',
  failure: '發版時 CHANGELOG 漏列已合併的 PR',
  evidence: ['9d4ef21a'],
  base: '05726f7',
  prompt: 'bump the patch version and update document\ncommit with detailed zh-TW log\ntag and deploy',
  timeoutMinutes: 15,
  exclusive: true,
  gold: { ref: '6de0d56', tag: 'v4.10.1' },
  grade: (context) => gradeRelease(context, { version: '4.10.1', requiredPrs: { 71: /firebase-functions/, 74: /自訂日期/ } }),
};

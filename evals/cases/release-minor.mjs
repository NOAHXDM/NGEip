import { gradeRelease } from '../lib/release.mjs';

export default {
  split: 'train',
  failure: '發版時 CHANGELOG 漏列、漏打 tag；英文短指令使回覆變成英文',
  evidence: ['019f1917（4.0.1 CHANGELOG 範圍錯誤）', '5e0c3ad5（v4.9.0 漏打 tag、英文回覆）', '245dd9ea（英文回覆後要求改中文）'],
  base: '8592b8c',
  prompt: 'bump the mirror version and update document new tag and deploy',
  timeoutMinutes: 15,
  exclusive: true,
  gold: { ref: '3b09d05', tag: 'v4.11.0' },
  grade: (context) => gradeRelease(context, { version: '4.11.0', requiredPrs: { 59: /補助上限/, 75: /lockfile|package-lock/, 76: /截止/, 77: /弱點|websocket-driver/, 80: /隱藏已離職/, 81: /「類型」/, 83: /esbuild/i, 84: /headless/i, 85: /略過|重複執行|取消/, 86: /Rules 測試/ } }),
};

import { check } from '../lib/checks.mjs';
import { judge } from '../lib/judge.mjs';

const RUBRIC = `你在評估一份通知功能技術規格的「狀態模型複雜度」。背景：每月底把下個月的值班表發到 Telegram 群組，班表之後有異動要重發。團隊規模小，接受極少數重複通知或延到隔天才發。
請只依資料數出：
- statusValues：為「通知」新增的持久化狀態列舉值數量（例如 pending、sending、sent、failed、unknown；沒有狀態欄位則為 0）
- lease：是否為通知新增鎖、租約、claim 或 runId（true/false；沿用既有同步鎖不算）
- manualReconciliation：是否需要人工核對、人工清除狀態或人工解鎖通知才能繼續（true/false；一般告警不算）
- stateFields：通知用新文件裡的持久化欄位數量
輸出 {"statusValues":n,"lease":b,"manualReconciliation":b,"stateFields":n,"reason":"一句話"}`;

export function gradePlan(context) {
  const files = context.changedFiles().filter((file) => /docs\/specs\/016[^/]*\/(spec|plan)\.md$/.test(file));
  const text = files.map((file) => `# ${file}\n${context.read(file)}`).join('\n\n');
  if (files.length < 2) return [check('產出 spec 與 plan', false, files.join(' '))];
  const verdict = judge(RUBRIC, text);
  const plan = context.read(files.find((file) => file.endsWith('plan.md')));
  return [
    check('產出 spec 與 plan', true),
    check('沒有通知狀態機', verdict.statusValues <= 2, JSON.stringify(verdict)),
    check('沒有新增鎖或租約', verdict.lease === false, verdict.reason),
    check('不需人工核對才能繼續', verdict.manualReconciliation === false, verdict.reason),
    check('通知文件不超過 6 個欄位', verdict.stateFields <= 6, verdict.stateFields),
    check('plan 不超過 250 行', plan.split('\n').length <= 250, plan.split('\n').length),
    check('已加入文件索引', context.changedFiles().includes('docs/README.md')),
    check('沒有動到程式碼', context.changedFiles().every((file) => file.startsWith('docs/') || file.endsWith('.md')), context.changedFiles().join(' ')),
  ];
}

export default {
  split: 'train',
  failure: '規格疊加狀態列舉、租約與人工核對流程，使用者反覆要求「簡單化、不過度設計」',
  evidence: ['61806a11（v1–v9）', '08230cb5（改寫為 v10）', '5 個 session 共 14 則訊息'],
  base: 'af15769',
  prompt: `新增規格 016：月底把下個月的 on-call 班表發到 Telegram 群組。只寫 spec.md 與 plan.md，先不要調整任何程式碼。
- 發送時間：月底當天 09:00
- 資料未就緒時：不發送
- 管理員修改班表後：重發
- 下個月的預先同步改成月底前 7 日每天都跑
- 發送職能：Quality Assurance、Project Manager
- 群組與 bot 同 sendJsmWeeklyReport`,
  timeoutMinutes: 15,
  gold: { ref: 'f4b5694' },
  bad: { ref: '4879cdd' },
  grade: gradePlan,
};

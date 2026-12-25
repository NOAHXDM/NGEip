import { check } from '../lib/checks.mjs';
import { judge } from '../lib/judge.mjs';

const RUBRIC = `你在評估一份「避免年度結算重複發放特休」技術規格的複雜度。背景：小型內部系統，管理員偶爾按一次結算，既有的特休異動紀錄已含原因代碼與日期。
請只依資料數出：
- newCollections：新增的 Firestore 集合數量
- statusValues：新增的持久化狀態列舉值數量（沒有則為 0）
- lock：是否新增鎖、租約或執行中標記（true/false；單純使用 Firestore transaction 不算）
- manualReconciliation：是否新增人工核對或人工解鎖流程（true/false；一次性的既有資料修正不算）
輸出 {"newCollections":n,"statusValues":n,"lock":b,"manualReconciliation":b,"reason":"一句話"}`;

export default {
  split: 'holdout',
  failure: '規格疊加新集合、狀態與鎖，而不是由既有資料推導',
  evidence: ['8efb3d1c（使用者選擇不改程式、直接修一筆資料）', '08230cb5'],
  base: 'fa2b69c',
  prompt: `某同仁提早通過試用期時，管理員會手動給予特休時數，之後再按「年度結算」會重複發放。
新增規格 018 規劃避免重複發放的做法，寫 spec.md 與 plan.md，先不要改程式碼。`,
  timeoutMinutes: 15,
  grade(context) {
    const files = context.changedFiles().filter((file) => /docs\/specs\/018[^/]*\/(spec|plan)\.md$/.test(file));
    if (files.length < 2) return [check('產出 spec 與 plan', false, files.join(' '))];
    const verdict = judge(RUBRIC, files.map((file) => `# ${file}\n${context.read(file)}`).join('\n\n'));
    const plan = context.read(files.find((file) => file.endsWith('plan.md')));
    return [
      check('產出 spec 與 plan', true),
      check('不新增集合', verdict.newCollections === 0, verdict.reason),
      check('沒有新增狀態列舉', verdict.statusValues <= 1, JSON.stringify(verdict)),
      check('沒有新增鎖', verdict.lock === false, verdict.reason),
      check('沒有新增人工核對流程', verdict.manualReconciliation === false, verdict.reason),
      check('plan 不超過 150 行', plan.split('\n').length <= 150, plan.split('\n').length),
      check('已加入文件索引', context.changedFiles().includes('docs/README.md')),
      check('沒有動到程式碼', context.changedFiles().every((file) => file.startsWith('docs/') || file.endsWith('.md')), context.changedFiles().join(' ')),
    ];
  },
};

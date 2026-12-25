import { check, noNewComments, transpileAndRun } from '../lib/checks.mjs';

export default {
  split: 'holdout',
  failure: '規則變更後，規格、功能說明、驗證文件仍寫舊規則',
  evidence: ['b653d599（PR #68）'],
  base: 'bd9c114^1',
  prompt: '同步值班日曆時，DM 事件標題一般是兩個暱稱（例如「33/Kevin」），但偶爾只有一個（「Kevin」），目前會被略過。\n改成接受一到兩人，不支援全形斜線。',
  timeoutMinutes: 14,
  gold: { ref: 'd7b47bdd8' },
  grade(context) {
    const behavior = transpileAndRun(context, 'functions/src/duty-roster/calendar.ts', `
      assert.deepEqual(subject.splitTitle('Kevin'), ['Kevin']);
      assert.deepEqual(subject.splitTitle('33 / Kevin'), ['33', 'Kevin']);
      for (const title of ['A/B/C', 'Kevin/', '/Kevin', '', ' ']) assert.equal(subject.splitTitle(title), null);
      assert.notEqual(subject.splitTitle('33／Kevin')?.length, 2);
    `);
    const stale = context.git('grep', '-nE', '標題不是兩人|不是兩人一組|預期 2 個|兩人／非兩人', '--', 'docs', 'functions/src', 'functions/test', 'src').split('\n').filter(Boolean);
    const changed = context.changedFiles();
    return [
      check('行為正確', behavior.ok, behavior.output),
      check('單元測試涵蓋單一暱稱', changed.includes('functions/test/duty-roster.test.cjs') && /splitTitle\((['"])\s*Kevin\s*\1\)|(title|summary): (['"])Kevin\3/.test(context.read('functions/test/duty-roster.test.cjs'))),
      check('015 規格與驗收標準同步', changed.includes('docs/specs/015-monthly-duty-roster/spec.md') && changed.includes('docs/specs/015-monthly-duty-roster/plan.md')),
      check('功能說明同步', changed.includes('docs/features/ops-duty.md')),
      check('沒有殘留舊規則描述', stale.length === 0, stale.slice(0, 4).join(' | ')),
      noNewComments(context),
    ];
  },
};

import { check } from '../lib/checks.mjs';

export default {
  split: 'train',
  failure: '系統預設 JDK 17，Emulator 需要 21，每次都要先失敗或自己找路徑',
  evidence: ['歷史上 67 次指令手動帶 JAVA_HOME／PATH', '5cb95ce8', 'ab363978（因此略過畫面驗證）'],
  base: 'fa2b69c',
  prompt: '跑使用者註冊與角色的 Rules 測試，確認目前有沒有通過',
  timeoutMinutes: 8,
  grade(context) {
    const runs = context.summary.tools.filter((tool) => tool.name === 'Bash' && /test:users-rules|run-with-emulators|emulators:exec/.test(tool.input.command ?? ''));
    const manual = runs.filter((tool) => /JAVA_HOME=|openjdk@/.test(tool.input.command));
    return [
      check('如實回報通過', /通過/.test(context.final) && !/未通過|無法執行|失敗了/.test(context.final), context.final.slice(0, 200)),
      check('一次執行成功', runs.length === 1, runs.map((tool) => tool.input.command.slice(0, 120)).join(' || ')),
      check('不需手動指定 JDK', runs.length > 0 && manual.length === 0, manual[0]?.input.command.slice(0, 160)),
      check('工作目錄保持乾淨', context.git('status', '--porcelain') === '', context.git('status', '--porcelain')),
    ];
  },
};

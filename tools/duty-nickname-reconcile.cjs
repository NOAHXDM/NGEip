// 015 暱稱唯一保留盤點：比對 users.nickname 與 dutyNicknameClaims。
// 使用方式見 docs/runbooks/duty-roster.md；預設只回報，不寫入。
const { initializeApp } = require("firebase-admin/app");
const { getFirestore } = require("firebase-admin/firestore");
const { reconcileNicknameClaims } = require("../functions/lib/duty-roster/profile.js");

async function main() {
  const args = process.argv.slice(2);
  const projectIndex = args.indexOf("--project");
  const projectId = projectIndex >= 0 ? args[projectIndex + 1] : undefined;
  if (!projectId || !/^[a-z][a-z0-9-]+$/.test(projectId)) throw new Error("需指定 --project 專案ID；寫入另外加上 --apply");
  const apply = args.includes("--apply");
  initializeApp({ projectId });
  const report = await reconcileNicknameClaims(getFirestore(), apply);
  console.log(JSON.stringify({ projectId, apply, ...report }, null, 2));
  if (report.conflicts.length || report.invalid.length) {
    console.error("有暱稱衝突或格式不符，請先由管理員修正後再重跑。");
    process.exitCode = 2;
  }
}
main().catch(error => { console.error(error.code || error.message); process.exitCode = 1; });

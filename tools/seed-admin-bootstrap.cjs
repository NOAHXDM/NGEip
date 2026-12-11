// 部署新版 firestore.rules 之前，為既有專案建立 systemConfig/adminBootstrap。
// 新 Rules 只允許「adminBootstrap 尚不存在」時由首位註冊者成為管理員；
// 既有專案若沒有這份文件，任何新註冊者都可能宣告自己是首位管理員，因此必須先執行本工具再部署 Rules。
//
// 用法：
//   node tools/seed-admin-bootstrap.cjs --project <專案ID>          # 只檢查，不寫入
//   node tools/seed-admin-bootstrap.cjs --project <專案ID> --apply  # 寫入
// 需以具 Firestore 寫入權限的 ADC 執行（例如 gcloud auth application-default login）。
const { initializeApp } = require('firebase-admin/app');
const { FieldValue, getFirestore } = require('firebase-admin/firestore');

function pickBootstrapAdmin(admins) {
  // 以最早到職（startDate）的管理員作為首位管理員；無 startDate 者排最後，再以 uid 排序保持穩定。
  const time = (value) => (value && typeof value.toMillis === 'function' ? value.toMillis() : Number.POSITIVE_INFINITY);
  return [...admins].sort((a, b) => time(a.startDate) - time(b.startDate) || a.uid.localeCompare(b.uid))[0] ?? null;
}

function parseArgs(args) {
  const index = args.indexOf('--project');
  const projectId = index >= 0 ? args[index + 1] : undefined;
  // 必須明確給專案 ID；缺值時不可讓 Admin SDK 退回 ADC／環境變數的預設專案。
  if (typeof projectId !== 'string' || !/^[a-z][a-z0-9-]{4,28}[a-z0-9]$/.test(projectId)) {
    throw new Error('需指定 --project 專案ID');
  }
  return { projectId, apply: args.includes('--apply') };
}

async function main() {
  const { projectId, apply } = parseArgs(process.argv.slice(2));

  initializeApp({ projectId });
  const db = getFirestore();
  const bootstrapRef = db.doc('systemConfig/adminBootstrap');
  const existing = await bootstrapRef.get();
  if (existing.exists) {
    console.log(JSON.stringify({ projectId, status: 'already-exists', adminUid: existing.get('adminUid') }));
    return;
  }

  const snapshot = await db.collection('users').where('role', '==', 'admin').select('startDate').get();
  const admins = snapshot.docs.map((d) => ({ uid: d.id, startDate: d.get('startDate') }));
  const chosen = pickBootstrapAdmin(admins);
  if (!chosen) throw new Error('找不到任何管理員；全新專案不需執行本工具，首位註冊者會自動建立 adminBootstrap');

  console.log(JSON.stringify({ projectId, admins: admins.length, adminUid: chosen.uid, apply }));
  if (!apply) return;
  await bootstrapRef.create({ adminUid: chosen.uid, createdAt: FieldValue.serverTimestamp(), seededBy: 'tools/seed-admin-bootstrap.cjs' });
  console.log(JSON.stringify({ projectId, status: 'created', adminUid: chosen.uid }));
}

if (require.main === module) {
  main().catch((error) => {
    console.error(error.message || error);
    process.exit(1);
  });
}

module.exports = { parseArgs, pickBootstrapAdmin };

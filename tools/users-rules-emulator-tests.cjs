const { readFileSync } = require('node:fs');
const path = require('node:path');
const { initializeTestEnvironment, assertFails, assertSucceeds } = require('@firebase/rules-unit-testing');
const { collection, deleteDoc, doc, getDoc, getDocs, serverTimestamp, setDoc, updateDoc, writeBatch } = require('firebase/firestore');

// users 註冊與角色的 Security Rules 驗證：
// - 只有系統第一位註冊者可成為管理員（同 batch 建立 systemConfig/adminBootstrap）
// - 之後的註冊者一律為 user，管理員身分只能由既有管理員指派
// - 本人不可修改自己的 role、email（管理員除外）
const projectId = 'demo-users-rules';
const bootstrapPath = ['systemConfig', 'adminBootstrap'];

const registration = (email, role = 'user', overrides = {}) => ({
  email,
  name: '測試同仁',
  remainingLeaveHours: 0,
  remoteWorkEligibility: 'N/A',
  remoteWorkRecommender: [],
  role,
  startDate: serverTimestamp(),
  ...overrides,
});

function contextFor(env, uid) {
  return env.authenticatedContext(uid, { email: `${uid}@example.com` }).firestore();
}

function registerAdmin(db, uid) {
  const batch = writeBatch(db);
  batch.set(doc(db, 'users', uid), registration(`${uid}@example.com`, 'admin'));
  batch.set(doc(db, ...bootstrapPath), { adminUid: uid, createdAt: serverTimestamp() });
  return batch.commit();
}

async function main() {
  const env = await initializeTestEnvironment({
    projectId,
    firestore: { rules: readFileSync(path.join(__dirname, '..', 'firestore.rules'), 'utf8') },
  });
  try {
    // ── 情境 A：全新系統（尚無 adminBootstrap） ──
    await env.clearFirestore();
    const anonymousDb = env.unauthenticatedContext().firestore();
    const firstDb = contextFor(env, 'first');
    const secondDb = contextFor(env, 'second');

    // 1. 未登入不可建立任何 users 文件。
    await assertFails(setDoc(doc(anonymousDb, 'users', 'first'), registration('first@example.com')));
    // 2. 不可替別人建立文件。
    await assertFails(setDoc(doc(firstDb, 'users', 'second'), registration('second@example.com')));
    // 3. 只建 admin 文件、不建 bootstrap → 拒絕；只建 bootstrap、不建 admin 文件 → 拒絕。
    await assertFails(setDoc(doc(firstDb, 'users', 'first'), registration('first@example.com', 'admin')));
    await assertFails(setDoc(doc(firstDb, ...bootstrapPath), { adminUid: 'first', createdAt: serverTimestamp() }));
    // 4. bootstrap 不可指向別人。
    {
      const batch = writeBatch(firstDb);
      batch.set(doc(firstDb, 'users', 'first'), registration('first@example.com', 'admin'));
      batch.set(doc(firstDb, ...bootstrapPath), { adminUid: 'second', createdAt: serverTimestamp() });
      await assertFails(batch.commit());
    }
    // 5. 第一位註冊者：admin 文件＋bootstrap 同 batch → 允許。
    await assertSucceeds(registerAdmin(firstDb, 'first'));

    // 6. 第二位起不可成為管理員（含同 batch 重建 bootstrap）。
    await assertFails(registerAdmin(secondDb, 'second'));
    await assertFails(setDoc(doc(secondDb, 'users', 'second'), registration('second@example.com', 'admin')));
    // 7. 註冊欄位必須為白名單與初始值。
    await assertFails(setDoc(doc(secondDb, 'users', 'second'), registration('second@example.com', 'user', { jobTitle: 'Infrastructure' })));
    await assertFails(setDoc(doc(secondDb, 'users', 'second'), registration('second@example.com', 'user', { remainingLeaveHours: 80 })));
    await assertFails(setDoc(doc(secondDb, 'users', 'second'), registration('second@example.com', 'user', { remoteWorkEligibility: 'Y' })));
    await assertFails(setDoc(doc(secondDb, 'users', 'second'), registration('second@example.com', 'user', { remoteWorkRecommender: ['first'] })));
    await assertFails(setDoc(doc(secondDb, 'users', 'second'), registration('other@example.com')));
    await assertFails(setDoc(doc(secondDb, 'users', 'second'), registration('second@example.com', 'user', { startDate: new Date('2020-01-01') })));
    await assertFails(setDoc(doc(secondDb, 'users', 'second'), registration('second@example.com', 'superuser')));
    // 7b. 姓名須為 1～50 字的字串，不可只有空白。
    await assertFails(setDoc(doc(secondDb, 'users', 'second'), registration('second@example.com', 'user', { name: '' })));
    await assertFails(setDoc(doc(secondDb, 'users', 'second'), registration('second@example.com', 'user', { name: '   ' })));
    await assertFails(setDoc(doc(secondDb, 'users', 'second'), registration('second@example.com', 'user', { name: '同'.repeat(51) })));
    await assertFails(setDoc(doc(secondDb, 'users', 'second'), registration('second@example.com', 'user', { name: 123 })));
    // 7c. Email 比對不分大小寫（Auth token 為小寫，舊版前端可能寫入原始大小寫）。
    {
      const mixedDb = env.authenticatedContext('mixed', { email: 'mixed.case@example.com' }).firestore();
      await assertSucceeds(setDoc(doc(mixedDb, 'users', 'mixed'), registration('Mixed.Case@Example.COM', 'user', { name: '同'.repeat(50) })));
    }
    // 8. 一般註冊 → 允許。
    await assertSucceeds(setDoc(doc(secondDb, 'users', 'second'), registration('second@example.com')));

    // 9. bootstrap 不可修改或刪除（含管理員）；已有 users 文件者不可另建。
    await assertFails(updateDoc(doc(firstDb, ...bootstrapPath), { adminUid: 'second' }));
    await assertFails(deleteDoc(doc(firstDb, ...bootstrapPath)));
    await assertFails(updateDoc(doc(secondDb, ...bootstrapPath), { adminUid: 'second' }));
    // bootstrap 前端用不到，一律不可讀（含管理員）。
    await assertFails(getDoc(doc(secondDb, ...bootstrapPath)));
    await assertFails(getDoc(doc(firstDb, ...bootstrapPath)));
    await assertFails(getDoc(doc(anonymousDb, ...bootstrapPath)));

    // 10. 本人不可改自己的 role／email；可改一般欄位（jobTitle 不由 Rules 限制，前端僅管理員可編輯）。
    await assertFails(updateDoc(doc(secondDb, 'users', 'second'), { role: 'admin' }));
    await assertFails(updateDoc(doc(secondDb, 'users', 'second'), { email: 'x@example.com' }));
    await assertFails(updateDoc(doc(secondDb, 'users', 'second'), { remainingLeaveHours: 999 }));
    await assertSucceeds(updateDoc(doc(secondDb, 'users', 'second'), { jobTitle: 'Infrastructure' }));
    await assertSucceeds(updateDoc(doc(secondDb, 'users', 'second'), { name: '改名', telegramUsername: 'second' }));
    // 11. 一般使用者不可改別人。
    await assertFails(updateDoc(doc(secondDb, 'users', 'first'), { name: '竄改' }));

    const forgedHistory = { actionBy: 'second', attendanceId: 'none', hours: 8 };
    await assertFails(setDoc(doc(secondDb, 'users', 'second', 'leaveTransactionHistory', 'forged'), forgedHistory));
    await assertFails(setDoc(doc(anonymousDb, 'users', 'second', 'leaveTransactionHistory', 'forged'), forgedHistory));

    // 12. 管理員可指派他人為管理員、改他人與自己的 jobTitle。
    await assertSucceeds(updateDoc(doc(firstDb, 'users', 'second'), { jobTitle: 'Backend Developer' }));
    await assertSucceeds(updateDoc(doc(firstDb, 'users', 'first'), { jobTitle: 'Infrastructure' }));
    await assertSucceeds(updateDoc(doc(firstDb, 'users', 'second'), { role: 'admin' }));
    // 被指派後的管理員可改自己的 jobTitle。
    await assertSucceeds(updateDoc(doc(secondDb, 'users', 'second'), { jobTitle: 'Database Administrator' }));

    // 13. users 與特休異動紀錄僅登入者可讀；管理員可調整餘額並建立紀錄。
    const newcomerBeforeProfileDb = contextFor(env, 'no-profile');
    await assertFails(getDoc(doc(anonymousDb, 'users', 'first')));
    await assertFails(getDocs(collection(anonymousDb, 'users')));
    await assertSucceeds(getDocs(collection(newcomerBeforeProfileDb, 'users')));
    await assertSucceeds(updateDoc(doc(firstDb, 'users', 'second'), { remainingLeaveHours: 8 }));
    await assertSucceeds(setDoc(doc(firstDb, 'users', 'second', 'leaveTransactionHistory', 'h1'), { actionBy: 'first', hours: 8 }));
    await assertFails(getDoc(doc(anonymousDb, 'users', 'second', 'leaveTransactionHistory', 'h1')));
    await assertSucceeds(getDoc(doc(newcomerBeforeProfileDb, 'users', 'second', 'leaveTransactionHistory', 'h1')));

    // ── 情境 B：既有系統（已有管理員，部署前以 seed 工具建立 bootstrap） ──
    await env.clearFirestore();
    await env.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'users', 'legacy-admin'), { role: 'admin', email: 'legacy-admin@example.com' });
      await setDoc(doc(db, ...bootstrapPath), { adminUid: 'legacy-admin', createdAt: new Date() });
    });
    const newcomerDb = contextFor(env, 'newcomer');
    await assertFails(registerAdmin(newcomerDb, 'newcomer'));
    await assertFails(setDoc(doc(newcomerDb, 'users', 'newcomer'), registration('newcomer@example.com', 'admin')));
    await assertSucceeds(setDoc(doc(newcomerDb, 'users', 'newcomer'), registration('newcomer@example.com')));

    console.log('users rules emulator tests passed');
  } finally {
    await env.cleanup();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});

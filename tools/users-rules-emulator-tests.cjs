const { readFileSync } = require('node:fs');
const path = require('node:path');
const { initializeTestEnvironment, assertFails, assertSucceeds } = require('@firebase/rules-unit-testing');
const { collection, deleteDoc, doc, getDoc, getDocs, serverTimestamp, setDoc, updateDoc } = require('firebase/firestore');

const projectId = 'demo-users-rules';

const profile = (email, role = 'user') => ({
  email,
  name: '測試同仁',
  remainingLeaveHours: 0,
  remoteWorkEligibility: 'N/A',
  remoteWorkRecommender: [],
  role,
  startDate: serverTimestamp(),
});

function contextFor(env, uid) {
  return env.authenticatedContext(uid, { email: `${uid}@example.com` }).firestore();
}

async function main() {
  const env = await initializeTestEnvironment({
    projectId,
    firestore: { rules: readFileSync(path.join(__dirname, '..', 'firestore.rules'), 'utf8') },
  });
  try {
    await env.clearFirestore();
    const anonymousDb = env.unauthenticatedContext().firestore();
    const firstDb = contextFor(env, 'first');
    const secondDb = contextFor(env, 'second');
    const newcomerDb = contextFor(env, 'newcomer');

    await assertFails(setDoc(doc(firstDb, 'users', 'first'), profile('first@example.com', 'admin')));
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'users', 'first'), profile('first@example.com', 'admin'));
      await setDoc(doc(ctx.firestore(), 'users', 'second'), profile('second@example.com'));
      await setDoc(doc(ctx.firestore(), 'systemConfig', 'adminBootstrap'), { adminUid: 'first' });
    });

    for (const db of [anonymousDb, newcomerDb, secondDb, firstDb]) {
      await assertFails(setDoc(doc(db, 'users', 'newcomer'), profile('newcomer@example.com')));
      await assertFails(getDoc(doc(db, 'systemConfig', 'adminBootstrap')));
      await assertFails(setDoc(doc(db, 'systemConfig', 'adminBootstrap'), { adminUid: 'newcomer' }));
      await assertFails(deleteDoc(doc(db, 'systemConfig', 'adminBootstrap')));
    }

    // 10. 本人不可改自己的 role／email／離職日；可改一般欄位（jobTitle 不由 Rules 限制，前端僅管理員可編輯）。
    await assertFails(updateDoc(doc(secondDb, 'users', 'second'), { role: 'admin' }));
    await assertFails(updateDoc(doc(secondDb, 'users', 'second'), { email: 'x@example.com' }));
    await assertFails(updateDoc(doc(secondDb, 'users', 'second'), { remainingLeaveHours: 999 }));
    await assertFails(updateDoc(doc(secondDb, 'users', 'second'), { exitDate: null }));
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

    // 13. users 與特休異動紀錄僅在職同仁可讀；管理員可調整餘額並建立紀錄。
    await assertFails(getDoc(doc(anonymousDb, 'users', 'first')));
    await assertFails(getDocs(collection(anonymousDb, 'users')));
    await assertFails(getDocs(collection(newcomerDb, 'users')));
    await assertSucceeds(getDocs(collection(secondDb, 'users')));
    await assertSucceeds(updateDoc(doc(firstDb, 'users', 'second'), { remainingLeaveHours: 8 }));
    await assertSucceeds(setDoc(doc(firstDb, 'users', 'second', 'leaveTransactionHistory', 'h1'), { actionBy: 'first', hours: 8 }));
    await assertFails(getDoc(doc(anonymousDb, 'users', 'second', 'leaveTransactionHistory', 'h1')));
    await assertFails(getDoc(doc(newcomerDb, 'users', 'second', 'leaveTransactionHistory', 'h1')));
    await assertSucceeds(getDoc(doc(secondDb, 'users', 'second', 'leaveTransactionHistory', 'h1')));

    console.log('users rules emulator tests passed');
  } finally {
    await env.cleanup();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});

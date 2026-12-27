const { readFileSync } = require('node:fs');
const path = require('node:path');
const { initializeTestEnvironment, assertFails, assertSucceeds } = require('@firebase/rules-unit-testing');
const { deleteDoc, doc, getDoc, serverTimestamp, setDoc, updateDoc } = require('firebase/firestore');

// systemConfig/license 與 evaluationCycles.completedAssignments 的 Security Rules 驗證。
const projectId = 'demo-system-config-rules';
const adminUid = 'config-admin';
const userUid = 'config-user';
const licensePath = ['systemConfig', 'license'];

const defaultLicense = () => ({
  maxUsers: 10,
  lastUpdated: serverTimestamp(),
  initialSettlementYear: 2026,
  timeFilterRange: false,
  overtimePriorityReplacedByLeave: [],
});

const settings = (overrides = {}) => ({
  maxUsers: 20,
  initialSettlementYear: 2024,
  timeFilterRange: true,
  overtimePriorityReplacedByLeave: [1, 2],
  ...overrides,
});

async function main() {
  const env = await initializeTestEnvironment({
    projectId,
    firestore: { rules: readFileSync(path.join(__dirname, '..', 'firestore.rules'), 'utf8') },
  });
  try {
    await env.clearFirestore();
    await env.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'users', adminUid), { role: 'admin' });
      await setDoc(doc(db, 'users', userUid), { role: 'user' });
    });

    const anonymousDb = env.unauthenticatedContext().firestore();
    const userDb = env.authenticatedContext(userUid).firestore();
    const adminDb = env.authenticatedContext(adminUid).firestore();

    for (const db of [anonymousDb, userDb, adminDb]) {
      await assertFails(setDoc(doc(db, ...licensePath), defaultLicense()));
    }
    await env.withSecurityRulesDisabled((ctx) => setDoc(doc(ctx.firestore(), ...licensePath), defaultLicense()));

    await assertFails(getDoc(doc(anonymousDb, ...licensePath)));
    await assertFails(getDoc(doc(env.authenticatedContext('no-profile').firestore(), ...licensePath)));
    await assertSucceeds(getDoc(doc(userDb, ...licensePath)));

    // 3. 非管理員（含未登入）不得修改設定。
    await assertFails(setDoc(doc(anonymousDb, ...licensePath), settings(), { merge: true }));
    await assertFails(setDoc(doc(userDb, ...licensePath), settings(), { merge: true }));
    await assertFails(updateDoc(doc(userDb, ...licensePath), { maxUsers: 9999 }));
    await assertFails(updateDoc(doc(userDb, ...licensePath), { timeFilterRange: true }));

    // 4. 管理員可修改，但仍需通過欄位驗證。
    await assertSucceeds(setDoc(doc(adminDb, ...licensePath), settings(), { merge: true }));
    await assertFails(setDoc(doc(adminDb, ...licensePath), settings({ maxUsers: 0 }), { merge: true }));
    await assertFails(setDoc(doc(adminDb, ...licensePath), settings({ initialSettlementYear: 0 }), { merge: true }));
    await assertFails(setDoc(doc(adminDb, ...licensePath), settings({ maxUsers: '20' }), { merge: true }));

    // 6. 任何人都不得刪除授權設定。
    await assertFails(deleteDoc(doc(adminDb, ...licensePath)));

    // 7. 考核週期僅管理員可寫，一般使用者不得更新 completedAssignments（#50）。
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'evaluationCycles', 'c1'), {
        name: 'c1', status: 'active', totalAssignments: 3, completedAssignments: 1,
      });
    });
    await assertFails(updateDoc(doc(userDb, 'evaluationCycles', 'c1'), { completedAssignments: 3 }));
    await assertFails(updateDoc(doc(userDb, 'evaluationCycles', 'c1'), { completedAssignments: 0 }));
    await assertFails(updateDoc(doc(userDb, 'evaluationCycles', 'c1'), { completedAssignments: 2 }));
    await assertFails(updateDoc(doc(anonymousDb, 'evaluationCycles', 'c1'), { completedAssignments: 3 }));
    await assertSucceeds(updateDoc(doc(adminDb, 'evaluationCycles', 'c1'), { completedAssignments: 0 }));

    console.log('system-config rules emulator tests passed');
  } finally {
    await env.cleanup();
  }
}

main().catch((error) => { console.error(error); process.exitCode = 1; });

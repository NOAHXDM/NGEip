const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const { initializeTestEnvironment, assertFails, assertSucceeds } = require('@firebase/rules-unit-testing');
const {
  addDoc, collection, collectionGroup, deleteDoc, doc, getDocs, query, setDoc, updateDoc, where,
} = require('firebase/firestore');

const projectId = 'demo-subsidy-rules';
const readProjectFile = (name) => readFileSync(path.join(__dirname, '..', name), 'utf8');
const installment = (installmentNumber) => ({
  installmentNumber, amount: 1000, recordedBy: 'admin', receivedDate: new Date(2026, installmentNumber, 5),
});

function assertInstallmentIndexes() {
  const { fieldOverrides } = JSON.parse(readProjectFile('firestore.indexes.json'));
  for (const fieldPath of ['installmentNumber', 'receivedDate']) {
    const override = fieldOverrides.find((item) => item.collectionGroup === 'installments' && item.fieldPath === fieldPath);
    assert.deepEqual(override?.indexes.map(({ queryScope, order }) => `${queryScope} ${order}`).sort(), [
      'COLLECTION ASCENDING', 'COLLECTION DESCENDING', 'COLLECTION_GROUP ASCENDING',
    ]);
  }
}

async function main() {
  assertInstallmentIndexes();
  const env = await initializeTestEnvironment({ projectId, firestore: { rules: readProjectFile('firestore.rules') } });
  try {
    await env.clearFirestore();
    await env.withSecurityRulesDisabled(async (context) => {
      const db = context.firestore();
      await setDoc(doc(db, 'users/admin'), { role: 'admin' });
      await setDoc(doc(db, 'users/member'), { role: 'user' });
      for (const [applicationId, userId] of [['own', 'member'], ['other', 'admin']]) {
        await setDoc(doc(db, 'subsidyApplications', applicationId), { userId, type: 1, status: 'approved' });
        for (const number of [1, 2]) {
          await setDoc(doc(db, 'subsidyApplications', applicationId, 'installments', `i${number}`), installment(number));
        }
      }
    });
    const anonymousDb = env.unauthenticatedContext().firestore();
    const memberDb = env.authenticatedContext('member').firestore();
    const adminDb = env.authenticatedContext('admin').firestore();

    const groupQueries = (db) => [
      query(collectionGroup(db, 'installments')),
      query(collectionGroup(db, 'installments'), where('installmentNumber', '>=', 1)),
      query(collectionGroup(db, 'installments'), where('receivedDate', '>=', new Date(2026, 0, 1)), where('receivedDate', '<', new Date(2027, 0, 1))),
    ];
    for (const db of [memberDb, adminDb]) {
      for (const groupQuery of groupQueries(db)) {
        assert.equal((await assertSucceeds(getDocs(groupQuery))).size, 4);
      }
    }
    for (const groupQuery of groupQueries(anonymousDb)) await assertFails(getDocs(groupQuery));

    assert.equal((await assertSucceeds(getDocs(collection(memberDb, 'subsidyApplications/other/installments')))).size, 2);
    await assertFails(getDocs(collection(anonymousDb, 'subsidyApplications/other/installments')));
    await assertFails(getDocs(collectionGroup(memberDb, 'unlistedSubcollection')));

    for (const db of [anonymousDb, memberDb]) {
      await assertFails(addDoc(collection(db, 'subsidyApplications/own/installments'), installment(3)));
    }
    await assertSucceeds(addDoc(collection(adminDb, 'subsidyApplications/own/installments'), installment(3)));
    for (const db of [anonymousDb, memberDb, adminDb]) {
      await assertFails(updateDoc(doc(db, 'subsidyApplications/own/installments/i1'), { amount: 1 }));
      await assertFails(deleteDoc(doc(db, 'subsidyApplications/own/installments/i1')));
      for (const parent of ['users/member', 'unlisted/parent', 'unlisted/a/nested/b']) {
        await assertFails(setDoc(doc(db, `${parent}/installments/i1`), installment(1)));
      }
    }
    console.log('subsidy rules emulator tests passed');
  } finally {
    await env.cleanup();
  }
}

main().catch((error) => { console.error(error); process.exitCode = 1; });

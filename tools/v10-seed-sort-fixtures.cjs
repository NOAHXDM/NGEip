// Synthetic sorting fixtures only; Firebase Admin always targets the loopback emulator.
process.env.FIRESTORE_EMULATOR_HOST = '127.0.0.1:8080';
const { initializeApp, deleteApp } = require('firebase-admin/app');
const { getFirestore, Timestamp } = require('firebase-admin/firestore');
const app = initializeApp({ projectId: 'noahxdm-eip' });
(async () => {
  const db = getFirestore(app);
  const now = new Date();
  const date = (day) => Timestamp.fromDate(new Date(now.getFullYear(), now.getMonth(), day, 12));
  const batch = db.batch();
  for (const [id, name] of [['a', 'Zoe 測試'], ['z', 'Amy 測試']]) {
    const uid = `v10-sort-${id}`;
    batch.set(db.doc(`users/${uid}`), { name, role: 'user', email: `${uid}@example.test`, startDate: date(1) });
    for (const status of ['pending', 'approved']) {
      batch.set(db.doc(`subsidyApplications/v10-sort-${id}-${status}`), {
        userId: uid, type: status === 'approved' ? 1 : 3, status,
        applicationDate: date(id === 'a' ? 10 : 11), invoiceAmount: 36000,
        content: `排序驗證 ${name}`, createdAt: date(1), updatedAt: date(1),
      });
    }
  }
  for (const day of [10, 11]) {
    batch.set(db.doc(`subsidyApplications/v10-sort-mine-${day}`), {
      userId: 'v10-admin', type: 3, status: 'pending', applicationDate: date(day),
      invoiceAmount: day * 100, content: `排序驗證 我的申請 ${day}`, createdAt: date(1), updatedAt: date(1),
    });
    batch.set(db.doc(`mealSubsidies/v10-sort-${day}`), {
      date: date(day), dayOfWeek: date(day).toDate().getDay(),
      meals: [{ userId: 'v10-admin', orderContent: '排序驗證午餐', amount: day * 10 }],
      dailyTotal: day * 10, userIds: ['v10-admin'], createdAt: date(1), updatedAt: date(1),
    });
  }
  await batch.commit();
  console.log('Local sorting fixtures ready (2 users, 6 applications, 2 meals).');
})().finally(() => deleteApp(app));

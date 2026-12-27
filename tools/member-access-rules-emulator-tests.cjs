const test = require('node:test');
const { initializeTestEnvironment, assertFails, assertSucceeds } = require('@firebase/rules-unit-testing');
const {
  Timestamp, collection, collectionGroup, deleteDoc, deleteField, doc, getDoc, getDocs, query, serverTimestamp, setDoc, updateDoc, where, writeBatch,
} = require('firebase/firestore');
const { deleteObject, getBytes, ref, uploadBytes } = require('firebase/storage');

const PAST = Timestamp.fromMillis(Date.now() - 60_000);
const FUTURE = Timestamp.fromMillis(Date.now() + 86_400_000);
const activeMembers = {
  'member-missing': { role: 'user' },
  'member-null': { role: 'user', exitDate: null },
  'member-blank': { role: 'user', exitDate: '' },
  'member-future': { role: 'user', exitDate: FUTURE },
};
const activeAdmins = { admin: { role: 'admin' }, 'admin-future': { role: 'admin', exitDate: FUTURE } };
const leavers = {
  'left-member': { role: 'user', exitDate: PAST },
  'left-admin': { role: 'admin', exitDate: PAST },
  'left-callable-value': { role: 'admin', exitDate: 1 },
};
const activeUids = [...Object.keys(activeMembers), ...Object.keys(activeAdmins)];
const deniedUids = [...Object.keys(leavers), 'no-profile'];
const allUids = [...activeUids, ...deniedUids];

const scores = Object.fromEntries(Array.from({ length: 10 }, (_, index) => [`q${index + 1}`, 5]));
const attachment = (id, storagePath, uploadedBy) => ({
  id, storagePath, originalName: `${id}.pdf`, contentType: 'application/pdf', size: 5, uploadedBy, uploadedAt: PAST,
});
const pdf = () => new Blob(['%PDF-'], { type: 'application/pdf' });
const requestPath = (uid, name) => `request-attachments/attendance/log-${uid}/${name}-${uid}/${name}-${uid}-file`;
const journeyPath = (uid, name) => `journey-event-attachments/target/event-${uid}/${name}-${uid}/${name}-${uid}-file`;

function requestSession(uid, name) {
  return {
    requestKind: 'attendance', requestId: `log-${uid}`, ownerUid: uid, actorUid: uid, status: 'uploading',
    plannedAttachments: [{ id: `${name}-${uid}-file` }], plannedPaths: [requestPath(uid, name)],
  };
}

function journeySession(uid, name) {
  return {
    eventId: `event-${uid}`, targetUserId: 'target', actorUid: uid, status: 'uploading',
    plannedAttachments: [{ id: `${name}-${uid}-file` }], plannedPaths: [journeyPath(uid, name)],
  };
}

const requestMetadata = (uid, name) => ({
  contentType: 'application/pdf',
  customMetadata: {
    requestKind: 'attendance', requestId: `log-${uid}`, attachmentId: `${name}-${uid}-file`, ownerUid: uid, uploadedBy: uid,
  },
});
const journeyMetadata = (uid, name) => ({
  contentType: 'application/pdf',
  customMetadata: { eventId: `event-${uid}`, targetUserId: 'target', attachmentId: `${name}-${uid}-file`, uploadedBy: uid },
});

const journeyEvent = (uid, overrides = {}) => ({
  targetUserId: 'target', eventDate: PAST, title: '事件', content: '', attachments: [], createdBy: uid, createdAt: PAST,
  updatedBy: uid, updatedAt: PAST, lastAuditId: 'initial', deleteAuditId: `delete-${uid}`, ...overrides,
});
const journeyAudit = (uid, action) => ({
  eventId: `event-${uid}`, targetUserId: 'target', action, actorUid: uid, actionAt: serverTimestamp(),
  title: '事件', changedFields: [], attachmentSummary: [],
});

let env;

async function seed() {
  await Promise.all([env.clearFirestore(), env.clearStorage()]);
  await env.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore();
    const storage = context.storage();
    const records = {
      'systemConfig/license': { maxUsers: 10, initialSettlementYear: 2024, timeFilterRange: false, overtimePriorityReplacedByLeave: [] },
      'dutyRosterDays/2026-12-11': { month: '2026-12' },
      'dutySyncState/2026-12': { lastAttempt: { ok: true } },
      'attendanceStats/2026-12': { stats: [] },
      'mealSubsidies/2026-12-11': { meals: [] },
      'userMealStats/target_2026-12': { userId: 'target' },
      'subsidyStats/2026': {},
      'evaluationCycles/cycle': { deadline: FUTURE, createdAt: PAST },
      'users/target': { role: 'user', remainingLeaveHours: 16 },
      'users/target/leaveTransactionHistory/h': { hours: 8, date: PAST },
    };
    for (const [uid, profile] of Object.entries({ ...activeMembers, ...activeAdmins, ...leavers })) {
      records[`users/${uid}`] = { name: uid, email: `${uid}@example.com`, remainingLeaveHours: 16, ...profile };
    }
    for (const uid of allUids) {
      const queued = attachment(`queued-${uid}-file`, requestPath(uid, 'queued'), uid);
      const journeyQueued = attachment(`journey-queued-${uid}-file`, journeyPath(uid, 'journey-queued'), uid);
      Object.assign(records, {
        [`attendanceLogs/log-${uid}`]: { userId: uid, status: 'pending', type: 1, hours: 8, attachments: [] },
        [`attendanceLogs/log-${uid}/auditTrail/a`]: { action: '建立', actionBy: uid },
        [`subsidyApplications/subsidy-${uid}`]: { userId: uid, status: 'pending', attachments: [] },
        [`subsidyApplications/subsidy-${uid}/auditTrail/a`]: { action: '建立', actionBy: uid },
        [`subsidyApplications/subsidy-${uid}/installments/i`]: { installmentNumber: 1 },
        [`requestAttachmentUploadSessions/upload-${uid}`]: requestSession(uid, 'upload'),
        [`requestAttachmentUploadSessions/residual-${uid}`]: requestSession(uid, 'residual'),
        [`requestAttachmentUploadSessions/update-${uid}`]: requestSession(uid, 'update'),
        [`requestAttachmentCleanupQueue/queued-${uid}-file`]: {
          requestKind: 'attendance', requestId: `log-${uid}`, ownerUid: uid, actorUid: uid, attachment: queued, attemptCount: 0,
        },
        [`userJourneyEvents/event-${uid}`]: journeyEvent(uid),
        [`journeyEventAttachmentUploadSessions/journey-upload-${uid}`]: journeySession(uid, 'journey-upload'),
        [`journeyEventAttachmentUploadSessions/journey-residual-${uid}`]: journeySession(uid, 'journey-residual'),
        [`journeyEventAttachmentUploadSessions/journey-update-${uid}`]: journeySession(uid, 'journey-update'),
        [`journeyEventAttachmentCleanupQueue/journey-queued-${uid}-file`]: {
          eventId: `event-${uid}`, targetUserId: 'target', actorUid: uid, attachment: journeyQueued, attemptCount: 0,
        },
        [`evaluationAssignments/${uid}_cycle_target`]: { evaluatorUid: uid, evaluateeUid: 'target', cycleId: 'cycle', status: 'pending' },
        [`evaluationAssignments/${uid}_cycle_done`]: { evaluatorUid: uid, evaluateeUid: 'done', cycleId: 'cycle', status: 'completed' },
        [`evaluationForms/${uid}_cycle_done`]: {
          assignmentId: `${uid}_cycle_done`, evaluatorUid: uid, evaluateeUid: 'done', cycleId: 'cycle', scores,
          overallComment: '評'.repeat(20), anomalyFlags: [],
        },
        [`userAttributeSnapshots/cycle_${uid}`]: { userId: uid, cycleId: 'cycle', status: 'published', computedAt: PAST },
      });
    }
    await Promise.all(Object.entries(records).map(([path, data]) => setDoc(doc(db, path), data)));
    for (const uid of allUids) {
      await Promise.all([
        ...['residual', 'queued'].map((name) => uploadBytes(ref(storage, requestPath(uid, name)), pdf(), requestMetadata(uid, name))),
        ...['journey-residual', 'journey-queued'].map((name) => uploadBytes(ref(storage, journeyPath(uid, name)), pdf(), journeyMetadata(uid, name))),
        uploadBytes(ref(storage, `avatars/${uid}/avatar.webp`), new Blob(['x'], { type: 'image/webp' }), { contentType: 'image/webp' }),
      ]);
    }
  });
}

test.before(async () => { env = await initializeTestEnvironment({ projectId: 'demo-member-access' }); });
test.after(() => env.cleanup());
test.beforeEach(seed);

const reads = {
  其他同仁資料: (db) => getDoc(doc(db, 'users/target')),
  同仁清單: (db) => getDocs(collection(db, 'users')),
  特休異動: (db) => getDocs(collection(db, 'users/target/leaveTransactionHistory')),
  系統設定: (db) => getDoc(doc(db, 'systemConfig/license')),
  值班日: (db) => getDocs(query(collection(db, 'dutyRosterDays'), where('month', '==', '2026-12'))),
  值班同步狀態: (db) => getDoc(doc(db, 'dutySyncState/2026-12')),
  出勤: (db) => getDocs(collection(db, 'attendanceLogs')),
  出勤稽核: (db, uid) => getDocs(collection(db, `attendanceLogs/log-${uid}/auditTrail`)),
  出勤統計: (db) => getDoc(doc(db, 'attendanceStats/2026-12')),
  本人補助: (db, uid) => getDocs(query(collection(db, 'subsidyApplications'), where('userId', '==', uid))),
  補助稽核: (db, uid) => getDocs(collection(db, `subsidyApplications/subsidy-${uid}/auditTrail`)),
  補助分期: (db, uid) => getDocs(collection(db, `subsidyApplications/subsidy-${uid}/installments`)),
  跨申請分期: (db) => getDocs(collectionGroup(db, 'installments')),
  補助統計: (db) => getDocs(collection(db, 'subsidyStats')),
  餐費: (db) => getDocs(collection(db, 'mealSubsidies')),
  餐費統計: (db) => getDocs(collection(db, 'userMealStats')),
  歷程: (db) => getDocs(query(collection(db, 'userJourneyEvents'), where('targetUserId', '==', 'target'))),
  考核週期: (db) => getDocs(collection(db, 'evaluationCycles')),
  本人指派: (db, uid) => getDocs(query(collection(db, 'evaluationAssignments'), where('evaluatorUid', '==', uid))),
  本人表單: (db, uid) => getDocs(query(collection(db, 'evaluationForms'), where('evaluatorUid', '==', uid))),
  本人快照: (db, uid) => getDocs(query(collection(db, 'userAttributeSnapshots'), where('userId', '==', uid))),
  本人附件工作階段: (db, uid) => getDoc(doc(db, `requestAttachmentUploadSessions/upload-${uid}`)),
  本人附件清理佇列: (db, uid) => getDoc(doc(db, `requestAttachmentCleanupQueue/queued-${uid}-file`)),
  歷程附件工作階段: (db, uid) => getDoc(doc(db, `journeyEventAttachmentUploadSessions/journey-upload-${uid}`)),
  歷程附件清理佇列: (db, uid) => getDoc(doc(db, `journeyEventAttachmentCleanupQueue/journey-queued-${uid}-file`)),
};

function submitEvaluation(db, uid) {
  const id = `${uid}_cycle_target`;
  const batch = writeBatch(db);
  batch.set(doc(db, 'evaluationForms', id), {
    assignmentId: id, evaluatorUid: uid, evaluateeUid: 'target', cycleId: 'cycle', scores, overallComment: '評'.repeat(20), anomalyFlags: [],
  });
  batch.update(doc(db, 'evaluationAssignments', id), { status: 'completed', completedAt: serverTimestamp() });
  return batch.commit();
}

const failure = { attemptCount: 1, lastErrorCode: 'storage-delete-failed' };
const pendingCleanup = { status: 'cleanup-pending', updatedAt: PAST };
const memberWrites = {
  本人資料: (db, uid) => updateDoc(doc(db, 'users', uid), { photoUrl: 'x' }),
  新增出勤: (db, uid) => setDoc(doc(db, `attendanceLogs/new-${uid}`), { userId: uid, status: 'pending', type: 1, hours: 8, attachments: [] }),
  編輯本人出勤: (db, uid) => updateDoc(doc(db, `attendanceLogs/log-${uid}`), { reason: 'x' }),
  出勤稽核: (db, uid) => setDoc(doc(db, `attendanceLogs/log-${uid}/auditTrail/new`), { action: '更新', actionBy: uid }),
  新增補助: (db, uid) => setDoc(doc(db, `subsidyApplications/new-${uid}`), { userId: uid, status: 'pending', attachments: [] }),
  編輯本人補助: (db, uid) => updateDoc(doc(db, `subsidyApplications/subsidy-${uid}`), { content: 'x' }),
  補助稽核: (db, uid) => setDoc(doc(db, `subsidyApplications/subsidy-${uid}/auditTrail/new`), { action: '更新', actionBy: uid }),
  建立附件工作階段: (db, uid) => setDoc(doc(db, `requestAttachmentUploadSessions/new-${uid}`), requestSession(uid, 'new')),
  更新附件工作階段: (db, uid) => updateDoc(doc(db, `requestAttachmentUploadSessions/update-${uid}`), pendingCleanup),
  刪除附件工作階段: (db, uid) => deleteDoc(doc(db, `requestAttachmentUploadSessions/update-${uid}`)),
  更新附件清理佇列: (db, uid) => updateDoc(doc(db, `requestAttachmentCleanupQueue/queued-${uid}-file`), failure),
  刪除附件清理佇列: (db, uid) => deleteDoc(doc(db, `requestAttachmentCleanupQueue/queued-${uid}-file`)),
  新增歷程: (db, uid) => setDoc(doc(db, `userJourneyEvents/new-${uid}`), journeyEvent(uid)),
  更新歷程: (db, uid) => updateDoc(doc(db, `userJourneyEvents/event-${uid}`), { title: 'x', lastAuditId: 'next' }),
  歷程稽核: (db, uid) => setDoc(doc(db, `userJourneyEventAudits/update-${uid}`), journeyAudit(uid, 'update')),
  建立歷程附件工作階段: (db, uid) => setDoc(doc(db, `journeyEventAttachmentUploadSessions/new-${uid}`), journeySession(uid, 'new')),
  更新歷程附件工作階段: (db, uid) => updateDoc(doc(db, `journeyEventAttachmentUploadSessions/journey-update-${uid}`), pendingCleanup),
  刪除歷程附件工作階段: (db, uid) => deleteDoc(doc(db, `journeyEventAttachmentUploadSessions/journey-update-${uid}`)),
  更新歷程附件清理佇列: (db, uid) => updateDoc(doc(db, `journeyEventAttachmentCleanupQueue/journey-queued-${uid}-file`), failure),
  刪除歷程附件清理佇列: (db, uid) => deleteDoc(doc(db, `journeyEventAttachmentCleanupQueue/journey-queued-${uid}-file`)),
  提交考核: submitEvaluation,
  編輯考核表單: (db, uid) => updateDoc(doc(db, `evaluationForms/${uid}_cycle_done`), { overallComment: '改'.repeat(20) }),
  審核出勤: (db, uid) => updateDoc(doc(db, `attendanceLogs/log-${uid}`), { status: 'approved' }),
};

const adminWrites = {
  其他同仁資料: (db) => updateDoc(doc(db, 'users/target'), { jobTitle: 'x' }),
  特休異動: (db, uid) => setDoc(doc(db, `users/target/leaveTransactionHistory/${uid}`), { hours: 8, actionBy: uid }),
  系統設定: (db) => updateDoc(doc(db, 'systemConfig/license'), { maxUsers: 20 }),
  出勤統計: (db) => setDoc(doc(db, 'attendanceStats/2026-11'), { stats: [] }),
  刪除出勤: (db, uid) => deleteDoc(doc(db, `attendanceLogs/log-${uid}`)),
  補助狀態: (db, uid) => updateDoc(doc(db, `subsidyApplications/subsidy-${uid}`), { status: 'approved' }),
  補助分期: (db, uid) => setDoc(doc(db, `subsidyApplications/subsidy-${uid}/installments/new`), { installmentNumber: 2 }),
  刪除補助: (db, uid) => deleteDoc(doc(db, `subsidyApplications/subsidy-${uid}`)),
  補助統計: (db) => setDoc(doc(db, 'subsidyStats/2025'), {}),
  餐費: (db) => setDoc(doc(db, 'mealSubsidies/2026-12-12'), { meals: [] }),
  餐費統計: (db) => setDoc(doc(db, 'userMealStats/target_2026-11'), {}),
  歷程稽核讀取: (db) => getDocs(collection(db, 'userJourneyEventAudits')),
  刪除歷程: (db, uid) => deleteDoc(doc(db, `userJourneyEvents/event-${uid}`)),
  附件工作階段清單: (db) => getDocs(collection(db, 'requestAttachmentUploadSessions')),
  附件清理清單: (db) => getDocs(collection(db, 'requestAttachmentCleanupQueue')),
  歷程附件工作階段清單: (db) => getDocs(collection(db, 'journeyEventAttachmentUploadSessions')),
  歷程附件清理清單: (db) => getDocs(collection(db, 'journeyEventAttachmentCleanupQueue')),
  考核週期: (db) => updateDoc(doc(db, 'evaluationCycles/cycle'), { name: 'x' }),
  考核指派: (db, uid) => setDoc(doc(db, `evaluationAssignments/new-${uid}`), { evaluatorUid: 'target' }),
  全部表單: (db) => getDocs(collection(db, 'evaluationForms')),
  全部快照: (db) => getDocs(collection(db, 'userAttributeSnapshots')),
  快照: (db, uid) => setDoc(doc(db, `userAttributeSnapshots/new-${uid}`), { userId: 'target' }),
};

async function check(assertion, operations, uid) {
  const db = uid ? env.authenticatedContext(uid).firestore() : env.unauthenticatedContext().firestore();
  for (const [name, operation] of Object.entries(operations)) {
    await assertion(operation(db, uid ?? 'member-missing')).catch((error) => {
      throw new Error(`${uid ?? '未登入'}／${name}：${error.message}`, { cause: error });
    });
  }
}

test('在職同仁可讀寫自己權限內的所有集合，管理功能仍只有管理員可用', async () => {
  await Promise.all(activeUids.map(async (uid) => {
    await check(assertSucceeds, reads, uid);
    await check(assertSucceeds, memberWrites, uid);
  }));
  await Promise.all(Object.keys(activeMembers).map((uid) => check(assertFails, adminWrites, uid)));
  await seed();
  for (const uid of Object.keys(activeAdmins)) await check(assertSucceeds, adminWrites, uid);
});

test('未登入、沒有同仁資料或已離職者，不可讀寫任何集合', async () => {
  await Promise.all([undefined, ...deniedUids].map(async (uid) => {
    await check(assertFails, reads, uid);
    await check(assertFails, memberWrites, uid);
    await check(assertFails, adminWrites, uid);
  }));
});

test('任何已登入帳號只可單筆讀取自己的同仁文件，用來判斷狀態', async () => {
  for (const uid of deniedUids) {
    await assertSucceeds(getDoc(doc(env.authenticatedContext(uid).firestore(), 'users', uid)));
  }
  await assertFails(getDoc(doc(env.unauthenticatedContext().firestore(), 'users/member-missing')));
});

test('離職日是存取邊界：本人不可自行變更，離職管理員不可復職自己或他人', async () => {
  const update = (uid, target, data) => updateDoc(doc(env.authenticatedContext(uid).firestore(), 'users', target), data);
  for (const uid of ['member-missing', 'member-future', 'left-member']) {
    for (const exitDate of [deleteField(), null, '', PAST, Timestamp.fromMillis(Date.now() + 172_800_000)]) {
      if (uid === 'member-missing' && exitDate?.isEqual?.(deleteField())) continue;
      await assertFails(update(uid, uid, { exitDate }));
    }
  }
  await assertFails(update('left-admin', 'left-admin', { exitDate: null }));
  await assertFails(update('left-admin', 'left-member', { exitDate: null }));
  await assertSucceeds(update('admin', 'left-admin', { exitDate: null }));
  await assertSucceeds(update('left-admin', 'left-member', { exitDate: null }));
});

const avatar = (context, uid) => ref(context.storage(), `avatars/${uid}/avatar.webp`);
const uploadAvatar = (context, uid) => uploadBytes(avatar(context, uid), new Blob(['x'], { type: 'image/webp' }), { contentType: 'image/webp' });

test('Storage：在職同仁可存取頭像與附件', async () => {
  await Promise.all(activeUids.map(async (uid) => {
    const context = env.authenticatedContext(uid);
    const file = (path) => ref(context.storage(), path);
    await assertSucceeds(getBytes(avatar(context, uid)));
    await assertSucceeds(uploadAvatar(context, uid));
    await assertSucceeds(deleteObject(avatar(context, uid)));
    await assertSucceeds(getBytes(file(requestPath('left-member', 'queued'))));
    await assertSucceeds(getBytes(file(journeyPath('left-member', 'journey-queued'))));
    await assertSucceeds(uploadBytes(file(requestPath(uid, 'upload')), pdf(), requestMetadata(uid, 'upload')));
    await assertSucceeds(uploadBytes(file(journeyPath(uid, 'journey-upload')), pdf(), journeyMetadata(uid, 'journey-upload')));
    for (const name of ['residual', 'queued']) await assertSucceeds(deleteObject(file(requestPath(uid, name))));
    for (const name of ['journey-residual', 'journey-queued']) await assertSucceeds(deleteObject(file(journeyPath(uid, name))));
  }));
  const admin = env.authenticatedContext('admin');
  await assertSucceeds(uploadAvatar(admin, 'left-member'));
  await assertSucceeds(deleteObject(avatar(admin, 'left-member')));
  await assertSucceeds(deleteObject(ref(admin.storage(), requestPath('left-member', 'residual'))));
  await assertFails(uploadAvatar(env.authenticatedContext('member-missing'), 'left-member'));
});

test('Storage：無效帳號不可下載、上傳或使用離職後殘留的工作階段', async () => {
  await Promise.all([undefined, ...deniedUids].map(async (uid) => {
    const context = uid ? env.authenticatedContext(uid) : env.unauthenticatedContext();
    const owner = uid ?? 'member-missing';
    const file = (path) => ref(context.storage(), path);
    await assertFails(getBytes(avatar(context, owner)));
    await assertFails(uploadAvatar(context, owner));
    await assertFails(deleteObject(avatar(context, owner)));
    await assertFails(getBytes(file(requestPath(owner, 'queued'))));
    await assertFails(getBytes(file(journeyPath(owner, 'journey-queued'))));
    await assertFails(uploadBytes(file(requestPath(owner, 'upload')), pdf(), requestMetadata(owner, 'upload')));
    await assertFails(uploadBytes(file(journeyPath(owner, 'journey-upload')), pdf(), journeyMetadata(owner, 'journey-upload')));
    await assertFails(deleteObject(file(requestPath(owner, 'residual'))));
    await assertFails(deleteObject(file(journeyPath(owner, 'journey-residual'))));
  }));
  const leftAdmin = env.authenticatedContext('left-admin');
  await assertFails(deleteObject(ref(leftAdmin.storage(), requestPath('member-missing', 'residual'))));
});

test('批次流程在文件讀取上限內：特休審核、五個附件的更新與歷程刪除', async () => {
  const uid = 'member-future';
  const db = env.authenticatedContext(uid).firestore();
  const items = (name, path) => Array.from({ length: 5 }, (_, index) => attachment(`${name}-${index}`, path(`${name}-${index}`), uid));
  const oldFiles = items('old', (id) => `request-attachments/attendance/log-${uid}/old/${id}`);
  const newFiles = items('new', (id) => `request-attachments/attendance/log-${uid}/upload-${uid}/${id}`);
  const journeyFiles = items('journey', (id) => `journey-event-attachments/target/event-admin/old/${id}`);
  await env.withSecurityRulesDisabled(async (context) => {
    await updateDoc(doc(context.firestore(), `attendanceLogs/log-${uid}`), { attachments: oldFiles });
    await updateDoc(doc(context.firestore(), 'userJourneyEvents/event-admin'), { attachments: journeyFiles });
    await setDoc(doc(context.firestore(), 'attendanceLogs/annual'), { userId: 'target', status: 'pending', type: 4, hours: 8, attachments: [] });
  });

  const approval = writeBatch(db);
  approval.update(doc(db, 'users/target'), {
    remainingLeaveHours: 8, lastAttendanceLeaveAdjustmentId: 'annual', lastAttendanceLeaveAdjustmentBy: uid,
  });
  approval.set(doc(db, 'users/target/leaveTransactionHistory/annual'), { actionBy: uid, attendanceId: 'annual', hours: -8, date: serverTimestamp() });
  approval.update(doc(db, 'attendanceLogs/annual'), { status: 'approved' });
  approval.set(doc(db, 'attendanceLogs/annual/auditTrail/approve'), { action: '更新', actionBy: uid });
  await assertSucceeds(approval.commit());

  const replace = writeBatch(db);
  const logRef = doc(db, `attendanceLogs/log-${uid}`);
  replace.update(logRef, { reason: 'x', attachments: newFiles, updatedAt: serverTimestamp() });
  for (const action of ['更新', '新增附件', '刪除附件']) {
    replace.set(doc(logRef, 'auditTrail', action), { action, actionBy: uid });
  }
  replace.delete(doc(db, `requestAttachmentUploadSessions/upload-${uid}`));
  for (const item of oldFiles) {
    replace.set(doc(db, 'requestAttachmentCleanupQueue', item.id), {
      requestKind: 'attendance', requestId: `log-${uid}`, ownerUid: uid, actorUid: uid, attachment: item, attemptCount: 0,
    });
  }
  await assertSucceeds(replace.commit());

  const adminDb = env.authenticatedContext('admin').firestore();
  const removal = writeBatch(adminDb);
  removal.set(doc(adminDb, 'userJourneyEventAudits/delete-admin'), journeyAudit('admin', 'delete'));
  for (const item of journeyFiles) {
    removal.set(doc(adminDb, 'journeyEventAttachmentCleanupQueue', item.id), {
      eventId: 'event-admin', targetUserId: 'target', actorUid: 'admin', attachment: item, attemptCount: 0,
    });
  }
  removal.delete(doc(adminDb, 'userJourneyEvents/event-admin'));
  await assertSucceeds(removal.commit());
});

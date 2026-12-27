import { evaluationIntegrationEnabled } from './emulator-setup';
/**
 * Firebase Emulator 整合測試契約。
 * 執行 npm run test:evaluation-integration；一般單元測試會略過。
 */

import {
  RulesTestEnvironment,
  assertFails,
  assertSucceeds,
} from '@firebase/rules-unit-testing';
import { arrayUnion, doc, getDoc, increment, serverTimestamp, setDoc, updateDoc, writeBatch } from 'firebase/firestore';
import {
  initTestEnv,
  teardownTestEnv,
  createAdminContext,
  createEvaluatorContext,
  createEvaluateeContext,
  createUnauthenticatedContext,
  seedAdminUser,
  clearFirestoreData,
  seedMembers,
} from './emulator-setup';

// =====================
// テスト用資料 Fixtures
// =====================

const CYCLE_ID = 'cycle-2026-h1';
const EVALUATOR_UID = 'evaluator-001';
const EVALUATEE_UID = 'evaluatee-001';
const ADMIN_UID = 'test-admin-uid';
const FORM_ID = 'form-001';
const SNAPSHOT_ID = `${CYCLE_ID}_${EVALUATEE_UID}`;
const ASSIGNMENT_ID = `${EVALUATOR_UID}_${CYCLE_ID}_${EVALUATEE_UID}`;

const VALID_SCORES = {
  q1: 7, q2: 8, q3: 6, q4: 7, q5: 8,
  q6: 7, q7: 6, q8: 8, q9: 7, q10: 9,
};

const VALID_FEEDBACKS = {};

const VALID_OVERALL_COMMENT = '這位同事在專案合作中展現出優秀的溝通能力和執行力，建議繼續保持這份積極的態度。'; // > 20 chars

const VALID_FORM_DATA = {
  assignmentId: ASSIGNMENT_ID,
  cycleId: CYCLE_ID,
  evaluatorUid: EVALUATOR_UID,
  evaluateeUid: EVALUATEE_UID,
  submittedAt: new Date(),
  scores: VALID_SCORES,
  feedbacks: VALID_FEEDBACKS,
  overallComment: VALID_OVERALL_COMMENT,
  anomalyFlags: { reciprocalHighScore: false, outlierEvaluator: false },
};

const VALID_SNAPSHOT_DATA = {
  cycleId: CYCLE_ID,
  userId: EVALUATEE_UID,
  jobRank: 'J',
  status: 'preview' as const,
  computedAt: new Date(),
  validEvaluatorCount: 1,
  attributes: { EXE: 7, INS: 7, ADP: 6.5, COL: 7, STB: 7, INN: 7 },
  totalScore: 41.5,
  careerArchetypes: [],
  overallComments: [VALID_OVERALL_COMMENT],
};

// =====================
// 測試套件（使用 xdescribe 在 Karma 環境中略過，需 Firebase Emulator）
// =====================

(evaluationIntegrationEnabled() ? describe : xdescribe)('Security Rules 整合測試 - 評量考核系統', () => {
  let testEnv: RulesTestEnvironment;

  afterEach(async () => {
    await teardownTestEnv();
  });

  beforeEach(async () => {
    testEnv = await initTestEnv();
    await clearFirestoreData();
    // 種入管理者帳號（讓 isAdmin() rule 可正確判斷）
    await seedAdminUser(ADMIN_UID);
    await seedMembers(EVALUATOR_UID, EVALUATEE_UID, 'other-evaluator-999', 'unassigned-evaluator');
    // 預先建立必要的基礎資料（使用管理者權限繞過 rules）
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      // 建立週期
      await db.doc(`evaluationCycles/${CYCLE_ID}`).set({
        id: CYCLE_ID, name: '2026 上半年考核', type: 'H1', year: 2026,
        status: 'active', totalAssignments: 1, completedAssignments: 0,
        createdBy: ADMIN_UID, createdAt: new Date(),
        deadline: new Date('2099-12-31'),
      });
      // 建立指派
      await db.doc(`evaluationAssignments/${ASSIGNMENT_ID}`).set({
        id: ASSIGNMENT_ID, cycleId: CYCLE_ID,
        evaluatorUid: EVALUATOR_UID, evaluateeUid: EVALUATEE_UID,
        status: 'pending', createdAt: new Date(),
      });
      // 建立一份已提交表單
      await db.doc(`evaluationForms/${FORM_ID}`).set(VALID_FORM_DATA);
      // 建立 preview 快照
      await db.doc(`userAttributeSnapshots/${SNAPSHOT_ID}`).set(VALID_SNAPSHOT_DATA);
    });
  });

  describe('表單必須對應既有指派', () => {
    // formId 須等於該案例表單的 assignmentId（#42），否則會先因 ID 不符被拒，遮掉要測的欄位
    const invalidForms: { label: string; formId: string; changes: Record<string, unknown> }[] = [
      { label: '不存在的指派', formId: 'missing-assignment', changes: { assignmentId: 'missing-assignment' } },
      { label: '空的指派 ID', formId: ASSIGNMENT_ID, changes: { assignmentId: '' } },
      { label: '非字串指派 ID', formId: ASSIGNMENT_ID, changes: { assignmentId: 123 } },
      { label: '偽造評核者', formId: ASSIGNMENT_ID, changes: { evaluatorUid: 'another-evaluator' } },
      { label: '不同受評者', formId: ASSIGNMENT_ID, changes: { evaluateeUid: 'another-evaluatee' } },
      { label: '不同週期', formId: ASSIGNMENT_ID, changes: { cycleId: 'another-cycle' } },
      { label: '自我評核', formId: ASSIGNMENT_ID, changes: { evaluateeUid: EVALUATOR_UID } },
    ];
    for (const { label, formId, changes } of invalidForms) {
      it(`拒絕${label}，且不建立表單`, async () => {
        const db = createEvaluatorContext(EVALUATOR_UID).firestore();
        const reference = doc(db, `evaluationForms/${formId}`);
        await assertFails(setDoc(reference, { ...VALID_FORM_DATA, ...changes }));
        await testEnv.withSecurityRulesDisabled(async (ctx) => {
          expect((await getDoc(doc(ctx.firestore(), reference.path))).exists()).toBeFalse();
        });
      });
    }

    it('缺少 assignmentId 時拒絕建立表單', async () => {
      const { assignmentId, ...form } = VALID_FORM_DATA;
      const db = createEvaluatorContext(EVALUATOR_UID).firestore();
      await assertFails(setDoc(doc(db, `evaluationForms/${ASSIGNMENT_ID}`), form));
    });

    it('不可借用別人的指派，即使表單 evaluatorUid 填自己的 UID', async () => {
      const db = createEvaluatorContext('unassigned-evaluator').firestore();
      await assertFails(setDoc(doc(db, `evaluationForms/${ASSIGNMENT_ID}`), {
        ...VALID_FORM_DATA, evaluatorUid: 'unassigned-evaluator',
      }));
    });

    it('即使錯誤指派允許自評，仍不可建立自評表單', async () => {
      await testEnv.withSecurityRulesDisabled(async (ctx) => {
        await ctx.firestore().doc(`evaluationAssignments/${ASSIGNMENT_ID}`).update({ evaluateeUid: EVALUATOR_UID });
      });
      const db = createEvaluatorContext(EVALUATOR_UID).firestore();
      await assertFails(setDoc(doc(db, `evaluationForms/${ASSIGNMENT_ID}`), {
        ...VALID_FORM_DATA, evaluateeUid: EVALUATOR_UID,
      }));
    });

    it('指派刪除後，一般評核者不可修改舊表單；管理者仍可維護', async () => {
      await testEnv.withSecurityRulesDisabled(async (ctx) => {
        await ctx.firestore().doc(`evaluationAssignments/${ASSIGNMENT_ID}`).delete();
      });
      const edit = { overallComment: VALID_OVERALL_COMMENT + '持續保持。' };
      await assertFails(updateDoc(doc(createEvaluatorContext(EVALUATOR_UID).firestore(), `evaluationForms/${FORM_ID}`), edit));
      await assertSucceeds(updateDoc(doc(createAdminContext(ADMIN_UID).firestore(), `evaluationForms/${FORM_ID}`), edit));
    });

    it('不能修改關聯到其他受評者指派的歷史表單', async () => {
      await testEnv.withSecurityRulesDisabled(async (ctx) => {
        await ctx.firestore().doc(`evaluationForms/${FORM_ID}`).update({ evaluateeUid: 'another-evaluatee' });
      });
      await assertFails(updateDoc(doc(createEvaluatorContext(EVALUATOR_UID).firestore(), `evaluationForms/${FORM_ID}`), {
        overallComment: VALID_OVERALL_COMMENT + '持續保持。',
      }));
    });

    it('即使另一筆指派的評核者、受評者與週期都相符，仍不可把表單改掛到該指派', async () => {
      const otherAssignmentId = `${ASSIGNMENT_ID}_other`;
      await testEnv.withSecurityRulesDisabled(async (ctx) => {
        await ctx.firestore().doc(`evaluationAssignments/${otherAssignmentId}`).set({
          id: otherAssignmentId, cycleId: CYCLE_ID,
          evaluatorUid: EVALUATOR_UID, evaluateeUid: EVALUATEE_UID,
          status: 'pending', createdAt: new Date(),
        });
      });
      const formRef = doc(createEvaluatorContext(EVALUATOR_UID).firestore(), `evaluationForms/${FORM_ID}`);
      const edit = { overallComment: VALID_OVERALL_COMMENT + '持續保持。' };

      // 對照組：不改 assignmentId 的同一筆修改可成功，確認拒絕原因只來自 assignmentId 不可變
      await assertSucceeds(updateDoc(formRef, edit));
      await assertFails(updateDoc(formRef, { ...edit, assignmentId: otherAssignmentId }));
      await testEnv.withSecurityRulesDisabled(async (ctx) => {
        const stored = await getDoc(doc(ctx.firestore(), `evaluationForms/${FORM_ID}`));
        expect(stored.data()?.['assignmentId']).toBe(ASSIGNMENT_ID);
      });
    });
  });

  // =====================
  // 測試案例 1：受評者讀 evaluationForms → DENIED（匿名性核心）
  // =====================
  it('案例 1：受評者讀取 evaluationForms → DENIED（匿名性關鍵）', async () => {
    const evaluateeCtx = createEvaluateeContext(EVALUATEE_UID);
    const db = evaluateeCtx.firestore();
    await assertFails(getDoc(doc(db, `evaluationForms/${FORM_ID}`)));
  });

  // =====================
  // 測試案例 2：評核者讀取他人的 evaluationForm → DENIED
  // =====================
  it('案例 2：評核者讀取他人提交的 evaluationForms → DENIED', async () => {
    const otherEvaluator = createEvaluatorContext('other-evaluator-999');
    const db = otherEvaluator.firestore();
    await assertFails(getDoc(doc(db, `evaluationForms/${FORM_ID}`)));
  });

  // =====================
  // 測試案例 3：Admin 讀取任何集合 → ALLOWED
  // =====================
  it('案例 3：Admin 讀取 evaluationForms → ALLOWED', async () => {
    const adminCtx = createAdminContext(ADMIN_UID);
    const db = adminCtx.firestore();
    await assertSucceeds(getDoc(doc(db, `evaluationForms/${FORM_ID}`)));
  });

  it('案例 3b：Admin 讀取 evaluationCycles → ALLOWED', async () => {
    const adminCtx = createAdminContext(ADMIN_UID);
    const db = adminCtx.firestore();
    await assertSucceeds(getDoc(doc(db, `evaluationCycles/${CYCLE_ID}`)));
  });

  // =====================
  // 測試案例 4：受評者讀取自己的 userAttributeSnapshot → ALLOWED
  // =====================
  it('案例 4：受評者讀取自己的 userAttributeSnapshot → ALLOWED', async () => {
    const evaluateeCtx = createEvaluateeContext(EVALUATEE_UID);
    const db = evaluateeCtx.firestore();
    await assertSucceeds(getDoc(doc(db, `userAttributeSnapshots/${SNAPSHOT_ID}`)));
  });

  // =====================
  // 測試案例 5：評核者試圖寫入 final 狀態的 snapshot → DENIED
  // =====================
  it('案例 5：評核者試圖將 snapshot 升格為 final → DENIED', async () => {
    const evaluatorCtx = createEvaluatorContext(EVALUATOR_UID);
    const db = evaluatorCtx.firestore();
    await assertFails(
      updateDoc(doc(db, `userAttributeSnapshots/${SNAPSHOT_ID}`), {
        status: 'final',
      })
    );
  });

  // =====================
  // 測試案例 6：評核者更新自己的 snapshot → DENIED（不能更新自己的快照）
  // =====================
  it('案例 6：評核者更新自己的 userAttributeSnapshot → DENIED', async () => {
    // 先建立以評核者為受評者的快照
    const selfSnapshotId = `${CYCLE_ID}_${EVALUATOR_UID}`;
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await ctx.firestore().doc(`userAttributeSnapshots/${selfSnapshotId}`).set({
        ...VALID_SNAPSHOT_DATA,
        userId: EVALUATOR_UID,
        id: selfSnapshotId,
      });
    });

    const evaluatorCtx = createEvaluatorContext(EVALUATOR_UID);
    const db = evaluatorCtx.firestore();
    // 評核者不能更新自己的快照（即使是 preview → preview）
    await assertFails(
      updateDoc(doc(db, `userAttributeSnapshots/${selfSnapshotId}`), {
        overallComments: ['某評語'],
      })
    );
  });

  // =====================
  // 測試案例 7：Admin 建立 evaluationCycle → ALLOWED
  // =====================
  it('案例 7：Admin 建立 evaluationCycle → ALLOWED', async () => {
    const adminCtx = createAdminContext(ADMIN_UID);
    const db = adminCtx.firestore();
    await assertSucceeds(
      setDoc(doc(db, 'evaluationCycles/new-cycle-test'), {
        id: 'new-cycle-test',
        name: '2026 下半年考核',
        type: 'H2',
        year: 2026,
        status: 'active',
        totalAssignments: 0,
        completedAssignments: 0,
        createdBy: ADMIN_UID,
        createdAt: new Date(),
      })
    );
  });

  it('案例 7b：Admin 更新 evaluationCycle.totalAssignments → ALLOWED', async () => {
    const adminCtx = createAdminContext(ADMIN_UID);
    const db = adminCtx.firestore();
    await assertSucceeds(
      updateDoc(doc(db, `evaluationCycles/${CYCLE_ID}`), {
        totalAssignments: 2,
      })
    );
  });

  it('案例 7c：Admin 建立 evaluationAssignment → ALLOWED', async () => {
    const adminCtx = createAdminContext(ADMIN_UID);
    const db = adminCtx.firestore();
    await assertSucceeds(
      setDoc(doc(db, 'evaluationAssignments/admin-created-assignment'), {
        id: 'admin-created-assignment',
        cycleId: CYCLE_ID,
        evaluatorUid: 'new-evaluator-001',
        evaluateeUid: EVALUATEE_UID,
        status: 'pending',
        createdAt: new Date(),
      })
    );
  });

  // =====================
  // 測試案例 8：非 Admin 建立 evaluationCycle → DENIED
  // =====================
  it('案例 8：非管理者建立 evaluationCycle → DENIED', async () => {
    const evaluatorCtx = createEvaluatorContext(EVALUATOR_UID);
    const db = evaluatorCtx.firestore();
    await assertFails(
      setDoc(doc(db, 'evaluationCycles/unauthorized-cycle'), {
        id: 'unauthorized-cycle',
        name: '未授權週期',
        type: 'H1',
        year: 2026,
        status: 'active',
        totalAssignments: 0,
        completedAssignments: 0,
        createdBy: EVALUATOR_UID,
        createdAt: new Date(),
      })
    );
  });

  it('案例 8b：非管理者更新 evaluationCycle.totalAssignments → DENIED', async () => {
    const evaluatorCtx = createEvaluatorContext(EVALUATOR_UID);
    const db = evaluatorCtx.firestore();
    await assertFails(
      updateDoc(doc(db, `evaluationCycles/${CYCLE_ID}`), {
        totalAssignments: 2,
      })
    );
  });

  it('案例 8c：非管理者建立 evaluationAssignment → DENIED', async () => {
    const evaluatorCtx = createEvaluatorContext(EVALUATOR_UID);
    const db = evaluatorCtx.firestore();
    await assertFails(
      setDoc(doc(db, 'evaluationAssignments/user-created-assignment'), {
        id: 'user-created-assignment',
        cycleId: CYCLE_ID,
        evaluatorUid: EVALUATOR_UID,
        evaluateeUid: 'other-evaluatee-001',
        status: 'pending',
        createdAt: new Date(),
      })
    );
  });

  // =====================
  // 測試案例 9：有效表單提交（分數 1-10、overallComment 20-500 字）→ ALLOWED
  // =====================
  it('案例 9：有效表單提交（batch：表單 ID＝assignmentId＋指派轉 completed）→ ALLOWED', async () => {
    const evaluatorCtx = createEvaluatorContext(EVALUATOR_UID);
    const db = evaluatorCtx.firestore();
    const batch = writeBatch(db);
    batch.set(doc(db, `evaluationForms/${ASSIGNMENT_ID}`), {
      ...VALID_FORM_DATA,
      evaluatorUid: EVALUATOR_UID,
    });
    batch.update(doc(db, `evaluationAssignments/${ASSIGNMENT_ID}`), {
      status: 'completed',
      completedAt: serverTimestamp(),
    });
    await assertSucceeds(batch.commit());
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const rdb = ctx.firestore();
      expect((await getDoc(doc(rdb, `evaluationForms/${ASSIGNMENT_ID}`))).exists()).toBeTrue();
      expect((await getDoc(doc(rdb, `evaluationAssignments/${ASSIGNMENT_ID}`))).data()?.['status']).toBe('completed');
    });
  });

  it('案例 9d：以不同文件 ID 為同一指派建立第二份表單 → DENIED（#42）', async () => {
    const db = createEvaluatorContext(EVALUATOR_UID).firestore();
    await assertFails(
      setDoc(doc(db, `evaluationForms/${ASSIGNMENT_ID}-copy`), { ...VALID_FORM_DATA }),
    );
  });

  it('案例 9e：重複提交同一 batch（指派已 completed）→ DENIED，且表單內容不變（#42）', async () => {
    const db = createEvaluatorContext(EVALUATOR_UID).firestore();
    const submit = (overallComment: string) => {
      const batch = writeBatch(db);
      batch.set(doc(db, `evaluationForms/${ASSIGNMENT_ID}`), { ...VALID_FORM_DATA, overallComment });
      batch.update(doc(db, `evaluationAssignments/${ASSIGNMENT_ID}`), {
        status: 'completed',
        completedAt: serverTimestamp(),
      });
      return batch.commit();
    };
    await assertSucceeds(submit(VALID_OVERALL_COMMENT));
    await assertFails(submit(VALID_OVERALL_COMMENT + '重複提交竄改。'));
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const stored = await getDoc(doc(ctx.firestore(), `evaluationForms/${ASSIGNMENT_ID}`));
      expect(stored.data()?.['overallComment']).toBe(VALID_OVERALL_COMMENT);
    });
  });

  it('案例 9g：只建立表單、未在同 batch 將指派轉為 completed → DENIED（#42 反向綁定）', async () => {
    const db = createEvaluatorContext(EVALUATOR_UID).firestore();
    await assertFails(
      setDoc(doc(db, `evaluationForms/${ASSIGNMENT_ID}`), { ...VALID_FORM_DATA }),
    );
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const rdb = ctx.firestore();
      expect((await getDoc(doc(rdb, `evaluationForms/${ASSIGNMENT_ID}`))).exists()).toBeFalse();
      expect((await getDoc(doc(rdb, `evaluationAssignments/${ASSIGNMENT_ID}`))).data()?.['status']).toBe('pending');
    });
  });

  it('案例 9f：週期截止後建立表單 → DENIED（#42）', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await ctx.firestore().doc(`evaluationCycles/${CYCLE_ID}`).update({
        deadline: new Date('2000-01-01'),
      });
    });
    const db = createEvaluatorContext(EVALUATOR_UID).firestore();
    const batch = writeBatch(db);
    batch.set(doc(db, `evaluationForms/${ASSIGNMENT_ID}`), { ...VALID_FORM_DATA });
    batch.update(doc(db, `evaluationAssignments/${ASSIGNMENT_ID}`), {
      status: 'completed',
      completedAt: serverTimestamp(),
    });
    await assertFails(batch.commit());
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      expect((await getDoc(doc(ctx.firestore(), `evaluationForms/${ASSIGNMENT_ID}`))).exists()).toBeFalse();
    });
  });

  it('案例 9b：評核者在截止日前可更新自己提交的 evaluationForm → ALLOWED', async () => {
    const evaluatorCtx = createEvaluatorContext(EVALUATOR_UID);
    const db = evaluatorCtx.firestore();

    await assertSucceeds(
      updateDoc(doc(db, `evaluationForms/${FORM_ID}`), {
        scores: { ...VALID_SCORES, q1: 8 },
        feedbacks: VALID_FEEDBACKS,
        overallComment: '此同事在近期跨部門協作中主動承擔溝通橋樑角色，整體執行品質明顯提升，值得持續肯定。',
        submittedAt: new Date(),
      }),
    );
  });

  it('案例 9c：評核者在截止日後不可更新自己提交的 evaluationForm → DENIED', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await ctx.firestore().doc(`evaluationCycles/${CYCLE_ID}`).update({
        deadline: new Date('2000-01-01'),
      });
    });

    const evaluatorCtx = createEvaluatorContext(EVALUATOR_UID);
    const db = evaluatorCtx.firestore();

    await assertFails(
      updateDoc(doc(db, `evaluationForms/${FORM_ID}`), {
        scores: { ...VALID_SCORES, q1: 8 },
        feedbacks: VALID_FEEDBACKS,
        overallComment: '此同事在近期跨部門協作中主動承擔溝通橋樑角色，整體執行品質明顯提升，值得持續肯定。',
        submittedAt: new Date(),
      }),
    );
  });

  // =====================
  // 測試案例 10：無效表單（分數=0 或 overallComment 太短）→ DENIED
  // =====================
  it('案例 10a：無效表單（分數 = 0）→ DENIED', async () => {
    const evaluatorCtx = createEvaluatorContext(EVALUATOR_UID);
    const db = evaluatorCtx.firestore();
    await assertFails(
      setDoc(doc(db, `evaluationForms/${ASSIGNMENT_ID}`), {
        ...VALID_FORM_DATA,
        evaluatorUid: EVALUATOR_UID,
        scores: { ...VALID_SCORES, q1: 0 }, // q1 = 0，超出合法範圍
      })
    );
  });

  it('案例 10b：無效表單（overallComment 太短，< 20 字）→ DENIED', async () => {
    const evaluatorCtx = createEvaluatorContext(EVALUATOR_UID);
    const db = evaluatorCtx.firestore();
    await assertFails(
      setDoc(doc(db, `evaluationForms/${ASSIGNMENT_ID}`), {
        ...VALID_FORM_DATA,
        evaluatorUid: EVALUATOR_UID,
        overallComment: '太短了', // < 20 字
      })
    );
  });

  // =====================
  // 案例 11：指派更新收斂（#42）——評核者只能透過正常提交流程轉換狀態
  // 種子資料含一份歷史表單 form-001（ID ≠ assignmentId），不得作為完成依據。
  // =====================
  it('案例 11a：沒有對應表單時，評核者不可單獨把自己的指派標記 completed → DENIED', async () => {
    const db = createEvaluatorContext(EVALUATOR_UID).firestore();
    await assertFails(
      updateDoc(doc(db, `evaluationAssignments/${ASSIGNMENT_ID}`), {
        status: 'completed',
        completedAt: serverTimestamp(),
      }),
    );
  });

  it('案例 11e：completedAt 使用客戶端時間（非 serverTimestamp）→ 整批 DENIED（#42）', async () => {
    const db = createEvaluatorContext(EVALUATOR_UID).firestore();
    const batch = writeBatch(db);
    batch.set(doc(db, `evaluationForms/${ASSIGNMENT_ID}`), { ...VALID_FORM_DATA });
    batch.update(doc(db, `evaluationAssignments/${ASSIGNMENT_ID}`), {
      status: 'completed',
      completedAt: new Date(), // 客戶端時間 ≠ request.time，應被拒
    });
    await assertFails(batch.commit());
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      expect((await getDoc(doc(ctx.firestore(), `evaluationForms/${ASSIGNMENT_ID}`))).exists()).toBeFalse();
    });
  });

  it('案例 11b：評核者不可把已 completed 的指派改回 pending → DENIED', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await ctx.firestore().doc(`evaluationAssignments/${ASSIGNMENT_ID}`).update({ status: 'completed' });
    });
    const db = createEvaluatorContext(EVALUATOR_UID).firestore();
    await assertFails(
      updateDoc(doc(db, `evaluationAssignments/${ASSIGNMENT_ID}`), { status: 'pending' }),
    );
  });

  it('案例 11c：評核者不可把自己的指派標記 overdue → DENIED', async () => {
    const db = createEvaluatorContext(EVALUATOR_UID).firestore();
    await assertFails(
      updateDoc(doc(db, `evaluationAssignments/${ASSIGNMENT_ID}`), { status: 'overdue' }),
    );
  });

  it('案例 11d：評核者不可異動指派的 status／completedAt 以外欄位 → DENIED', async () => {
    const db = createEvaluatorContext(EVALUATOR_UID).firestore();
    await assertFails(
      updateDoc(doc(db, `evaluationAssignments/${ASSIGNMENT_ID}`), { createdAt: new Date() }),
    );
  });

  // =====================
  // #50：計數與快照綁定
  // =====================

  it('案例 12a：一般使用者不可再單獨遞增週期 completedAssignments → DENIED（#50）', async () => {
    const db = createEvaluatorContext(EVALUATOR_UID).firestore();
    await assertFails(
      updateDoc(doc(db, `evaluationCycles/${CYCLE_ID}`), { completedAssignments: increment(1) }),
    );
  });

  it('案例 12b：評核者在無表單下單獨竄改他人快照（計數／評語）→ DENIED（#50）', async () => {
    const db = createEvaluatorContext(EVALUATOR_UID).firestore();
    await assertFails(
      updateDoc(doc(db, `userAttributeSnapshots/${SNAPSHOT_ID}`), {
        validEvaluatorCount: 99,
        overallComments: ['灌入的假評語灌入的假評語灌入的假評語'],
      }),
    );
  });

  it('案例 12c：評核者在無表單下單獨建立他人快照 → DENIED（#50）', async () => {
    const otherSnapshotId = `${CYCLE_ID}_evaluatee-999`;
    const db = createEvaluatorContext(EVALUATOR_UID).firestore();
    await assertFails(
      setDoc(doc(db, `userAttributeSnapshots/${otherSnapshotId}`), {
        cycleId: CYCLE_ID,
        userId: 'evaluatee-999',
        status: 'preview',
        computedAt: serverTimestamp(),
        validEvaluatorCount: 1,
        overallComments: ['假評語'],
      }),
    );
  });

  it('案例 12d：首次提交 batch 含快照建立（計數恰為 1）→ ALLOWED，快照計數為 1（#50）', async () => {
    // 先移除種子快照，模擬受評者尚無快照的首次提交
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await ctx.firestore().doc(`userAttributeSnapshots/${SNAPSHOT_ID}`).delete();
    });
    const db = createEvaluatorContext(EVALUATOR_UID).firestore();
    const batch = writeBatch(db);
    batch.set(doc(db, `evaluationForms/${ASSIGNMENT_ID}`), { ...VALID_FORM_DATA, submittedAt: serverTimestamp() });
    batch.set(doc(db, `userAttributeSnapshots/${SNAPSHOT_ID}`), {
      cycleId: CYCLE_ID,
      userId: EVALUATEE_UID,
      status: 'preview',
      computedAt: serverTimestamp(),
      attributes: { EXE: 7, INS: 7, ADP: 6.5, COL: 7, STB: 7, INN: 7 },
      totalScore: 41.5,
      rawAttributes: { EXE: 7, INS: 7, ADP: 6.5, COL: 7, STB: 7, INN: 7 },
      rawTotalScore: 41.5,
      careerArchetypes: [],
      validEvaluatorCount: increment(1),
      overallComments: arrayUnion(VALID_OVERALL_COMMENT),
    });
    batch.update(doc(db, `evaluationAssignments/${ASSIGNMENT_ID}`), {
      status: 'completed',
      completedAt: serverTimestamp(),
    });
    await assertSucceeds(batch.commit());
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const snap = await getDoc(doc(ctx.firestore(), `userAttributeSnapshots/${SNAPSHOT_ID}`));
      expect(snap.get('validEvaluatorCount')).toBe(1);
    });
  });

  it('案例 12e：首次提交 batch 的快照計數灌水為 5 → 整批 DENIED（#50）', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await ctx.firestore().doc(`userAttributeSnapshots/${SNAPSHOT_ID}`).delete();
    });
    const db = createEvaluatorContext(EVALUATOR_UID).firestore();
    const batch = writeBatch(db);
    batch.set(doc(db, `evaluationForms/${ASSIGNMENT_ID}`), { ...VALID_FORM_DATA, submittedAt: serverTimestamp() });
    batch.set(doc(db, `userAttributeSnapshots/${SNAPSHOT_ID}`), {
      cycleId: CYCLE_ID,
      userId: EVALUATEE_UID,
      status: 'preview',
      computedAt: serverTimestamp(),
      validEvaluatorCount: 5,
      overallComments: arrayUnion(VALID_OVERALL_COMMENT),
    });
    batch.update(doc(db, `evaluationAssignments/${ASSIGNMENT_ID}`), {
      status: 'completed',
      completedAt: serverTimestamp(),
    });
    await assertFails(batch.commit());
  });

  it('案例 12f：已有 completed 表單時，評核者更新快照但異動計數 → DENIED（#50）', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db0 = ctx.firestore();
      await db0.doc(`evaluationForms/${ASSIGNMENT_ID}`).set(VALID_FORM_DATA);
      await db0.doc(`evaluationAssignments/${ASSIGNMENT_ID}`).update({ status: 'completed' });
    });
    const db = createEvaluatorContext(EVALUATOR_UID).firestore();
    await assertFails(
      updateDoc(doc(db, `userAttributeSnapshots/${SNAPSHOT_ID}`), {
        validEvaluatorCount: increment(1),
      }),
    );
  });

  it('案例 12g：已有 completed 表單時，評核者以白名單外欄位（rankingScore）更新快照 → DENIED（#50）', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db0 = ctx.firestore();
      await db0.doc(`evaluationForms/${ASSIGNMENT_ID}`).set(VALID_FORM_DATA);
      await db0.doc(`evaluationAssignments/${ASSIGNMENT_ID}`).update({ status: 'completed' });
    });
    const db = createEvaluatorContext(EVALUATOR_UID).firestore();
    await assertFails(
      updateDoc(doc(db, `userAttributeSnapshots/${SNAPSHOT_ID}`), { rankingScore: 100 }),
    );
  });

  it('案例 12i：已完成提交者再單獨送快照計數 +1 → DENIED（#50 複審指摘）', async () => {
    // 表單與指派皆已 completed（getAfter 恆為真），但表單提交前已存在，
    // 故不符首次提交形狀 (a)；計數異動亦不符編輯形狀 (b)。
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db0 = ctx.firestore();
      await db0.doc(`evaluationForms/${ASSIGNMENT_ID}`).set(VALID_FORM_DATA);
      await db0.doc(`evaluationAssignments/${ASSIGNMENT_ID}`).update({ status: 'completed' });
    });
    const db = createEvaluatorContext(EVALUATOR_UID).firestore();
    await assertFails(
      updateDoc(doc(db, `userAttributeSnapshots/${SNAPSHOT_ID}`), {
        validEvaluatorCount: increment(1),
        computedAt: serverTimestamp(),
      }),
    );
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const snap = await getDoc(doc(ctx.firestore(), `userAttributeSnapshots/${SNAPSHOT_ID}`));
      expect(snap.get('validEvaluatorCount')).toBe(1);
    });
  });

  it('案例 12j：僅有 completed 指派（無複合鍵表單，#42 前歷史表單）時，評核者編輯型快照更新 → ALLOWED（#50）', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await ctx.firestore().doc(`evaluationAssignments/${ASSIGNMENT_ID}`).update({ status: 'completed' });
    });
    const db = createEvaluatorContext(EVALUATOR_UID).firestore();
    await assertSucceeds(
      updateDoc(doc(db, `userAttributeSnapshots/${SNAPSHOT_ID}`), {
        computedAt: serverTimestamp(),
        overallComments: arrayUnion('歷史表單編輯的評語歷史表單編輯的評語'),
      }),
    );
  });

  it('案例 12l：週期已過截止日，評核者編輯型快照更新 → DENIED（#50）', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db0 = ctx.firestore();
      await db0.doc(`evaluationAssignments/${ASSIGNMENT_ID}`).update({ status: 'completed' });
      await db0.doc(`evaluationCycles/${CYCLE_ID}`).update({ deadline: new Date('2026-01-01') });
    });
    const db = createEvaluatorContext(EVALUATOR_UID).firestore();
    await assertFails(
      updateDoc(doc(db, `userAttributeSnapshots/${SNAPSHOT_ID}`), {
        computedAt: serverTimestamp(),
        overallComments: arrayUnion('過期後才想改的評語過期後才想改的評語'),
      }),
    );
  });

  it('案例 12m：快照缺失且已有 completed 指派時，評核者不帶計數補建快照 → ALLOWED（#50）', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db0 = ctx.firestore();
      await db0.doc(`userAttributeSnapshots/${SNAPSHOT_ID}`).delete();
      await db0.doc(`evaluationAssignments/${ASSIGNMENT_ID}`).update({ status: 'completed' });
    });
    const db = createEvaluatorContext(EVALUATOR_UID).firestore();
    await assertSucceeds(
      setDoc(doc(db, `userAttributeSnapshots/${SNAPSHOT_ID}`), {
        cycleId: CYCLE_ID,
        userId: EVALUATEE_UID,
        status: 'preview',
        computedAt: serverTimestamp(),
        overallComments: arrayUnion(VALID_OVERALL_COMMENT),
      }),
    );
  });

  it('案例 12n：已有 completed 表單時，評核者更新快照計數一次 +2 → DENIED（#50）', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db0 = ctx.firestore();
      await db0.doc(`evaluationForms/${ASSIGNMENT_ID}`).set(VALID_FORM_DATA);
      await db0.doc(`evaluationAssignments/${ASSIGNMENT_ID}`).update({ status: 'completed' });
    });
    const db = createEvaluatorContext(EVALUATOR_UID).firestore();
    await assertFails(
      updateDoc(doc(db, `userAttributeSnapshots/${SNAPSHOT_ID}`), {
        validEvaluatorCount: 3, // 原值 1，一次 +2 應被拒
      }),
    );
  });

  it('案例 12k：舊快照缺 validEvaluatorCount 欄位時，首次提交同 batch 遞增仍應 ALLOWED 並補為 1（#50）', async () => {
    // 種子快照移除 validEvaluatorCount，模擬舊資料缺欄位
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const { validEvaluatorCount: _omit, ...withoutCount } = VALID_SNAPSHOT_DATA;
      await ctx.firestore().doc(`userAttributeSnapshots/${SNAPSHOT_ID}`).set(withoutCount);
    });
    const db = createEvaluatorContext(EVALUATOR_UID).firestore();
    const batch = writeBatch(db);
    batch.set(doc(db, `evaluationForms/${ASSIGNMENT_ID}`), { ...VALID_FORM_DATA, submittedAt: serverTimestamp() });
    batch.update(doc(db, `userAttributeSnapshots/${SNAPSHOT_ID}`), {
      computedAt: serverTimestamp(),
      validEvaluatorCount: increment(1),
      overallComments: arrayUnion(VALID_OVERALL_COMMENT),
    });
    batch.update(doc(db, `evaluationAssignments/${ASSIGNMENT_ID}`), {
      status: 'completed',
      completedAt: serverTimestamp(),
    });
    await assertSucceeds(batch.commit());
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const snap = await getDoc(doc(ctx.firestore(), `userAttributeSnapshots/${SNAPSHOT_ID}`));
      expect(snap.get('validEvaluatorCount')).toBe(1);
    });
  });

  it('案例 12h：已有 completed 表單時，評核者編輯型快照更新（不動計數）→ ALLOWED（#50）', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db0 = ctx.firestore();
      await db0.doc(`evaluationForms/${ASSIGNMENT_ID}`).set(VALID_FORM_DATA);
      await db0.doc(`evaluationAssignments/${ASSIGNMENT_ID}`).update({ status: 'completed' });
    });
    const db = createEvaluatorContext(EVALUATOR_UID).firestore();
    await assertSucceeds(
      updateDoc(doc(db, `userAttributeSnapshots/${SNAPSHOT_ID}`), {
        computedAt: serverTimestamp(),
        overallComments: arrayUnion('編輯後的新評語編輯後的新評語編輯後的新評語'),
        attributes: { EXE: 8, INS: 7, ADP: 6.5, COL: 7, STB: 7, INN: 7 },
      }),
    );
  });
});

import { Injector } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Auth } from '@angular/fire/auth';
import { Firestore } from '@angular/fire/firestore';

import { EvaluationFormScores } from '../models/evaluation.models';
import { EvaluationCycleService } from '../services/evaluation-cycle.service';
import { EvaluationFormService } from '../services/evaluation-form.service';
import {
  clearFirestoreData,
  createAdminContext,
  createEvaluatorContext,
  evaluationIntegrationEnabled,
  getTestEnv,
  initTestEnv,
  seedAdminUser,
  teardownTestEnv,
} from './emulator-setup';

const ADMIN_UID = 'test-admin-uid';
const PEOPLE = 495;
const PENDING = 5;
const OUTLIER = 5;
const SEED_CHUNK = 400;
const BATCH_LIMIT = 490;

type Doc = Record<string, unknown>;

const NO_ANOMALY = { reciprocalHighScore: false, outlierEvaluator: false };

const uid = (index: number) => `person-${String((index + PEOPLE) % PEOPLE).padStart(3, '0')}`;

const scoresFrom = (scoreOf: (question: number) => number) =>
  Object.fromEntries(
    Array.from({ length: 10 }, (_, question) => [`q${question + 1}`, scoreOf(question)]),
  ) as unknown as EvaluationFormScores;

function scoresOf(evaluator: number, evaluatee: number): EvaluationFormScores {
  const isReciprocalPair = Math.floor(evaluator / 2) === Math.floor(evaluatee / 2) && evaluator % 20 < 2;
  const scoreOf = (question: number) => {
    if (evaluator === OUTLIER) return question % 2 ? 1 : 10;
    return (isReciprocalPair ? 8 : 5) + ((evaluator + evaluatee * 2 + question) % 3);
  };
  return scoresFrom(scoreOf);
}

function cycleDocs(cycleId: string): [string, Doc][] {
  const docs: [string, Doc][] = [
    [`evaluationCycles/${cycleId}`, { status: 'active', deadline: new Date(Date.now() - 1000) }],
  ];
  for (let evaluatee = 0; evaluatee < PEOPLE; evaluatee++) {
    const userId = uid(evaluatee);
    docs.push([`userAttributeSnapshots/${cycleId}_${userId}`, {
      cycleId, userId, status: 'preview', validEvaluatorCount: 2, attributes: { EXE: 1 }, rawTotalScore: 1,
    }]);
    for (const evaluator of [evaluatee - 1, evaluatee + 1]) {
      const evaluatorIndex = (evaluator + PEOPLE) % PEOPLE;
      docs.push([`evaluationForms/${uid(evaluator)}_${cycleId}_${userId}`, {
        cycleId, evaluatorUid: uid(evaluator), evaluateeUid: userId,
        scores: scoresOf(evaluatorIndex, evaluatee), feedbacks: {}, overallComment: `${evaluatorIndex} 評 ${evaluatee}`,
        anomalyFlags: NO_ANOMALY,
      }]);
    }
  }
  for (let index = 0; index < PENDING; index++) {
    docs.push([`evaluationAssignments/${uid(index)}_${cycleId}_${uid(index + 9)}`, {
      cycleId, evaluatorUid: uid(index), evaluateeUid: uid(index + 9), status: 'pending',
    }]);
  }
  return docs;
}

(evaluationIntegrationEnabled() ? describe : xdescribe)('結束並發布中途失敗後重試', () => {
  let service: EvaluationCycleService;

  beforeEach(async () => {
    await initTestEnv();
    await clearFirestoreData();
    await seedAdminUser(ADMIN_UID);
    TestBed.configureTestingModule({
      providers: [
        { provide: Firestore, useValue: createAdminContext(ADMIN_UID).firestore() },
        { provide: Auth, useValue: {} },
      ],
    });
    service = TestBed.inject(EvaluationCycleService);
  });

  afterEach(() => teardownTestEnv());

  async function seed(docs: [string, Doc][]): Promise<void> {
    await getTestEnv().withSecurityRulesDisabled(async (context) => {
      const db = context.firestore();
      for (let start = 0; start < docs.length; start += SEED_CHUNK) {
        const batch = db.batch();
        docs.slice(start, start + SEED_CHUNK).forEach(([path, data]) => batch.set(db.doc(path), data));
        await batch.commit();
      }
    });
  }

  function formServiceOf(evaluatorUid: string): EvaluationFormService {
    return Injector.create({
      providers: [
        { provide: EvaluationFormService },
        { provide: Firestore, useValue: createEvaluatorContext(evaluatorUid).firestore() },
        { provide: Auth, useValue: { currentUser: { uid: evaluatorUid } } },
      ],
    }).get(EvaluationFormService);
  }

  const setAdminRole = (role: string) => seed([[`users/${ADMIN_UID}`, { role }]]);

  function rejectBatchesFromSecondByRules(): () => Promise<void> {
    const original = service._fn.writeBatch;
    let created = 0;
    service._fn.writeBatch = () => {
      const batch = original(TestBed.inject(Firestore));
      const commit = batch.commit.bind(batch);
      if (++created === 2) {
        batch.commit = async () => {
          await setAdminRole('user');
          return commit();
        };
      }
      return batch;
    };
    return async () => {
      service._fn.writeBatch = original;
      await setAdminRole('admin');
    };
  }

  async function readCycle(cycleId: string) {
    let result!: { cycle: Doc; snapshots: Doc[]; forms: Doc[]; assignments: Doc[] };
    await getTestEnv().withSecurityRulesDisabled(async (context) => {
      const db = context.firestore();
      const list = async (name: string) =>
        (await db.collection(name).where('cycleId', '==', cycleId).get()).docs.map((doc) => {
          const { cycleId: _, computedAt, ...rest } = doc.data();
          return { ...rest, id: doc.id.replace(cycleId, ''), hasComputedAt: !!computedAt };
        });
      result = {
        cycle: (await db.doc(`evaluationCycles/${cycleId}`).get()).data()!,
        snapshots: await list('userAttributeSnapshots'),
        forms: await list('evaluationForms'),
        assignments: await list('evaluationAssignments'),
      };
    });
    return result;
  }

  const countByStatus = (docs: Doc[], status: string) => docs.filter((doc) => doc['status'] === status).length;

  it('第二批被拒時週期不關閉，重跑結果與一次成功完全相同', async () => {
    await seed([...cycleDocs('control'), ...cycleDocs('retried')]);
    await service.closeAndPublish('control');
    const control = await readCycle('control');

    const restore = rejectBatchesFromSecondByRules();
    await expectAsync(service.closeAndPublish('retried')).toBeRejectedWith(
      jasmine.objectContaining({ code: 'permission-denied' }));
    await restore();

    const partial = await readCycle('retried');
    expect(partial.cycle['status']).toBe('active');
    expect(countByStatus(partial.snapshots, 'final')).toBeGreaterThan(0);
    expect(countByStatus(partial.snapshots, 'preview')).toBeGreaterThan(0);

    await service.closeAndPublish('retried');
    const retried = await readCycle('retried');

    expect(retried.cycle['status']).toBe('closed');
    expect(retried.cycle['closedAt']).toBeTruthy();
    expect(countByStatus(retried.snapshots, 'final')).toBe(PEOPLE);
    expect(countByStatus(retried.assignments, 'overdue')).toBe(PENDING);
    for (const flag of ['reciprocalHighScore', 'outlierEvaluator']) {
      expect(control.forms.some((form) => (form['anomalyFlags'] as Doc)[flag])).toBeTrue();
    }
    expect(retried.snapshots).toEqual(control.snapshots);
    expect(retried.forms).toEqual(control.forms);
    expect(retried.assignments).toEqual(control.assignments);
  });
  it('失敗後新提交的考評改變離群判定時，重跑會清除已不成立的異常標記', async () => {
    const cycleId = 'late-submission';
    const steady = scoresFrom((question) => 6 + (question % 2));
    const extreme = scoresFrom((question) => (question % 2 ? 1 : 10));
    const form = (evaluatorUid: string, scores: EvaluationFormScores): [string, Doc] => [
      `evaluationForms/${evaluatorUid}_${cycleId}_member-0`,
      {
        cycleId, evaluatorUid, evaluateeUid: 'member-0', scores, feedbacks: {},
        overallComment: evaluatorUid, anomalyFlags: NO_ANOMALY,
      },
    ];
    const assignmentId = `late_${cycleId}_newcomer`;
    await seed([
      [`evaluationCycles/${cycleId}`, { status: 'active', deadline: new Date(Date.now() + 3_600_000) }],
      ...Array.from({ length: BATCH_LIMIT - 1 }, (_, index): [string, Doc] => [
        `userAttributeSnapshots/${cycleId}_member-${index}`,
        { cycleId, userId: `member-${index}`, status: 'preview' },
      ]),
      ['users/late', { role: 'user' }],
      ...['a', 'b', 'c', 'd'].map((evaluatorUid) => form(evaluatorUid, steady)),
      form('outlier', extreme),
      [`evaluationAssignments/${assignmentId}`, {
        cycleId, evaluatorUid: 'late', evaluateeUid: 'newcomer', status: 'pending',
      }],
    ]);
    const outlierFlags = async () =>
      (await readCycle(cycleId)).forms.find((doc) => doc['evaluatorUid'] === 'outlier')!['anomalyFlags'];

    const restore = rejectBatchesFromSecondByRules();
    await expectAsync(service.closeAndPublish(cycleId)).toBeRejected();
    await restore();
    expect(await outlierFlags()).toEqual({ reciprocalHighScore: false, outlierEvaluator: true });

    const feedbacks = Object.fromEntries(Object.keys(extreme).map((question) => [question, '說明']));
    await formServiceOf('late').submitForm(cycleId, assignmentId, 'newcomer', {
      scores: extreme, feedbacks, overallComment: '失敗到重跑之間才送出的整體評語，長度符合規則要求。',
    });
    await service.closeAndPublish(cycleId);

    expect(await outlierFlags()).toEqual(NO_ANOMALY);
    expect(countByStatus((await readCycle(cycleId)).snapshots, 'final')).toBe(BATCH_LIMIT);
  });
});

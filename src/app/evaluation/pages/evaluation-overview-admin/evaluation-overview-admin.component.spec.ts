import { TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { BehaviorSubject, Subject, of, throwError } from 'rxjs';

import { UserService } from '../../../services/user.service';
import { EvaluationCycle, EvaluationForm, UserAttributeSnapshot } from '../../models/evaluation.models';
import { EvaluationCycleService } from '../../services/evaluation-cycle.service';
import { EvaluationFormService } from '../../services/evaluation-form.service';
import { UserAttributeSnapshotService } from '../../services/user-attribute-snapshot.service';
import { EvaluationOverviewAdminComponent } from './evaluation-overview-admin.component';

const cycle = (id: string, name = id): EvaluationCycle =>
  ({ id, name, status: 'active', completedAssignments: 1, totalAssignments: 4 }) as EvaluationCycle;
const snapshot = (userId: string, totalScore = 40): UserAttributeSnapshot =>
  ({ id: userId, userId, totalScore, validEvaluatorCount: 5, attributes: {} }) as UserAttributeSnapshot;

describe('EvaluationOverviewAdminComponent', () => {
  let cycles$: BehaviorSubject<EvaluationCycle[]>;
  let snapshotsFor: jasmine.Spy;
  let formsFor: jasmine.Spy;
  let dialogOpen: jasmine.Spy;
  let afterClosed$: Subject<unknown>;

  function create(): EvaluationOverviewAdminComponent {
    cycles$ = new BehaviorSubject<EvaluationCycle[]>([]);
    snapshotsFor = jasmine.createSpy('getAllSnapshotsByCycle').and.returnValue(of([]));
    formsFor = jasmine.createSpy('getFormsByEvaluatee').and.returnValue(of([]));
    afterClosed$ = new Subject();
    dialogOpen = jasmine.createSpy('open').and.returnValue({ afterClosed: () => afterClosed$ });
    TestBed.configureTestingModule({
      providers: [
        {
          provide: EvaluationCycleService,
          useValue: {
            getCycles: () => cycles$,
            getCompletedAssignmentCount: () => Promise.resolve(1),
            recalculateRawScores: jasmine.createSpy().and.resolveTo(),
          },
        },
        { provide: UserAttributeSnapshotService, useValue: { getAllSnapshotsByCycle: snapshotsFor } },
        { provide: EvaluationFormService, useValue: { getFormsByEvaluatee: formsFor } },
        { provide: MatDialog, useValue: { open: dialogOpen } },
        { provide: MatSnackBar, useValue: { open: jasmine.createSpy() } },
        {
          provide: UserService,
          useValue: { list$: of([{ uid: 'a', name: '林子安' }, { uid: 'b', name: '王柏宇' }]) },
        },
      ],
    });
    return TestBed.runInInjectionContext(() => new EvaluationOverviewAdminComponent());
  }

  const flush = () => new Promise((resolve) => setTimeout(resolve));

  it('週期載入後自動選擇第一個週期，且只讀取一次快照', async () => {
    const component = create();
    snapshotsFor.and.returnValue(of([snapshot('a')]));
    cycles$.next([cycle('c1'), cycle('c2')]);
    TestBed.tick();
    await flush();
    expect(component.selectedCycleId()).toBe('c1');
    expect(snapshotsFor).toHaveBeenCalledTimes(1);
    expect(component.loadState()).toBe('ready');
    expect(component.rows()[0].name).toBe('林子安');
    cycles$.next([cycle('c1'), cycle('c2'), cycle('c3')]);
    TestBed.tick();
    expect(snapshotsFor).toHaveBeenCalledTimes(1);
  });

  it('快速切換週期時，較舊的回應不會覆蓋目前週期', async () => {
    const component = create();
    const slow = new Subject<UserAttributeSnapshot[]>();
    snapshotsFor.and.callFake((id: string) => (id === 'c1' ? slow : of([snapshot('b')])));
    component.selectCycle('c1');
    component.selectCycle('c2');
    await flush();
    slow.next([snapshot('a')]);
    slow.complete();
    await flush();
    expect(component.selectedCycleId()).toBe('c2');
    expect(component.snapshots().map((s) => s.userId)).toEqual(['b']);
  });

  it('載入失敗顯示錯誤，重新載入可恢復', async () => {
    const component = create();
    snapshotsFor.and.returnValue(throwError(() => new Error('offline')));
    component.selectCycle('c1');
    await flush();
    expect(component.loadState()).toBe('error');
    snapshotsFor.and.returnValue(of([snapshot('a')]));
    await component.loadSnapshots();
    expect(component.loadState()).toBe('ready');
  });

  it('展開時才讀取考評表並快取；失敗可重試；評核者顯示姓名', async () => {
    const component = create();
    snapshotsFor.and.returnValue(of([snapshot('a')]));
    component.selectCycle('c1');
    await flush();
    formsFor.and.returnValue(throwError(() => new Error('x')));
    component.toggleRow('a');
    await flush();
    expect(component.formsOf('a')?.status).toBe('error');

    const form = {
      id: 'f', evaluatorUid: 'b',
      anomalyFlags: { reciprocalHighScore: true, outlierEvaluator: false },
    } as EvaluationForm;
    formsFor.and.returnValue(of([form]));
    await component.loadForms('a');
    expect(component.formsOf('a')?.status).toBe('ready');
    expect(component.rowHasAnomaly('a')).toBeTrue();
    expect(component.nameOf(form.evaluatorUid)).toBe('王柏宇');

    component.toggleRow('a'); // 收合
    component.toggleRow('a'); // 再展開不重讀
    expect(formsFor).toHaveBeenCalledTimes(2);
  });

  it('重算成功後只重載快照，保留已展開列與考評表', async () => {
    const component = create();
    cycles$.next([cycle('c1', '2026 下半年度')]);
    TestBed.tick();
    snapshotsFor.and.returnValue(of([snapshot('a')]));
    await component.loadSnapshots();
    component.toggleRow('a');
    await flush();
    component.recalculateRawScores();
    const data = dialogOpen.calls.mostRecent().args[1].data;
    expect(data.scope).toBe('2026 下半年度');
    afterClosed$.next({ result: undefined });
    await flush();
    expect(component.isExpanded('a')).toBeTrue();
    expect(component.formsOf('a')?.status).toBe('ready');
  });

  it('取消確認時不重載', async () => {
    const component = create();
    cycles$.next([cycle('c1')]);
    TestBed.tick();
    await flush();
    const calls = snapshotsFor.calls.count();
    component.recalculateRawScores();
    afterClosed$.next(undefined);
    await flush();
    expect(snapshotsFor.calls.count()).toBe(calls);
  });

  it('已關閉的週期不開發布確認', () => {
    const component = create();
    cycles$.next([{ ...cycle('c1'), status: 'closed' } as EvaluationCycle]);
    TestBed.tick();
    component.closeAndPublish();
    expect(dialogOpen).not.toHaveBeenCalled();
  });
});

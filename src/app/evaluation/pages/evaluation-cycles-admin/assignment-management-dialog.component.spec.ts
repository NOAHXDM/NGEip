import { NgZone, provideZoneChangeDetection, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { deleteApp, FirebaseApp, initializeApp } from '@angular/fire/app';
import { Firestore, getFirestore, terminate, Timestamp } from '@angular/fire/firestore';
import { MATERIAL_ANIMATIONS } from '@angular/material/core';
import { MatDialog } from '@angular/material/dialog';
import { NEVER } from 'rxjs';

import { User } from '../../../services/user.service';
import { RandomAssignmentPreviewRow } from '../../models/evaluation.models';
import { EvaluationAssignmentService } from '../../services/evaluation-assignment.service';
import { AssignmentManagementDialogComponent } from './assignment-management-dialog.component';

const CANDIDATE_COUNT = 20;

function makeUsers(): User[] {
  return Array.from({ length: CANDIDATE_COUNT }, (_, index) => ({
    uid: `u${index}`,
    email: `u${index}@test.com`,
    name: `同仁${index}`,
    jobTitle: '工程師',
    remainingLeaveHours: 0,
    remoteWorkEligibility: 'N/A',
    remoteWorkRecommender: [],
    role: 'user',
  }));
}

function makeRow(
  evaluateeUid: string,
  evaluatorUids: string[],
  lockedEvaluatorUids: string[] = [],
): RandomAssignmentPreviewRow {
  return {
    evaluateeUid,
    evaluatorUids,
    lockedEvaluatorUids,
    targetEvaluatorCount: 3,
    sameJobTitleMax: 3,
    warnings: [],
  };
}

describe('AssignmentManagementDialogComponent 隨機快選預覽', () => {
  let app: FirebaseApp;
  let component: AssignmentManagementDialogComponent;

  beforeEach(async () => {
    app = initializeApp({ projectId: 'demo-assignment-dialog' }, 'assignment-dialog-spec');
    const terminatedFirestore = getFirestore(app);
    await terminate(terminatedFirestore);
    TestBed.configureTestingModule({
      providers: [
        provideZoneChangeDetection({ eventCoalescing: true }),
        { provide: MATERIAL_ANIMATIONS, useValue: { animationsDisabled: true } },
        { provide: Firestore, useValue: terminatedFirestore },
        { provide: EvaluationAssignmentService, useValue: { getAssignmentsByCycle: () => NEVER } },
      ],
    });
  });

  afterEach(async () => {
    TestBed.inject(MatDialog).closeAll();
    await settle();
    await deleteApp(app);
  });

  async function settle(): Promise<void> {
    await new Promise((resolve) => setTimeout(resolve, 30));
    TestBed.tick();
    await new Promise((resolve) => setTimeout(resolve, 30));
  }

  async function openPreview(rows: RandomAssignmentPreviewRow[]): Promise<void> {
    const dialog = TestBed.inject(MatDialog).open(AssignmentManagementDialogComponent, {
      data: {
        cycleId: 'c1',
        cycleName: '測試週期',
        deadline: Timestamp.fromMillis(Date.now() + 86_400_000),
      },
    });
    component = dialog.componentInstance;
    Object.assign(component, { users: signal(makeUsers()) });
    await settle();
    TestBed.inject(NgZone).run(() =>
      component.randomPreview.set({
        cycleId: 'c1',
        rows,
        evaluatorLoads: {},
        generatedAt: new Date(),
      }),
    );
    await settle();
  }

  function selects(): HTMLElement[] {
    return Array.from(document.querySelectorAll<HTMLElement>('.preview-row mat-select'));
  }

  function optionElements(): HTMLElement[] {
    return Array.from(document.querySelectorAll<HTMLElement>('.mat-mdc-select-panel mat-option'));
  }

  function highlightedOptionTexts(): string[] {
    return optionElements()
      .filter((option) => option.classList.contains('mat-mdc-option-active'))
      .map((option) => option.textContent!.trim());
  }

  function triggerText(select: HTMLElement): string {
    return select.querySelector('.mat-mdc-select-value')!.textContent!.trim();
  }

  async function clickTrigger(select: HTMLElement): Promise<void> {
    select.focus();
    select.querySelector<HTMLElement>('.mat-mdc-select-trigger')!.click();
    await settle();
  }

  async function closePanel(select: HTMLElement): Promise<void> {
    select.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', keyCode: 27, bubbles: true }));
    await settle();
  }

  function countCreatedOptions(spy: jasmine.Spy): number {
    return spy.calls.allArgs().filter(([tagName]) => tagName === 'mat-option').length;
  }

  it('產生預覽時只為已選評核者建立選項，且觸發文字完整', async () => {
    const createElement = spyOn(document, 'createElement').and.callThrough();
    await openPreview([]);
    createElement.calls.reset();

    TestBed.inject(NgZone).run(() =>
      component.randomPreview.update((preview) => ({
        ...preview!,
        rows: [makeRow('u0', ['u5', 'u2']), makeRow('u1', ['u3'])],
      })),
    );
    await settle();

    expect(countCreatedOptions(createElement)).toBe(3);
    expect(selects().map(triggerText)).toEqual(['同仁2 / 工程師, 同仁5 / 工程師', '同仁3 / 工程師']);
  });

  it('第一次點擊就打開全部候選人，已選與停用狀態正確', async () => {
    await openPreview([makeRow('u0', ['u1', 'u5', 'u2'], ['u1'])]);

    await clickTrigger(selects()[0]);

    const options = optionElements();
    const indexesWith = (attribute: string) =>
      options.flatMap((option, index) => (option.getAttribute(attribute) === 'true' ? [index] : []));
    expect(options.length).toBe(CANDIDATE_COUNT);
    expect(indexesWith('aria-selected')).toEqual([2, 5]);
    expect(indexesWith('aria-disabled')).toEqual([0, 1]);
  });

  it('取得焦點後在同一個 frame 內點擊，作用中選項仍有醒目樣式', async () => {
    await openPreview([makeRow('u0', ['u5'])]);
    const [select] = selects();

    TestBed.inject(NgZone).run(() => select.focus());
    await Promise.resolve();
    TestBed.inject(NgZone).run(() =>
      select.querySelector<HTMLElement>('.mat-mdc-select-trigger')!.click(),
    );
    await settle();

    expect(highlightedOptionTexts()).toEqual(['同仁5 / 工程師']);
  });

  it('沒有取得焦點就被直接點擊時，仍打開全部候選人', async () => {
    await openPreview([makeRow('u0', ['u5']), makeRow('u1', [])]);

    for (const select of selects()) {
      (document.activeElement as HTMLElement).blur();
      select.click();
      await settle();

      expect(optionElements().length).toBe(CANDIDATE_COUNT);
      expect(highlightedOptionTexts()).toEqual([select === selects()[0] ? '同仁5 / 工程師' : '同仁0 / 工程師']);
      await closePanel(select);
    }
  });

  it('改操作另一列後，前一列加選的評核者與觸發文字保留', async () => {
    await openPreview([makeRow('u0', ['u5'], []), makeRow('u1', ['u3'])]);
    const [first, second] = selects();

    await clickTrigger(first);
    optionElements()[7].click();
    await settle();
    await closePanel(first);
    await clickTrigger(second);

    expect(component.randomPreview()!.rows[0].evaluatorUids).toEqual(['u5', 'u7']);
    expect(triggerText(first)).toBe('同仁5 / 工程師, 同仁7 / 工程師');
    expect(optionElements().length).toBe(CANDIDATE_COUNT);
  });

  it('評核者全部取消後改操作另一列，再點擊仍可打開選單', async () => {
    await openPreview([makeRow('u0', ['u5']), makeRow('u1', ['u3'])]);
    const [first, second] = selects();

    await clickTrigger(first);
    optionElements()[5].click();
    await settle();
    await closePanel(first);
    second.focus();
    await settle();
    await clickTrigger(first);

    expect(triggerText(first)).toBe('');
    expect(optionElements().length).toBe(CANDIDATE_COUNT);
  });

  it('變更偵測次數不隨預覽列數增加', async () => {
    await openPreview([]);
    let changeDetections = 0;
    const subscription = TestBed.inject(NgZone).onMicrotaskEmpty.subscribe(() => {
      changeDetections += 1;
    });

    TestBed.inject(NgZone).run(() =>
      component.randomPreview.update((preview) => ({
        ...preview!,
        rows: makeUsers().map((user) => makeRow(user.uid!, user.uid === 'u1' ? ['u2'] : ['u1'])),
      })),
    );
    await settle();
    subscription.unsubscribe();

    expect(selects().length).toBe(CANDIDATE_COUNT);
    expect(changeDetections).toBeLessThan(CANDIDATE_COUNT / 2);
  });

  it('移除受評者只影響該列', async () => {
    await openPreview([makeRow('u0', ['u5']), makeRow('u1', ['u3'])]);

    component.removePreviewEvaluatee(component.randomPreview()!.rows[0]);
    await settle();

    expect(component.randomPreview()!.rows.map((row) => row.evaluateeUid)).toEqual(['u1']);
    expect(selects().map(triggerText)).toEqual(['同仁3 / 工程師']);
  });
});

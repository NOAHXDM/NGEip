import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router } from '@angular/router';
import { Firestore } from '@angular/fire/firestore';
import { MatSnackBar } from '@angular/material/snack-bar';
import { EMPTY, Observable, of } from 'rxjs';

import { EvaluationFormComponent } from './evaluation-form.component';
import { EvaluationAssignment, EvaluationCycle } from '../../models/evaluation.models';
import { EvaluationFormService } from '../../services/evaluation-form.service';
import { EvaluationCycleService } from '../../services/evaluation-cycle.service';
import {
  DEADLINE_PASSED_SUBMIT_MESSAGE,
  DISMISS_ACTION_LABEL,
  PERMISSION_DENIED_SUBMIT_DURATION_MS,
  PERMISSION_DENIED_SUBMIT_MESSAGE,
  RELOAD_ACTION_LABEL,
} from '../../utils/submit-error.util';

/**
 * 元件層測試（issue #51／#54）：
 * 只驗證 submit() 的 catch 有正確套用 submit-error.util 的呈現設定
 * （訊息映射，以及 permission-denied 的「重新整理」action 接線），
 * 不渲染模板（不呼叫 detectChanges，避免觸發 ngOnInit 的資料載入）。
 */
describe('EvaluationFormComponent.submit（#51／#54）', () => {
  let snackBarOpen: jasmine.Spy;
  let submitForm: jasmine.Spy;
  /** snackBar action 被點擊時要發出的事件來源；預設不發出（不觸發 reload） */
  let actionSource: Observable<void> = EMPTY;
  /** 元件呼叫 snackBarRef.onAction() 的次數（驗證回傳值有被使用、且只訂閱一次） */
  let onActionCallCount = 0;

  function createComponent(): EvaluationFormComponent {
    actionSource = EMPTY;
    onActionCallCount = 0;
    snackBarOpen = jasmine.createSpy('open').and.returnValue({
      onAction: () => {
        onActionCallCount++;
        return actionSource;
      },
    });
    submitForm = jasmine.createSpy('submitForm');

    TestBed.configureTestingModule({
      imports: [EvaluationFormComponent],
      providers: [
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { params: { assignmentId: 'assignment-1' } } },
        },
        { provide: Router, useValue: { navigate: jasmine.createSpy('navigate') } },
        { provide: Firestore, useValue: {} },
        { provide: EvaluationFormService, useValue: { submitForm } },
        { provide: EvaluationCycleService, useValue: {} },
        { provide: MatSnackBar, useValue: { open: snackBarOpen } },
      ],
    });

    const fixture = TestBed.createComponent(EvaluationFormComponent);
    const component = fixture.componentInstance;
    // 只需 submit() 用到的欄位，其餘（createdAt 等）以 Partial 省略
    component.assignment.set({
      id: 'assignment-1',
      cycleId: 'cycle-1',
      evaluatorUid: 'evaluator-1',
      evaluateeUid: 'evaluatee-1',
      status: 'pending',
    } as Partial<EvaluationAssignment> as EvaluationAssignment);
    // 評語滿 20 字、分數預設全 5 分（無極端值）→ 表單合法可提交
    component.overallComment.set('整體表現穩定可靠，溝通清楚且能按時交付成果。');
    return component;
  }

  /** 攔截 protected reloadPage（元件刻意留的測試 seam），避免測試真的重整頁面；強轉集中於此一處 */
  function spyOnReloadPage(component: EvaluationFormComponent): jasmine.Spy {
    return spyOn(component as unknown as { reloadPage: () => void }, 'reloadPage');
  }

  /** 模擬 FirestoreError：Error 子類，帶 code 屬性 */
  function firestoreError(code: string, message: string): Error & { code: string } {
    const err = new Error(message) as Error & { code: string };
    err.name = 'FirebaseError';
    err.code = code;
    return err;
  }

  it('submitForm 遭 permission-denied 拒絕 → snackBar 顯示重新整理提示與「重新整理」action（加長顯示），而非 SDK 原文', async () => {
    const component = createComponent();
    submitForm.and.rejectWith(
      firestoreError('permission-denied', 'Missing or insufficient permissions.'),
    );

    await component.submit();

    expect(snackBarOpen).toHaveBeenCalledWith(
      PERMISSION_DENIED_SUBMIT_MESSAGE,
      RELOAD_ACTION_LABEL,
      {
        duration: PERMISSION_DENIED_SUBMIT_DURATION_MS,
        panelClass: ['snack-error'],
      },
    );
    // snackBar.open 的回傳值有被使用，且 onAction 只訂閱一次
    expect(onActionCallCount).toBe(1);
  });

  it('permission-denied 的 snackBar action 被點擊 → 重新整理頁面', async () => {
    const component = createComponent();
    actionSource = of(undefined);
    const reloadSpy = spyOnReloadPage(component);
    submitForm.and.rejectWith(
      firestoreError('permission-denied', 'Missing or insufficient permissions.'),
    );

    await component.submit();

    expect(reloadSpy).toHaveBeenCalledTimes(1);
  });

  function setCycleDeadline(component: EvaluationFormComponent, deadline: Date): void {
    component.cycle.set({
      id: 'cycle-1',
      deadline: { toDate: () => deadline },
    } as Partial<EvaluationCycle> as EvaluationCycle);
  }

  it('週期已截止時遭 permission-denied → 顯示截止說明與「關閉」，不提供重新整理', async () => {
    const component = createComponent();
    setCycleDeadline(component, new Date(Date.now() - 60_000));
    actionSource = of(undefined);
    const reloadSpy = spyOnReloadPage(component);
    submitForm.and.rejectWith(
      firestoreError('permission-denied', 'Missing or insufficient permissions.'),
    );

    await component.submit();

    expect(snackBarOpen).toHaveBeenCalledWith(DEADLINE_PASSED_SUBMIT_MESSAGE, DISMISS_ACTION_LABEL, {
      duration: 6000,
      panelClass: ['snack-error'],
    });
    expect(onActionCallCount).toBe(0);
    expect(reloadSpy).not.toHaveBeenCalled();
  });

  it('送出當下恰為截止時間 → 與 Rules 的 deadline > request.time 一致，視為已截止', async () => {
    const component = createComponent();
    const deadline = new Date('2026-12-31T23:59:59.000Z');
    setCycleDeadline(component, deadline);
    jasmine.clock().install();
    jasmine.clock().mockDate(deadline);
    submitForm.and.rejectWith(
      firestoreError('permission-denied', 'Missing or insufficient permissions.'),
    );

    try {
      await component.submit();
    } finally {
      jasmine.clock().uninstall();
    }

    expect(snackBarOpen).toHaveBeenCalledWith(
      DEADLINE_PASSED_SUBMIT_MESSAGE,
      DISMISS_ACTION_LABEL,
      jasmine.any(Object),
    );
  });

  it('週期未截止時遭 permission-denied → 維持重新整理提示', async () => {
    const component = createComponent();
    setCycleDeadline(component, new Date(Date.now() + 60_000));
    submitForm.and.rejectWith(
      firestoreError('permission-denied', 'Missing or insufficient permissions.'),
    );

    await component.submit();

    expect(snackBarOpen).toHaveBeenCalledWith(
      PERMISSION_DENIED_SUBMIT_MESSAGE,
      RELOAD_ACTION_LABEL,
      jasmine.any(Object),
    );
  });

  it('一般錯誤 → 不訂閱 snackBar action，點擊也不重新整理頁面', async () => {
    const component = createComponent();
    actionSource = of(undefined);
    const reloadSpy = spyOnReloadPage(component);
    submitForm.and.rejectWith(new Error('此考評指派已逾期，無法提交或修改'));

    await component.submit();

    expect(onActionCallCount).toBe(0);
    expect(reloadSpy).not.toHaveBeenCalled();
  });

  it('submitForm 拋 service 驗證錯誤 → snackBar 透傳原中文訊息', async () => {
    const component = createComponent();
    submitForm.and.rejectWith(new Error('此考評指派已逾期，無法提交或修改'));

    await component.submit();

    expect(snackBarOpen).toHaveBeenCalledWith('此考評指派已逾期，無法提交或修改', '關閉', {
      duration: 6000,
      panelClass: ['snack-error'],
    });
  });
});

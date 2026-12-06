import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router } from '@angular/router';
import { Firestore } from '@angular/fire/firestore';
import { MatSnackBar } from '@angular/material/snack-bar';
import { EMPTY, Observable, of } from 'rxjs';

import { EvaluationFormComponent } from './evaluation-form.component';
import { EvaluationAssignment } from '../../models/evaluation.models';
import { EvaluationFormService } from '../../services/evaluation-form.service';
import { EvaluationCycleService } from '../../services/evaluation-cycle.service';
import {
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

  function createComponent(): EvaluationFormComponent {
    actionSource = EMPTY;
    snackBarOpen = jasmine
      .createSpy('open')
      .and.returnValue({ onAction: () => actionSource });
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
  });

  it('permission-denied 的 snackBar action 被點擊 → 重新整理頁面', async () => {
    const component = createComponent();
    actionSource = of(undefined);
    const reloadSpy = spyOn(
      component as unknown as { reloadPage: () => void },
      'reloadPage',
    );
    submitForm.and.rejectWith(
      firestoreError('permission-denied', 'Missing or insufficient permissions.'),
    );

    await component.submit();

    expect(reloadSpy).toHaveBeenCalledTimes(1);
  });

  it('一般錯誤的 snackBar action 被點擊 → 不重新整理頁面', async () => {
    const component = createComponent();
    actionSource = of(undefined);
    const reloadSpy = spyOn(
      component as unknown as { reloadPage: () => void },
      'reloadPage',
    );
    submitForm.and.rejectWith(new Error('此考評指派已逾期，無法提交或修改'));

    await component.submit();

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

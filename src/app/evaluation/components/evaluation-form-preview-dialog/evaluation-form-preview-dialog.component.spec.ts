import { TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA } from '@angular/material/dialog';
import { of, throwError } from 'rxjs';
import { Timestamp } from 'firebase/firestore';
import { EvaluationFormService } from '../../services/evaluation-form.service';
import { EvaluationFormPreviewDialogComponent } from './evaluation-form-preview-dialog.component';

describe('EvaluationFormPreviewDialogComponent', () => {
  const data = { cycleId: 'past-cycle', evaluateeUid: 'employee', evaluateeName: '同仁', cycleName: '歷史考評' };
  let service: jasmine.SpyObj<EvaluationFormService>;

  beforeEach(() => {
    service = jasmine.createSpyObj('EvaluationFormService', ['getMyForm']);
    TestBed.configureTestingModule({
      imports: [EvaluationFormPreviewDialogComponent],
      providers: [
        { provide: MAT_DIALOG_DATA, useValue: data },
        { provide: EvaluationFormService, useValue: service },
      ],
    });
  });

  it('loads the current evaluator’s submitted answers and renders all content without editable inputs', async () => {
    service.getMyForm.and.returnValue(of({
      id: 'form', assignmentId: 'assignment', cycleId: data.cycleId,
      evaluatorUid: 'me', evaluateeUid: data.evaluateeUid,
      submittedAt: Timestamp.fromMillis(1000),
      scores: { q1: 1, q2: 2, q3: 3, q4: 4, q5: 5, q6: 6, q7: 7, q8: 8, q9: 9, q10: 10 },
      feedbacks: { q1: '第一題說明\n第二行', q10: '最後一題說明' },
      overallComment: '整體評語內容',
      anomalyFlags: { reciprocalHighScore: false, outlierEvaluator: false },
    }));
    const fixture = TestBed.createComponent(EvaluationFormPreviewDialogComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    const element: HTMLElement = fixture.nativeElement;
    expect(service.getMyForm).toHaveBeenCalledOnceWith('past-cycle', 'employee');
    expect(element.querySelectorAll('.question').length).toBe(11);
    expect(element.textContent).toContain('第一題說明\n第二行');
    expect(element.textContent).toContain('最後一題說明');
    expect(element.textContent).toContain('整體評語內容');
    expect(element.querySelectorAll('input, textarea').length).toBe(0);
  });

  it('shows an empty state without fabricated scores', async () => {
    service.getMyForm.and.returnValue(of(null));
    const fixture = TestBed.createComponent(EvaluationFormPreviewDialogComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('找不到已提交的考評內容');
    expect(fixture.nativeElement.querySelector('.score')).toBeNull();
  });

  it('allows retry after a failed read', async () => {
    service.getMyForm.and.returnValue(throwError(() => new Error('unavailable')));
    const fixture = TestBed.createComponent(EvaluationFormPreviewDialogComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[role="alert"]')).not.toBeNull();
    service.getMyForm.and.returnValue(of(null));
    fixture.nativeElement.querySelector('[role="alert"] button').click();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(fixture.componentInstance.error()).toBeNull();
    expect(service.getMyForm).toHaveBeenCalledTimes(2);
  });
});

import { TestBed } from '@angular/core/testing';
import { HttpClient } from '@angular/common/http';
import {
  MAT_DIALOG_DATA,
  MatDialog,
  MatDialogRef,
} from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { of, Subject } from 'rxjs';
import { MealDailyFormComponent } from './meal-daily-form.component';
import { MealSubsidyService } from '../../../services/meal-subsidy.service';
import { UserService } from '../../../services/user.service';

describe('MealDailyFormComponent failed save', () => {
  it('keeps the dialog and draft open, restores the button and blocks duplicate submits', () => {
    const result = new Subject<void>();
    const saveDailyMeal = jasmine.createSpy().and.returnValue(result);
    const close = jasmine.createSpy();
    TestBed.configureTestingModule({
      imports: [MealDailyFormComponent],
      providers: [
        {
          provide: MealSubsidyService,
          useValue: { saveDailyMeal, formatDateId: () => '2026-11-17' },
        },
        {
          provide: UserService,
          useValue: { list$: of([]), isAdmin$: of(true) },
        },
        { provide: HttpClient, useValue: {} },
        { provide: MatSnackBar, useValue: { open: jasmine.createSpy() } },
        { provide: MAT_DIALOG_DATA, useValue: { title: '新增餐費' } },
        { provide: MatDialogRef, useValue: { close } },
        { provide: MatDialog, useValue: { open: jasmine.createSpy() } },
      ],
    }).overrideComponent(MealDailyFormComponent, { set: { template: '' } });
    const component = TestBed.createComponent(
      MealDailyFormComponent,
    ).componentInstance;
    component.ngOnInit();
    component.mealsArray
      .at(0)
      .patchValue({ userId: 'test', orderContent: '午餐', amount: 120 });
    component.onSave();
    component.onSave();
    expect(saveDailyMeal).toHaveBeenCalledTimes(1);
    result.error(new Error('offline'));
    expect(component.saving).toBeFalse();
    expect(close).not.toHaveBeenCalled();
    expect(component.saveError).toContain('輸入已保留');
    expect(component.mealsArray.at(0).value.amount).toBe(120);
  });
});

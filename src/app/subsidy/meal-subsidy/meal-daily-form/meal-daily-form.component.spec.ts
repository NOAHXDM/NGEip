import { TestBed } from '@angular/core/testing';
import { HttpClient } from '@angular/common/http';
import {
  MAT_DIALOG_DATA,
  MatDialog,
  MatDialogRef,
} from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { of, Subject, throwError } from 'rxjs';
import { MealDailyFormComponent } from './meal-daily-form.component';
import { Timestamp } from '@angular/fire/firestore';
import { MealDateConflictError, MealSubsidyService } from '../../../services/meal-subsidy.service';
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

describe('MealDailyFormComponent 編輯與匯入', () => {
  const record = {
    id: '2026-11-17',
    date: Timestamp.fromDate(new Date(2026, 10, 17)),
    meals: [{ userId: 'u1', orderContent: '便當', amount: 0 }],
  };
  const saveDailyMeal = jasmine.createSpy();
  const openSnackBar = jasmine.createSpy();
  const httpGet = jasmine.createSpy();

  function create() {
    saveDailyMeal.calls.reset();
    openSnackBar.calls.reset();
    TestBed.configureTestingModule({
      imports: [MealDailyFormComponent],
      providers: [
        { provide: MealSubsidyService, useValue: { saveDailyMeal, formatDateId: () => '2026-11-18' } },
        { provide: UserService, useValue: { list$: of([{ uid: 'u1', name: '甲' }]), isAdmin$: of(true) } },
        { provide: HttpClient, useValue: { get: httpGet } },
        { provide: MAT_DIALOG_DATA, useValue: { title: '編輯餐費', record } },
        { provide: MatDialogRef, useValue: { close: jasmine.createSpy() } },
      ],
    }).overrideComponent(MealDailyFormComponent, {
      set: {
        template: '',
        imports: [],
        providers: [
          { provide: MatSnackBar, useValue: { open: openSnackBar } },
          { provide: MatDialog, useValue: { open: () => ({ afterClosed: () => of('1') }) } },
        ],
      },
    });
    const component = TestBed.createComponent(MealDailyFormComponent).componentInstance;
    component.ngOnInit();
    return component;
  }

  const sheet = (...names: string[]) => {
    const row = (...values: unknown[]) => ({ c: values.map((v) => ({ v })) });
    const table = { rows: [row('2026/11/17', '店家', ''), row('', '', ''), ...names.map((name) => row(name, '雞腿飯', 120))] };
    httpGet.and.returnValue(of(`google.visualization.Query.setResponse(${JSON.stringify({ table })});`));
  };

  it('0 元餐點可再次儲存，並傳入原紀錄日期', () => {
    const component = create();
    saveDailyMeal.and.returnValue(of(undefined));
    component.onSave();

    expect(saveDailyMeal).toHaveBeenCalledOnceWith(
      '2026-11-18',
      jasmine.objectContaining({ meals: [{ userId: 'u1', orderContent: '便當', amount: 0 }] }),
      '2026-11-17',
    );
  });

  it('日期已有紀錄時說明原因', () => {
    const component = create();
    saveDailyMeal.and.returnValue(throwError(() => new MealDateConflictError('2026-11-18')));
    component.onSave();

    expect(component.saveError).toContain('2026-11-18 已有餐費紀錄');
  });

  it('匯入只計算找得到的同仁並列出略過姓名', async () => {
    const component = create();
    sheet('甲', '乙');
    await component.onImportFromSheet();

    expect(component.mealsArray.length).toBe(1);
    expect(component.mealsArray.at(0).value.amount).toBe(120);
    const message = openSnackBar.calls.mostRecent().args[0];
    expect(message).toContain('成功匯入 1 筆');
    expect(message).toContain('略過 1 筆找不到同仁的訂單：乙');
  });

  it('匯入全數找不到同仁時保留原有餐點', async () => {
    const component = create();
    sheet('乙');
    await component.onImportFromSheet();

    expect(component.mealsArray.at(0).value.orderContent).toBe('便當');
    expect(openSnackBar.calls.mostRecent().args[0]).toContain('匯入 0 筆');
  });
});

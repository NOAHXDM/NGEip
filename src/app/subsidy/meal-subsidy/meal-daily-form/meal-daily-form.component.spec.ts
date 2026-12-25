import { TestBed } from '@angular/core/testing';
import { HttpClient } from '@angular/common/http';
import {
  MAT_DIALOG_DATA,
  MatDialog,
  MatDialogRef,
} from '@angular/material/dialog';
import { MatSelect } from '@angular/material/select';
import { MatSnackBar } from '@angular/material/snack-bar';
import { By } from '@angular/platform-browser';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { BehaviorSubject, of, Subject, throwError } from 'rxjs';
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
          useValue: { list$: of([]), namesByUid$: of(new Map()), isAdmin$: of(true) },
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
        { provide: UserService, useValue: { list$: of([{ uid: 'u1', name: '甲' }]), namesByUid$: of(new Map([['u1', '甲']])), isAdmin$: of(true) } },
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

describe('MealDailyFormComponent 員工選單', () => {
  const names: [string, string][] = [['u1', 'Alice'], ['u2', 'Bob'], ['resigned', 'Carol']];

  async function setup(userIds: string[], readOnly = false) {
    const namesByUid$ = new BehaviorSubject<ReadonlyMap<string, string>>(new Map(names));
    const record = {
      id: '2026-11-17',
      date: Timestamp.fromDate(new Date(2026, 10, 17)),
      meals: userIds.map((userId) => ({ userId, orderContent: '便當', amount: 100 })),
    };
    TestBed.configureTestingModule({
      imports: [MealDailyFormComponent],
      providers: [
        provideNoopAnimations(),
        { provide: MealSubsidyService, useValue: {} },
        { provide: UserService, useValue: { list$: of([]), namesByUid$, isAdmin$: of(true) } },
        { provide: HttpClient, useValue: {} },
        { provide: MAT_DIALOG_DATA, useValue: { title: '編輯餐費', record, readOnly } },
        { provide: MatDialogRef, useValue: {} },
      ],
    });
    const fixture = TestBed.createComponent(MealDailyFormComponent);
    const settle = async () => {
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();
    };
    await settle();
    const element = fixture.nativeElement as HTMLElement;
    const selects = () => [...element.querySelectorAll<HTMLElement>('mat-select')];
    const labels = () => selects().map((select) => select.querySelector('.mat-mdc-select-value')!.textContent!.trim());
    const options = () => [...document.querySelectorAll<HTMLElement>('.mat-mdc-select-panel mat-option')];
    const renderedOptionCounts = () =>
      fixture.debugElement
        .queryAll(By.directive(MatSelect))
        .map((select) => (select.componentInstance as MatSelect).options.length);
    const press = (select: HTMLElement, key: string, keyCode: number) =>
      select.dispatchEvent(new KeyboardEvent('keydown', { key, keyCode, bubbles: true } as KeyboardEventInit));
    return { fixture, component: fixture.componentInstance, element, namesByUid$, settle, selects, labels, options, renderedOptionCounts, press };
  }

  it('未聚焦的列只渲染已選同仁，離職同仁仍顯示姓名', async () => {
    const { labels, renderedOptionCounts } = await setup(['u1', 'resigned', 'deleted']);

    expect(labels()).toEqual(['Alice', 'Carol', '']);
    expect(renderedOptionCounts()).toEqual([1, 1, 0]);
  });

  it('同時最多一列渲染全員', async () => {
    const { selects, settle, renderedOptionCounts, labels } = await setup(['u1', 'resigned']);
    selects()[0].dispatchEvent(new FocusEvent('focus'));
    await settle();
    expect(renderedOptionCounts()).toEqual([3, 1]);

    selects()[1].dispatchEvent(new FocusEvent('focus'));
    await settle();
    expect(renderedOptionCounts()).toEqual([1, 3]);
    expect(labels()).toEqual(['Alice', 'Carol']);
  });

  it('尚未選人的列在聚焦的同一個事件內即可開啟並列出全員', async () => {
    const { fixture, selects, settle, options } = await setup(['']);
    selects()[0].dispatchEvent(new FocusEvent('focus'));
    (fixture.debugElement.query(By.directive(MatSelect)).componentInstance as MatSelect).open();
    await settle();

    expect(options().map((option) => option.textContent!.trim())).toEqual(['Alice', 'Bob', 'Carol']);
  });

  it('點擊欄位邊緣開啟時仍醒目標示已選同仁', async () => {
    const { element, settle, options } = await setup(['u2']);
    const field = element.querySelector<HTMLElement>('.meal-entry-card .mat-mdc-form-field-flex')!;
    field.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    await settle();
    field.click();
    await settle();

    expect(options().length).toBe(3);
    expect(document.querySelector('.mat-mdc-option-active')?.textContent?.trim()).toBe('Bob');
  });

  it('選單關閉時可用方向鍵改選', async () => {
    const { component, selects, settle, labels, press } = await setup(['u1', 'u1']);
    selects()[0].dispatchEvent(new FocusEvent('focus'));
    await settle();
    press(selects()[0], 'ArrowRight', 39);
    await settle();

    expect(component.mealsArray.at(0).value.userId).toBe('u2');
    expect(labels()).toEqual(['Bob', 'Alice']);
  });

  it('姓名更新後各列同步更新', async () => {
    const { namesByUid$, settle, labels } = await setup(['u1', 'resigned']);
    namesByUid$.next(new Map([['u1', 'Alicia'], ['resigned', 'Caroline']]));
    await settle();

    expect(labels()).toEqual(['Alicia', 'Caroline']);
  });

  it('未選員工離開後顯示必填錯誤', async () => {
    const { element, selects, settle } = await setup(['']);
    selects()[0].dispatchEvent(new FocusEvent('focus'));
    selects()[0].dispatchEvent(new FocusEvent('blur'));
    await settle();

    expect(element.querySelector('mat-error')?.textContent).toContain('員工為必填');
  });

  it('唯讀模式仍顯示已選同仁', async () => {
    const { labels } = await setup(['u1', 'resigned'], true);

    expect(labels()).toEqual(['Alice', 'Carol']);
  });
});

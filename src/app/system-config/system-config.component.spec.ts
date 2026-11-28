import { TestBed } from '@angular/core/testing';
import { MatSnackBar } from '@angular/material/snack-bar';
import { Subject, of, throwError } from 'rxjs';

import { AttendanceService } from '../services/attendance.service';
import { License, SystemConfigService } from '../services/system-config.service';
import { UserService } from '../services/user.service';
import {
  SystemConfigComponent,
  toReasonFlags,
  toReasonValues,
} from './system-config.component';

const reasons = [
  { value: 1, text: '線上系統緊急事故' },
  { value: 2, text: '臨時交辦事項' },
  { value: 3, text: '緊急例行工作' },
];

const license = (overrides: Partial<License> = {}): License =>
  ({
    maxUsers: 40,
    initialSettlementYear: 2024,
    timeFilterRange: true,
    overtimePriorityReplacedByLeave: [1, 3],
    lastUpdated: null as never,
    ...overrides,
  }) as License;

describe('SystemConfigComponent', () => {
  let license$: Subject<License | undefined>;
  let updateLicense: jasmine.Spy;
  let snackOpen: jasmine.Spy;
  let service: { license$: Subject<License | undefined>; updateLicense: jasmine.Spy };

  function create(): SystemConfigComponent {
    license$ = new Subject();
    updateLicense = jasmine.createSpy('updateLicense').and.returnValue(of(undefined));
    snackOpen = jasmine.createSpy('open');
    service = { license$, updateLicense };
    TestBed.configureTestingModule({
      providers: [
        { provide: SystemConfigService, useValue: service },
        { provide: MatSnackBar, useValue: { open: snackOpen } },
        { provide: AttendanceService, useValue: { reasonPriorityList: reasons } },
        {
          provide: UserService,
          useValue: { list$: of([{ uid: 'a' }, { uid: 'b' }, { uid: 'c', exitDate: new Date() }]) },
        },
      ],
    });
    return TestBed.runInInjectionContext(() => new SystemConfigComponent());
  }

  it('授權載入前為 loading，且不可送出預設值', () => {
    const component = create();
    expect(component.loadState()).toBe('loading');
    component.updateLicense();
    expect(updateLicense).not.toHaveBeenCalled();
  });

  it('載入後帶入設定、計算在職人數，未修改時視為 pristine', () => {
    const component = create();
    license$.next(license());
    expect(component.loadState()).toBe('ready');
    expect(component.configForm.controls.currentUsers.value).toBe(2);
    expect(component.configForm.controls.maxUsers.value).toBe(40);
    expect(component.configForm.controls.overtimePriorityReplacedByLeave.value).toEqual([true, false, true]);
    expect(component.configForm.pristine).toBeTrue();
  });

  it('文件不存在時顯示錯誤狀態', () => {
    const component = create();
    license$.next(undefined);
    expect(component.loadState()).toBe('error');
  });

  it('讀取失敗時顯示錯誤狀態，重新載入後回到 loading', () => {
    const component = create();
    license$.error(new Error('offline'));
    expect(component.loadState()).toBe('error');
    service.license$ = new Subject();
    component.reload();
    expect(component.loadState()).toBe('loading');
    service.license$.next(license());
    expect(component.loadState()).toBe('ready');
  });

  it('驗證：最大使用者數至少 1、年份需在 2000–2100', () => {
    const component = create();
    license$.next(license());
    const { maxUsers, initialSettlementYear } = component.configForm.controls;
    maxUsers.setValue(0);
    expect(maxUsers.invalid).toBeTrue();
    expect(component.maxUsersError()).toBe('最大使用者數至少為 1。');
    maxUsers.setValue(10001);
    expect(component.maxUsersError()).toContain('不可超過');
    maxUsers.setValue(1.5);
    expect(component.maxUsersError()).toBe('請輸入整數。');
    maxUsers.setValue(10);
    initialSettlementYear.setValue(0);
    expect(initialSettlementYear.invalid).toBeTrue();
    initialSettlementYear.setValue(2026);
    expect(component.configForm.valid).toBeTrue();
  });

  it('編輯中收到遠端更新時不覆蓋使用者輸入', () => {
    const component = create();
    license$.next(license());
    component.configForm.controls.maxUsers.setValue(55);
    component.configForm.markAsDirty();
    license$.next(license({ maxUsers: 99 }));
    expect(component.configForm.controls.maxUsers.value).toBe(55);
  });

  it('送出時轉換勾選為 enum 陣列，成功後回到 pristine 並提示', () => {
    const component = create();
    license$.next(license());
    component.configForm.controls.overtimePriorityReplacedByLeave.at(1).setValue(true);
    component.configForm.markAsDirty();
    component.updateLicense();
    expect(updateLicense).toHaveBeenCalledWith(40, 2024, true, [1, 2, 3]);
    expect(component.configForm.pristine).toBeTrue();
    expect(snackOpen).toHaveBeenCalled();
    expect(component.saving()).toBeFalse();
  });

  it('送出失敗時保留輸入並顯示原因', () => {
    const component = create();
    license$.next(license());
    updateLicense.and.returnValue(throwError(() => new Error('denied')));
    component.configForm.controls.maxUsers.setValue(12);
    component.configForm.markAsDirty();
    component.updateLicense();
    expect(component.saveError()).toContain('更新失敗');
    expect(component.configForm.controls.maxUsers.value).toBe(12);
    expect(component.configForm.dirty).toBeTrue();
  });

  it('toReasonFlags／toReasonValues 互為反函式並依選項順序', () => {
    expect(toReasonFlags([3, 1], reasons)).toEqual([true, false, true]);
    expect(toReasonFlags(undefined, reasons)).toEqual([false, false, false]);
    expect(toReasonValues([true, false, true], reasons)).toEqual([1, 3]);
    expect(toReasonValues(undefined, reasons)).toEqual([]);
  });
});

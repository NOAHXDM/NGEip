import { TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { of } from 'rxjs';
import { UserService } from '../../services/user.service';
import { SubsidyApplication, SubsidyService } from '../../services/subsidy.service';
import { SubsidyListComponent, subsidyListTabAt } from './subsidy-list.component';

describe('補助清單分頁與篩選列', () => {
  const pendingRecord = {
    id: 'p1', userId: 'u1', type: 'training', status: 'pending',
    applicationDate: { toDate: () => new Date(2026, 11, 1) },
  } as unknown as SubsidyApplication;

  function setup() {
    const service = {
      typeList: [],
      getCurrentMonthApplications: jasmine.createSpy().and.returnValue(of([])),
      searchByTypeAndDate: jasmine.createSpy().and.returnValue(of([])),
      getMyApplications: jasmine.createSpy().and.returnValue(of([])),
      getMyApplicationsByType: jasmine.createSpy().and.returnValue(of([])),
      getPendingApplications: jasmine.createSpy().and.returnValue(of([pendingRecord])),
      getOutstandingLaptopApplications: jasmine.createSpy().and.returnValue(of([])),
    };
    TestBed.configureTestingModule({
      imports: [SubsidyListComponent],
      providers: [
        provideNoopAnimations(),
        { provide: UserService, useValue: { list$: of([]), currentUser$: of({ uid: 'u1' }), isAdmin$: of(true) } },
        { provide: SubsidyService, useValue: service },
        { provide: MatDialog, useValue: {} },
        { provide: MatSnackBar, useValue: {} },
      ],
    });
    const fixture = TestBed.createComponent(SubsidyListComponent);
    fixture.detectChanges();
    return { fixture, service, el: fixture.nativeElement as HTMLElement };
  }

  const tabLinks = (el: HTMLElement) => Array.from(el.querySelectorAll<HTMLElement>('[mat-tab-link]'));
  const dateInputs = (el: HTMLElement) =>
    Array.from(el.querySelectorAll<HTMLInputElement>('input[matStartDate], input[matEndDate]'));

  it('subsidyListTabAt：分頁索引對應清單類型，超出範圍回到所有申請', () => {
    expect([0, 1, 2, 3].map(subsidyListTabAt)).toEqual(['all', 'mine', 'pending', 'outstanding']);
    expect(subsidyListTabAt(9)).toBe('all');
  });

  it('在「所有申請」帶日期條件後切到「待審核」，日期欄仍顯示原條件且只渲染一份篩選列', async () => {
    const { fixture, service, el } = setup();
    fixture.componentInstance.dateRangeForm.setValue({
      start: new Date(2026, 10, 1),
      end: new Date(2026, 10, 26),
    });
    fixture.componentInstance.onDateRangeChange();
    fixture.detectChanges();

    tabLinks(el)[2].click();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(fixture.componentInstance.selectedTabIndex).toBe(2);
    expect(el.querySelectorAll('mat-date-range-input').length).toBe(1);
    expect(dateInputs(el).map((input) => input.value)).toEqual(['11/1/2026', '11/26/2026']);
    expect(el.textContent).toContain('清除篩選');
    // 待審核清單以客戶端過濾：12/1 的申請不在 11/1–11/26 內
    expect(el.querySelector('.result-count')?.textContent?.trim()).toBe('0 筆');
    expect(service.getPendingApplications).toHaveBeenCalled();
  });

  it('切回同一分頁不重新查詢', () => {
    const { fixture, service, el } = setup();
    service.getCurrentMonthApplications.calls.reset();
    tabLinks(el)[0].click();
    fixture.detectChanges();
    expect(service.getCurrentMonthApplications).not.toHaveBeenCalled();
  });

  it('「筆電分期未領完」不顯示篩選欄位，切回後篩選值仍保留', () => {
    const { fixture, el } = setup();
    fixture.componentInstance.dateRangeForm.setValue({
      start: new Date(2026, 10, 1),
      end: new Date(2026, 10, 26),
    });
    fixture.detectChanges();
    tabLinks(el)[3].click();
    fixture.detectChanges();
    expect(el.querySelector('mat-date-range-input')).toBeNull();
    expect(el.querySelector('.filter-note')).not.toBeNull();

    tabLinks(el)[1].click();
    fixture.detectChanges();
    expect(dateInputs(el).map((input) => input.value)).toEqual(['11/1/2026', '11/26/2026']);
  });
});

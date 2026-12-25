import { TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { of } from 'rxjs';
import { AttendanceService, AttendanceType } from '../../services/attendance.service';
import { UserService } from '../../services/user.service';
import { AttendanceFilterComponent } from './attendance-filter.component';
import { UserNamePipe } from '../../pipes/user-name.pipe';

const typeList = [
  { value: AttendanceType.SickLeave, text: '病假' },
  { value: AttendanceType.PersonalLeave, text: '事假' },
];
const attendanceServiceStub = { provide: AttendanceService, useValue: { typeList } };

describe('AttendanceFilterComponent draft', () => {
  it('does not mutate applied values, rejects incomplete or reversed dates, accepts any forward span', () => {
    const data = {
      period: '2',
      start: null,
      end: null,
      requesters: ['原申請人'],
      types: [],
      callouts: [],
      sort: 'date-desc',
      allowCustom: true,
    };
    const close = jasmine.createSpy();
    TestBed.configureTestingModule({
      providers: [
        { provide: MAT_DIALOG_DATA, useValue: data },
        { provide: MatDialogRef, useValue: { close } },
        UserNamePipe,
        attendanceServiceStub,
        {
          provide: UserService,
          useValue: {
            list$: of([]),
            namesByUid$: of(new Map()),
            currentUser$: of(null),
            getUsersWithinExitWindow: () => of([]),
          },
        },
      ],
    });
    const component = TestBed.runInInjectionContext(
      () => new AttendanceFilterComponent(),
    );
    component.form.patchValue({ period: '4', requesters: ['另一位同仁'] });
    component.apply();
    expect(close).not.toHaveBeenCalled();
    expect(data.requesters).toEqual(['原申請人']);
    expect(data.period).toBe('2');
    component.form.patchValue({
      start: new Date(2026, 10, 10),
      end: new Date(2026, 10, 1),
    });
    expect(component.valid).toBeFalse();
    component.form.patchValue({
      start: new Date(2026, 10, 1, 12, 30),
      end: new Date(2026, 10, 1),
    });
    expect(component.valid).toBeTrue();
    component.form.patchValue({
      start: new Date(2020, 0, 1),
      end: new Date(2030, 11, 31),
    });
    expect(component.valid).toBeTrue();
    component.apply();
    expect(close).toHaveBeenCalledOnceWith(component.form.getRawValue());
  });
});

describe('AttendanceFilterComponent 加班通報（v13）', () => {
  it('帶入既有條件、選項置頂「我」並標示已離職，套用時回傳 callouts', async () => {
    const data = {
      period: '2', start: null, end: null, requesters: [], types: [], callouts: ['gone'],
      sort: 'date-desc', allowCustom: false,
    };
    const close = jasmine.createSpy();
    const users = [
      { uid: 'lin', name: '林子安' },
      { uid: 'me', name: '陳怡君' },
    ];
    TestBed.configureTestingModule({
      providers: [
        { provide: MAT_DIALOG_DATA, useValue: data },
        { provide: MatDialogRef, useValue: { close } },
        UserNamePipe,
        attendanceServiceStub,
        {
          provide: UserService,
          useValue: {
            list$: of([...users, { uid: 'gone', name: '吳欣怡' }]),
            namesByUid$: of(new Map([...users, { uid: 'gone', name: '吳欣怡' }].map((user) => [user.uid, user.name]))),
            currentUser$: of({ uid: 'me' }),
            getUsersWithinExitWindow: () => of(users),
          },
        },
      ],
    });
    const component = TestBed.runInInjectionContext(() => new AttendanceFilterComponent());
    let options: any;
    component.calloutOptions$.subscribe((o) => (options = o));
    expect(options.me).toEqual({ uid: 'me', name: '陳怡君' });
    expect(options.others).toEqual([
      { uid: 'lin', name: '林子安' },
      { uid: 'gone', name: '吳欣怡', departed: true },
    ]);
    expect(component.form.controls.callouts.value).toEqual(['gone']);
    component.form.patchValue({ callouts: ['me', component.calloutUnset] });
    expect(data.callouts).toEqual(['gone']);
    component.apply();
    expect(close.calls.mostRecent().args[0].callouts).toEqual(['me', '__unset__']);
  });
});

describe('AttendanceFilterComponent 類型', () => {
  it('帶入既有類型並列出選項，取消前不改動原條件，套用時回傳 types', async () => {
    const data = {
      period: '2', start: null, end: null, requesters: [], types: [AttendanceType.SickLeave],
      callouts: [], sort: 'date-desc', allowCustom: false,
    };
    const close = jasmine.createSpy();
    await TestBed.configureTestingModule({
      imports: [AttendanceFilterComponent],
      providers: [
        provideNoopAnimations(),
        { provide: MAT_DIALOG_DATA, useValue: data },
        { provide: MatDialogRef, useValue: { close } },
        attendanceServiceStub,
        {
          provide: UserService,
          useValue: {
            list$: of([]),
            namesByUid$: of(new Map()),
            currentUser$: of(null),
            getUsersWithinExitWindow: () => of([]),
          },
        },
      ],
    }).compileComponents();
    const fixture = TestBed.createComponent(AttendanceFilterComponent);
    const component = fixture.componentInstance;
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    const field = fixture.nativeElement.querySelector('[formControlName="types"]') as HTMLElement;
    expect(field.textContent).toContain('病假');
    (field.querySelector('.mat-mdc-select-trigger') as HTMLElement).click();
    fixture.detectChanges();
    const options = Array.from(document.querySelectorAll<HTMLElement>('mat-option'));
    expect(options.map((el) => el.textContent?.trim())).toEqual(['病假', '事假']);
    options[1].click();
    fixture.detectChanges();
    expect(data.types).toEqual([AttendanceType.SickLeave]);
    component.apply();
    expect(close.calls.mostRecent().args[0].types).toEqual([
      AttendanceType.SickLeave,
      AttendanceType.PersonalLeave,
    ]);
  });
});

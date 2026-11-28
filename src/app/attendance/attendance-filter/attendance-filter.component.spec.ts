import { TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { of } from 'rxjs';
import { UserService } from '../../services/user.service';
import { AttendanceFilterComponent } from './attendance-filter.component';
import { UserNamePipe } from '../../pipes/user-name.pipe';

describe('AttendanceFilterComponent draft', () => {
  it('does not mutate applied values and rejects incomplete, reversed or out-of-range dates', () => {
    const data = {
      period: '2',
      start: null,
      end: null,
      requesters: ['原申請人'],
      callouts: [],
      sort: 'date-desc',
      allowCustom: true,
      min: new Date(2026, 9, 1, 12, 30),
      max: new Date(2026, 11, 31, 12, 30),
    };
    const close = jasmine.createSpy();
    TestBed.configureTestingModule({
      providers: [
        { provide: MAT_DIALOG_DATA, useValue: data },
        { provide: MatDialogRef, useValue: { close } },
        UserNamePipe,
        {
          provide: UserService,
          useValue: {
            list$: of([]),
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
      start: new Date(2026, 8, 1),
      end: new Date(2026, 10, 1),
    });
    expect(component.valid).toBeFalse();
    component.form.patchValue({
      start: new Date(2026, 10, 1),
      end: new Date(2026, 10, 10),
    });
    component.form.patchValue({
      start: new Date(2026, 9, 1),
      end: new Date(2026, 11, 31),
    });
    expect(component.valid).toBeTrue();
    component.form.patchValue({ end: new Date(2027, 0, 1) });
    expect(component.valid).toBeFalse();
    component.form.patchValue({ end: new Date(2026, 11, 31) });
    component.apply();
    expect(close).toHaveBeenCalledOnceWith(component.form.getRawValue());
  });
});

describe('AttendanceFilterComponent 加班通報（v13）', () => {
  it('帶入既有條件、選項置頂「我」並標示已離職，套用時回傳 callouts', async () => {
    const data = {
      period: '2', start: null, end: null, requesters: [], callouts: ['gone'],
      sort: 'date-desc', allowCustom: false, min: new Date(2026, 9, 1), max: new Date(2026, 11, 31),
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
        {
          provide: UserService,
          useValue: {
            list$: of([...users, { uid: 'gone', name: '吳欣怡' }]),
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

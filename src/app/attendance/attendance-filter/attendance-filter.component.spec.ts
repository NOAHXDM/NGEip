import { TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { of } from 'rxjs';
import { UserService } from '../../services/user.service';
import { AttendanceFilterComponent } from './attendance-filter.component';

describe('AttendanceFilterComponent draft', () => {
  it('does not mutate applied values and rejects incomplete, reversed or out-of-range dates', () => {
    const data = {
      period: '2',
      start: null,
      end: null,
      requesters: ['原申請人'],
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
        {
          provide: UserService,
          useValue: { getUsersWithinExitWindow: () => of([]) },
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

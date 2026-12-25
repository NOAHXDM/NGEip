import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { MatSnackBar } from '@angular/material/snack-bar';
import { EMPTY, Subject, defer } from 'rxjs';
import { UserService } from '../services/user.service';
import {
  SystemConfigService,
  License,
} from '../services/system-config.service';
import { RegisterComponent } from './register.component';

describe('RegisterComponent license and failure states', () => {
  it('進入註冊頁會建立授權，建立後即可註冊', () => {
    const license$ = new Subject<License | undefined>();
    const created$ = new Subject<void>();
    const licenseCreation = jasmine.createSpy('licenseCreation');
    created$.subscribe(() => license$.next({ maxUsers: 10 } as License));
    TestBed.configureTestingModule({
      imports: [RegisterComponent],
      providers: [
        {
          provide: SystemConfigService,
          useValue: {
            license$,
            createLicenseIfNotExists: () =>
              defer(() => {
                licenseCreation();
                return created$;
              }),
          },
        },
        { provide: UserService, useValue: {} },
        { provide: Router, useValue: {} },
        { provide: MatSnackBar, useValue: {} },
      ],
    }).overrideComponent(RegisterComponent, { set: { template: '' } });
    const component =
      TestBed.createComponent(RegisterComponent).componentInstance;
    expect(licenseCreation).toHaveBeenCalledTimes(1);
    license$.next(undefined);
    expect(component.licenseState).toBe('inactive');
    created$.next();
    expect(component.licenseState).toBe('active');
  });

  it('distinguishes pending license and releases busy state on error', () => {
    const license$ = new Subject<License>();
    const result = new Subject<void>();
    const createUser = jasmine.createSpy().and.returnValue(result);
    TestBed.configureTestingModule({
      imports: [RegisterComponent],
      providers: [
        { provide: SystemConfigService, useValue: { license$, createLicenseIfNotExists: () => EMPTY } },
        { provide: UserService, useValue: { createUser } },
        { provide: Router, useValue: { navigate: jasmine.createSpy() } },
        { provide: MatSnackBar, useValue: { open: jasmine.createSpy() } },
      ],
    }).overrideComponent(RegisterComponent, { set: { template: '' } });
    const component =
      TestBed.createComponent(RegisterComponent).componentInstance;
    component.registerForm.setValue({
      email: 'test@example.test',
      password: 'test-password',
      name: '同仁',
    });
    expect(component.licenseState).toBe('loading');
    component.register();
    expect(createUser).not.toHaveBeenCalled();
    license$.next({ maxUsers: 10 } as License);
    component.register();
    component.register();
    expect(createUser).toHaveBeenCalledTimes(1);
    result.error(new Error('offline'));
    expect(component.inProgress).toBeFalse();
    expect(component.errorMessage).toContain('建立帳號失敗');
    expect(component.registerForm.value.name).toBe('同仁');
  });

  it('姓名必填、不可只有空白、最多 50 字', () => {
    TestBed.configureTestingModule({
      imports: [RegisterComponent],
      providers: [
        {
          provide: SystemConfigService,
          useValue: { license$: new Subject<License>(), createLicenseIfNotExists: () => EMPTY },
        },
        { provide: UserService, useValue: { createUser: jasmine.createSpy() } },
        { provide: Router, useValue: { navigate: jasmine.createSpy() } },
        { provide: MatSnackBar, useValue: { open: jasmine.createSpy() } },
      ],
    }).overrideComponent(RegisterComponent, { set: { template: '' } });
    const name = TestBed.createComponent(RegisterComponent).componentInstance.registerForm.controls.name;
    name.setValue('');
    expect(name.valid).toBeFalse();
    name.setValue('   ');
    expect(name.valid).toBeFalse();
    name.setValue('同'.repeat(51));
    expect(name.hasError('maxlength')).toBeTrue();
    name.setValue('同'.repeat(50));
    expect(name.valid).toBeTrue();
  });
});

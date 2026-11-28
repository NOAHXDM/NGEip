import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { MatSnackBar } from '@angular/material/snack-bar';
import { Subject } from 'rxjs';
import { UserService } from '../services/user.service';
import { LoginComponent } from './login.component';

describe('LoginComponent submission states', () => {
  it('prevents duplicate requests and retains input after failure', () => {
    const result = new Subject<void>();
    const login = jasmine.createSpy().and.returnValue(result);
    TestBed.configureTestingModule({
      providers: [
        { provide: UserService, useValue: { login } },
        { provide: Router, useValue: { navigate: jasmine.createSpy() } },
        { provide: MatSnackBar, useValue: { open: jasmine.createSpy() } },
      ],
    });
    const component = TestBed.runInInjectionContext(
      () =>
        new LoginComponent(
          TestBed.inject(UserService),
          TestBed.inject(MatSnackBar),
          TestBed.inject(Router),
        ),
    );
    component.login();
    expect(login).not.toHaveBeenCalled();
    component.loginForm.setValue({
      email: 'test@example.test',
      password: 'test-password',
    });
    component.login();
    component.login();
    expect(login).toHaveBeenCalledTimes(1);
    expect(component.inProgress).toBeTrue();
    result.error(new Error('offline'));
    expect(component.inProgress).toBeFalse();
    expect(component.errorMessage).toContain('登入失敗');
    expect(component.loginForm.value.email).toBe('test@example.test');
  });
});

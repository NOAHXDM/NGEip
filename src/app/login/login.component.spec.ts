import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { MatSnackBar } from '@angular/material/snack-bar';
import { of, Subject, throwError } from 'rxjs';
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

  describe('忘記密碼', () => {
    function setup(sendPasswordReset: jasmine.Spy) {
      TestBed.configureTestingModule({
        providers: [
          { provide: UserService, useValue: { sendPasswordReset } },
          { provide: Router, useValue: {} },
          { provide: MatSnackBar, useValue: {} },
        ],
      });
      return TestBed.runInInjectionContext(
        () => new LoginComponent(TestBed.inject(UserService), TestBed.inject(MatSnackBar), TestBed.inject(Router)),
      );
    }

    it('電子郵件無效時不送出', () => {
      const send = jasmine.createSpy();
      const component = setup(send);
      component.resetPassword();
      expect(send).not.toHaveBeenCalled();
      expect(component.errorMessage).toContain('請先在上方輸入電子郵件');
    });

    it('帳號存在、不存在或被限流時顯示相同訊息', () => {
      const send = jasmine.createSpy();
      const component = setup(send);
      component.loginForm.controls.email.setValue('test@example.test');
      const messages = [
        of(undefined),
        throwError(() => ({ code: 'auth/user-not-found' })),
        throwError(() => ({ code: 'auth/too-many-requests' })),
      ].map((result) => {
        send.and.returnValue(result);
        component.resetPassword();
        expect(component.errorMessage).toBe('');
        expect(component.inProgress).toBeFalse();
        return component.resetMessage;
      });
      expect(messages[0]).toContain('若此電子郵件已有帳號');
      expect(new Set(messages).size).toBe(1);
    });

    it('連不上網路時提示重試', () => {
      const component = setup(jasmine.createSpy().and.returnValue(throwError(() => ({ code: 'auth/network-request-failed' }))));
      component.loginForm.controls.email.setValue('test@example.test');
      component.resetPassword();
      expect(component.resetMessage).toBe('');
      expect(component.errorMessage).toContain('無法連線');
    });
  });
});

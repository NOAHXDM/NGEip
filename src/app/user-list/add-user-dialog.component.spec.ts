import { TestBed } from '@angular/core/testing';
import { MatDialogRef } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { of, Subject, throwError } from 'rxjs';

import { UserService } from '../services/user.service';
import { AddUserDialogComponent } from './add-user-dialog.component';

describe('AddUserDialogComponent', () => {
  const email = 'new@example.com';
  let userService: jasmine.SpyObj<UserService>;
  let dialogRef: jasmine.SpyObj<MatDialogRef<AddUserDialogComponent>>;
  let snackBar: jasmine.SpyObj<MatSnackBar>;

  function setup() {
    userService = jasmine.createSpyObj<UserService>('UserService', ['createAccount', 'sendPasswordReset']);
    userService.createAccount.and.returnValue(of(undefined));
    userService.sendPasswordReset.and.returnValue(of(undefined));
    dialogRef = jasmine.createSpyObj<MatDialogRef<AddUserDialogComponent>>('MatDialogRef', ['close']);
    snackBar = jasmine.createSpyObj<MatSnackBar>('MatSnackBar', ['open']);
    TestBed.configureTestingModule({
      imports: [AddUserDialogComponent],
      providers: [
        provideNoopAnimations(),
        { provide: UserService, useValue: userService },
        { provide: MatDialogRef, useValue: dialogRef },
        { provide: MatSnackBar, useValue: snackBar },
      ],
    });
    const fixture = TestBed.createComponent(AddUserDialogComponent);
    fixture.detectChanges();
    const component = fixture.componentInstance;
    const text = () => {
      fixture.detectChanges();
      return (fixture.nativeElement as HTMLElement).textContent!;
    };
    return { component, text };
  }

  it('姓名與電子郵件必填且格式正確才送出', async () => {
    const { component } = setup();
    for (const value of [
      { name: '', email }, { name: '  ', email }, { name: '同'.repeat(51), email }, { name: '新同仁', email: 'invalid' },
    ]) {
      component.form.setValue(value);
      await component.create();
    }
    expect(userService.createAccount).not.toHaveBeenCalled();
  });

  it('建立成功後寄出設定密碼信並關閉；處理中不可重複送出或關閉', async () => {
    const { component } = setup();
    const created = new Subject<void>();
    userService.createAccount.and.returnValue(created);
    component.form.setValue({ name: '新同仁', email });
    const pending = component.create();
    await component.create();
    expect(userService.createAccount).toHaveBeenCalledOnceWith('新同仁', email);
    expect(userService.sendPasswordReset).not.toHaveBeenCalled();
    expect(dialogRef.disableClose).toBeTrue();

    created.next();
    await pending;
    expect(userService.sendPasswordReset).toHaveBeenCalledOnceWith(email);
    expect(snackBar.open.calls.mostRecent().args[0]).toContain('設定密碼信已寄出');
    expect(dialogRef.close).toHaveBeenCalled();
  });

  it('寄信失敗時說明帳號已建立與重寄方式，不再顯示表單', async () => {
    const { component, text } = setup();
    userService.sendPasswordReset.and.returnValue(throwError(() => ({ code: 'auth/network-request-failed' })));
    component.form.setValue({ name: '新同仁', email });
    await component.create();

    expect(text()).toContain('帳號已建立');
    expect(text()).toContain('請勿重複新增');
    expect(text()).toContain('忘記密碼');
    expect(text()).not.toContain('建立帳號');
    expect(dialogRef.close).not.toHaveBeenCalled();
  });

  it('建立被拒時顯示伺服器原因並保留輸入；結果不明時提醒先確認清單', async () => {
    const { component, text } = setup();
    component.form.setValue({ name: '新同仁', email });
    userService.createAccount.and.returnValue(
      throwError(() => ({ message: '已達使用者人數上限 [429]', details: { reason: 'USER_LIMIT_REACHED' } })),
    );
    await component.create();
    expect(component.errorMessage()).toBe('已達使用者人數上限');
    expect(text()).toContain('已達使用者人數上限');
    expect(component.form.value).toEqual({ name: '新同仁', email });
    expect(dialogRef.disableClose).toBeFalse();

    for (const error of [{ message: 'internal' }, { message: '處理失敗', details: { reason: 'INTERNAL' } }]) {
      userService.createAccount.and.returnValue(throwError(() => error));
      await component.create();
      expect(text()).toContain('請先查看同仁清單');
    }
    expect(userService.sendPasswordReset).not.toHaveBeenCalled();
  });
});

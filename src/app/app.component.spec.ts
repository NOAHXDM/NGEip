import { TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { Router } from '@angular/router';
import { of, Subject, throwError } from 'rxjs';

import { AppComponent } from './app.component';
import { UserService } from './services/user.service';

describe('AppComponent 無效帳號', () => {
  let access$: Subject<string>;
  let logout: jasmine.Spy;
  let router: jasmine.SpyObj<Router>;
  let dialog: jasmine.SpyObj<MatDialog>;
  let snackBar: jasmine.SpyObj<MatSnackBar>;

  beforeEach(() => {
    access$ = new Subject();
    logout = jasmine.createSpy('logout').and.returnValue(of(undefined));
    router = jasmine.createSpyObj<Router>('Router', ['navigateByUrl']);
    dialog = jasmine.createSpyObj<MatDialog>('MatDialog', ['closeAll']);
    snackBar = jasmine.createSpyObj<MatSnackBar>('MatSnackBar', ['open']);
    TestBed.configureTestingModule({
      imports: [AppComponent],
      providers: [
        { provide: UserService, useValue: { access$, logout } },
        { provide: Router, useValue: router },
        { provide: MatDialog, useValue: dialog },
        { provide: MatSnackBar, useValue: snackBar },
      ],
    }).overrideComponent(AppComponent, { set: { template: '' } });
    TestBed.createComponent(AppComponent);
  });

  it('在職或未登入時不處理', () => {
    access$.next('active');
    access$.next('signed-out');
    expect(logout).not.toHaveBeenCalled();
  });

  it('沒有在職同仁資料時登出、說明原因並回登入頁；下一個無效帳號同樣處理', () => {
    for (let attempt = 1; attempt <= 2; attempt++) {
      access$.next('denied');
      expect(logout).toHaveBeenCalledTimes(attempt);
      expect(dialog.closeAll).toHaveBeenCalledTimes(attempt);
      expect(snackBar.open).toHaveBeenCalledTimes(attempt);
      expect(router.navigateByUrl).toHaveBeenCalledTimes(attempt);
    }
    expect(snackBar.open.calls.mostRecent().args[0]).toContain('沒有在職同仁資料');
    expect(router.navigateByUrl).toHaveBeenCalledWith('/Login');
  });

  it('登出失敗仍回登入頁', () => {
    logout.and.returnValue(throwError(() => new Error('offline')));
    access$.next('denied');
    expect(router.navigateByUrl).toHaveBeenCalledOnceWith('/Login');
  });
});

import { TestBed } from '@angular/core/testing';
import { Auth } from '@angular/fire/auth';
import { ActivatedRouteSnapshot, CanActivateFn, RedirectCommand, RouterStateSnapshot } from '@angular/router';
import { BehaviorSubject, firstValueFrom, Observable } from 'rxjs';

import { UserService } from '../services/user.service';
import { authGuard, noAuthGuard } from './auth.guard';

describe('登入路由守衛', () => {
  let access$: BehaviorSubject<string>;

  function run(guard: CanActivateFn, user: object | null, access: string) {
    access$ = new BehaviorSubject(access);
    TestBed.configureTestingModule({
      providers: [
        {
          provide: Auth,
          useValue: { onAuthStateChanged: (next: (value: object | null) => void) => { next(user); return () => {}; } },
        },
        { provide: UserService, useValue: { access$ } },
      ],
    });
    const result = TestBed.runInInjectionContext(() =>
      guard({} as ActivatedRouteSnapshot, {} as RouterStateSnapshot),
    ) as Observable<true | RedirectCommand>;
    return firstValueFrom(result).then((value) => (value === true ? true : value.redirectTo.toString()));
  }

  it('主版面只允許在職同仁，其他人回登入頁', async () => {
    expect(await run(authGuard, { uid: 'a' }, 'active')).toBeTrue();
    TestBed.resetTestingModule();
    expect(await run(authGuard, { uid: 'a' }, 'denied')).toBe('/Login');
    TestBed.resetTestingModule();
    expect(await run(authGuard, null, 'signed-out')).toBe('/Login');
  });

  it('登入頁只轉走在職同仁，無效帳號留在登入頁，不互相重導', async () => {
    expect(await run(noAuthGuard, { uid: 'a' }, 'active')).toBe('/');
    TestBed.resetTestingModule();
    expect(await run(noAuthGuard, { uid: 'a' }, 'denied')).toBeTrue();
    TestBed.resetTestingModule();
    expect(await run(noAuthGuard, null, 'signed-out')).toBeTrue();
  });

  it('剛登入時忽略上一個未登入狀態，等到帳號狀態確定', async () => {
    const result = run(authGuard, { uid: 'a' }, 'signed-out');
    access$.next('active');
    expect(await result).toBeTrue();
  });
});

import { inject } from '@angular/core';
import { Auth, authState } from '@angular/fire/auth';
import { CanActivateFn, RedirectCommand, Router } from '@angular/router';
import { filter, map, Observable, of, switchMap } from 'rxjs';

import { UserService } from '../services/user.service';

function hasActiveSession(): Observable<boolean> {
  const userService = inject(UserService);
  return authState(inject(Auth)).pipe(
    switchMap((user) =>
      user
        ? userService.access$.pipe(
            filter((access) => access !== 'signed-out'),
            map((access) => access === 'active')
          )
        : of(false)
    )
  );
}

export const authGuard: CanActivateFn = () => {
  const loginUrl = inject(Router).parseUrl('/Login');
  return hasActiveSession().pipe(map((active) => active || new RedirectCommand(loginUrl)));
};

export const noAuthGuard: CanActivateFn = () => {
  const homeUrl = inject(Router).parseUrl('/');
  return hasActiveSession().pipe(map((active) => (active ? new RedirectCommand(homeUrl) : true)));
};

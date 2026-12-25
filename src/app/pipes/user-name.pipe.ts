import { Pipe, PipeTransform } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ReplaySubject } from 'rxjs';

import { UserService } from '../services/user.service';

@Pipe({
  name: 'userName',
  standalone: true,
  pure: false,
})
export class UserNamePipe implements PipeTransform {
  readonly latestMapping$ = new ReplaySubject<boolean>(1);
  private namesByUid: ReadonlyMap<string, string> = new Map();

  constructor(private userService: UserService) {
    this.userService.namesByUid$.pipe(takeUntilDestroyed()).subscribe({
      next: (namesByUid) => {
        this.namesByUid = namesByUid;
        this.latestMapping$.next(true);
      },
    });
  }

  transform(value: string): string {
    return this.namesByUid.get(value) || '-';
  }
}

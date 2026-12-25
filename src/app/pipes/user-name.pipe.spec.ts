import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { BehaviorSubject } from 'rxjs';

import { UserService } from '../services/user.service';
import { UserNamePipe } from './user-name.pipe';

@Component({
  imports: [UserNamePipe],
  template: `{{ 'u1' | userName }},{{ 'missing' | userName }}`,
})
class HostComponent {}

describe('UserNamePipe', () => {
  const namesByUid$ = new BehaviorSubject<ReadonlyMap<string, string>>(new Map());

  beforeEach(() => {
    namesByUid$.next(new Map([['u1', '甲']]));
    TestBed.configureTestingModule({
      providers: [UserNamePipe, { provide: UserService, useValue: { namesByUid$ } }],
    });
  });

  it('姓名更新後畫面同步更新，查無使用者顯示「-」', () => {
    const fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toBe('甲,-');

    namesByUid$.next(new Map([['u1', '乙']]));
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toBe('乙,-');
  });

  it('latestMapping$ 通知當下已可查到新姓名', () => {
    const pipe = TestBed.inject(UserNamePipe);
    const namesWhenNotified: string[] = [];
    pipe.latestMapping$.subscribe(() => namesWhenNotified.push(pipe.transform('u1')));

    namesByUid$.next(new Map([['u1', '乙']]));

    expect(namesWhenNotified).toEqual(['甲', '乙']);
  });
});

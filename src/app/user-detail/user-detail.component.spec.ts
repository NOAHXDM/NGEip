import { TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { Timestamp } from 'firebase/firestore';
import { BehaviorSubject, of } from 'rxjs';

import { User, UserService } from '../services/user.service';
import { UserDetailComponent } from './user-detail.component';

describe('UserDetailComponent 推薦人標示（v14）', () => {
  const users = [
    { uid: 'me', name: '王小明' },
    { uid: 'c', name: '張雅婷', exitDate: Timestamp.fromDate(new Date('2026-06-30')) },
    { uid: 'b', name: '林志豪' },
  ] as User[];

  async function render(user: Partial<User>) {
    const list$ = new BehaviorSubject(users);
    await TestBed.configureTestingModule({
      imports: [UserDetailComponent],
      providers: [
        { provide: MAT_DIALOG_DATA, useValue: { startDate: null, ...user } },
        { provide: MatDialogRef, useValue: { close: () => undefined } },
        { provide: UserService, useValue: { list$, isAdmin$: of(false) } },
      ],
    }).compileComponents();
    const fixture = TestBed.createComponent(UserDetailComponent);
    fixture.detectChanges();
    return { el: fixture.nativeElement as HTMLElement, fixture, list$ };
  }

  it('標示（我）與（已離職），以頓號分隔', async () => {
    const { el } = await render({ uid: 'a', name: '陳怡君', remoteWorkRecommender: ['me', 'c', 'b'] });
    const dd = el.querySelector('dd.recommenders')!;
    expect(dd.textContent?.replace(/\s/g, '')).toBe('王小明（我）、張雅婷（已離職）、林志豪');
    expect(dd.querySelector('.self')?.textContent).toBe('王小明（我）');
    expect(dd.querySelector('.resigned')?.textContent).toBe('張雅婷（已離職）');
  });

  it('沒有推薦人（含缺欄位的舊資料）顯示未設定推薦人', async () => {
    const { el } = await render({ uid: 'a', name: '陳怡君' });
    expect(el.querySelector('dd.recommenders')?.textContent?.trim()).toBe('未設定推薦人');
  });
});

import { TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MatSort } from '@angular/material/sort';
import { BehaviorSubject, of } from 'rxjs';
import { User, UserService } from '../../services/user.service';
import { SubsidyApplication, SubsidyService } from '../../services/subsidy.service';
import { SubsidyListComponent } from './subsidy-list.component';

describe('Subsidy applicant sorting', () => {
  it('sorts names instead of IDs and reacts to loaded/renamed users in all four tabs', () => {
    const users$ = new BehaviorSubject<User[]>([]);
    const records = [
      { userId: 'a-id', applicationDate: 2 },
      { userId: 'z-id', applicationDate: 1 },
    ] as unknown as SubsidyApplication[];
    TestBed.configureTestingModule({ providers: [
      { provide: UserService, useValue: { list$: users$, currentUser$: of(null), isAdmin$: of(true) } },
      { provide: SubsidyService, useValue: {
        typeList: [], getCurrentMonthApplications: () => of(records),
        getMyApplications: () => of(records), getPendingApplications: () => of(records),
        getOutstandingLaptopApplications: () => of(records),
      } },
      { provide: MatDialog, useValue: {} }, { provide: MatSnackBar, useValue: {} },
    ] });
    const component = TestBed.runInInjectionContext(() => new SubsidyListComponent());
    component.loadAllApplications();
    component.loadMyApplications('a-id');
    component.loadPendingApplications();
    component.loadOutstandingLaptopApplications();
    const sources = [component.allApplicationsList$!, component.myApplicationsList$!,
      component.pendingApplicationsList$!, component.outstandingLaptopApplicationsList$!];
    const latest: any[] = [];
    const subscriptions = sources.map((source, index) => source.subscribe(value => latest[index] = value));
    const names = [{ uid: 'a-id', name: 'Zoe' }, { uid: 'z-id', name: 'Amy' }] as User[];
    users$.next(names);
    const ids = (source: any, active: string, direction: string) => source.sortData([...source.data], { active, direction } as MatSort).map((row: SubsidyApplication) => row.userId);
    for (const source of latest) {
      expect(ids(source, 'userId', 'asc')).toEqual(['z-id', 'a-id']);
      expect(ids(source, 'userId', 'desc')).toEqual(['a-id', 'z-id']);
      expect(ids(source, 'applicationDate', 'asc')).toEqual(['z-id', 'a-id']);
      expect(ids(source, 'userId', '')).toEqual(['a-id', 'z-id']);
    }
    users$.next([{ ...names[0], name: 'Aaron' }, names[1]]);
    for (const source of latest) expect(ids(source, 'userId', 'asc')).toEqual(['a-id', 'z-id']);
    users$.next([{ ...names[0], name: undefined } as unknown as User]);
    for (const source of latest) expect(() => ids(source, 'userId', 'asc')).not.toThrow();
    subscriptions.forEach(subscription => subscription.unsubscribe());
  });
});

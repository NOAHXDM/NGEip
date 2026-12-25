import { TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { BehaviorSubject, of } from 'rxjs';

import { SubsidyService } from '../../services/subsidy.service';
import { UserService } from '../../services/user.service';
import { SubsidyListComponent } from './subsidy-list.component';

describe('補助清單訂閱生命週期', () => {
  it('離開頁面後不再訂閱登入者與管理員狀態', () => {
    const currentUser$ = new BehaviorSubject({ uid: 'u1' });
    const isAdmin$ = new BehaviorSubject(true);
    const service = {
      typeList: [],
      getCurrentMonthApplications: () => of([]),
      getMyApplications: jasmine.createSpy().and.returnValue(of([])),
      getPendingApplications: jasmine.createSpy().and.returnValue(of([])),
    };
    TestBed.configureTestingModule({
      imports: [SubsidyListComponent],
      providers: [
        { provide: UserService, useValue: { list$: of([]), currentUser$, isAdmin$ } },
        { provide: SubsidyService, useValue: service },
        { provide: MatDialog, useValue: {} },
        { provide: MatSnackBar, useValue: {} },
      ],
    }).overrideComponent(SubsidyListComponent, { set: { template: '', imports: [] } });
    const fixture = TestBed.createComponent(SubsidyListComponent);
    fixture.detectChanges();
    expect(service.getMyApplications).toHaveBeenCalledOnceWith('u1');
    expect(service.getPendingApplications).toHaveBeenCalledTimes(1);

    fixture.destroy();

    expect(currentUser$.observed).toBeFalse();
    expect(isAdmin$.observed).toBeFalse();
  });
});

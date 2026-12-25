import { TestBed } from '@angular/core/testing';
import { BehaviorSubject, of } from 'rxjs';

import { UserService } from '../../../services/user.service';
import { UserAttributeSnapshot } from '../../models/evaluation.models';
import { EvaluationCycleService } from '../../services/evaluation-cycle.service';
import { UserAttributeSnapshotService } from '../../services/user-attribute-snapshot.service';
import { AttributeReportComponent } from './attribute-report.component';

describe('AttributeReportComponent 訂閱生命週期', () => {
  it('離開頁面後不再訂閱快照', () => {
    const snapshots$ = new BehaviorSubject([{ cycleId: 'c1' } as UserAttributeSnapshot]);
    TestBed.configureTestingModule({
      imports: [AttributeReportComponent],
      providers: [
        { provide: UserAttributeSnapshotService, useValue: { getMySnapshots: () => snapshots$ } },
        { provide: EvaluationCycleService, useValue: { getCycles: () => of([]) } },
        { provide: UserService, useValue: { currentUser$: of(null) } },
      ],
    }).overrideComponent(AttributeReportComponent, { set: { template: '', imports: [] } });
    const fixture = TestBed.createComponent(AttributeReportComponent);
    fixture.detectChanges();
    expect(snapshots$.observed).toBeTrue();
    expect(fixture.componentInstance.currentSnapshot()?.cycleId).toBe('c1');

    fixture.destroy();

    expect(snapshots$.observed).toBeFalse();
  });
});

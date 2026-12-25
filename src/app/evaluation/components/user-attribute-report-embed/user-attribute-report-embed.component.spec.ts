import { TestBed } from '@angular/core/testing';
import { BehaviorSubject, of } from 'rxjs';

import { UserAttributeSnapshot } from '../../models/evaluation.models';
import { EvaluationCycleService } from '../../services/evaluation-cycle.service';
import { UserAttributeSnapshotService } from '../../services/user-attribute-snapshot.service';
import { UserAttributeReportEmbedComponent } from './user-attribute-report-embed.component';

describe('UserAttributeReportEmbedComponent 訂閱生命週期', () => {
  const snapshotOf = (cycleId: string) => ({ cycleId }) as UserAttributeSnapshot;
  let snapshots$: BehaviorSubject<UserAttributeSnapshot[]>;

  beforeEach(() => {
    snapshots$ = new BehaviorSubject([snapshotOf('c1')]);
    TestBed.configureTestingModule({
      imports: [UserAttributeReportEmbedComponent],
      providers: [
        { provide: UserAttributeSnapshotService, useValue: { getSnapshotsByUserId: () => snapshots$ } },
        { provide: EvaluationCycleService, useValue: { getCycles: () => of([]) } },
      ],
    }).overrideComponent(UserAttributeReportEmbedComponent, { set: { template: '', imports: [] } });
  });

  function openReport() {
    const fixture = TestBed.createComponent(UserAttributeReportEmbedComponent);
    fixture.componentRef.setInput('userId', 'u1');
    fixture.detectChanges();
    return fixture;
  }

  it('關閉報告後不再訂閱快照', () => {
    const fixture = openReport();
    expect(snapshots$.observed).toBeTrue();

    fixture.destroy();

    expect(snapshots$.observed).toBeFalse();
  });

  it('關閉後重新開啟同一人，顯示最新快照並持續接收更新', () => {
    openReport().destroy();
    snapshots$.next([snapshotOf('c2')]);

    const { componentInstance } = openReport();
    expect(componentInstance.isLoading()).toBeFalse();
    expect(componentInstance.currentSnapshot()?.cycleId).toBe('c2');

    snapshots$.next([snapshotOf('c3'), snapshotOf('c2')]);
    expect(componentInstance.allSnapshots().length).toBe(2);
  });
});

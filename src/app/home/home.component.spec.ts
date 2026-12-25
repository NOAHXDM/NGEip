import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { provideRouter } from '@angular/router';
import { Observable, of } from 'rxjs';

import { AttendanceListComponent } from '../attendance/attendance-list/attendance-list.component';
import { OpsDutyPanelComponent } from '../ops-duty/ops-duty-panel.component';
import { AttendanceService } from '../services/attendance.service';
import { AttendanceStatsService } from '../services/attendance-stats.service';
import { ClientPreferencesService } from '../services/client-preferences.service';
import { SystemConfigService } from '../services/system-config.service';
import { TimezoneService } from '../services/timezone.service';
import { UserService } from '../services/user.service';
import { HomeComponent } from './home.component';

const openNewAttendanceDialog = jasmine.createSpy('openNewAttendanceDialog');

@Component({ selector: 'app-attendance-list', template: '' })
class AttendanceListStubComponent {
  readonly openNewAttendanceDialog = openNewAttendanceDialog;
}

@Component({ selector: 'app-ops-duty-panel', template: '' })
class OpsDutyPanelStubComponent {}

describe('HomeComponent 月統計分頁延後載入', () => {
  let fixture: ComponentFixture<HomeComponent>;
  let element: HTMLElement;
  let statsCreations: number;
  let monthlyQuerySubscriptions: number;
  let monthlyQueryUnsubscriptions: number;

  const statsElement = () => element.querySelector('app-attendance-stats');

  async function openTab(label: string) {
    const tab = Array.from(
      element.querySelectorAll<HTMLElement>('[role="tab"]'),
    ).find((candidate) => candidate.textContent?.trim() === label);
    tab!.click();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  beforeEach(async () => {
    openNewAttendanceDialog.calls.reset();
    statsCreations = 0;
    monthlyQuerySubscriptions = 0;
    monthlyQueryUnsubscriptions = 0;
    const monthlyQuery$ = new Observable<{ stats: [] }>((subscriber) => {
      monthlyQuerySubscriptions++;
      subscriber.next({ stats: [] });
      return () => monthlyQueryUnsubscriptions++;
    });

    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: UserService, useValue: { currentUser$: of(undefined), list$: of([]), namesByUid$: of(new Map()), isAdmin$: of(false) } },
        { provide: AttendanceService, useValue: { typeList: [] } },
        {
          provide: AttendanceStatsService,
          useValue: { getAllMonthsFromYear: () => [], getAttendanceStatsTemporary: () => monthlyQuery$ },
        },
        {
          provide: ClientPreferencesService,
          useValue: {
            getPreference: () => {
              statsCreations++;
              return 'CURRENT';
            },
            setPreference: () => undefined,
          },
        },
        { provide: SystemConfigService, useValue: { license$: of({ initialSettlementYear: 2026 }) } },
        { provide: TimezoneService, useValue: {} },
        { provide: MatSnackBar, useValue: {} },
        { provide: MatDialog, useValue: {} },
      ],
    });
    TestBed.overrideComponent(HomeComponent, {
      remove: { imports: [AttendanceListComponent, OpsDutyPanelComponent] },
      add: { imports: [AttendanceListStubComponent, OpsDutyPanelStubComponent] },
    });

    fixture = TestBed.createComponent(HomeComponent);
    element = fixture.nativeElement;
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  });

  it('未點開月統計時不建立元件、不訂閱整月出勤，新增申請仍可用', () => {
    expect(statsCreations).toBe(0);
    expect(monthlyQuerySubscriptions).toBe(0);

    element.querySelector<HTMLButtonElement>('.new-request')!.click();

    expect(openNewAttendanceDialog).toHaveBeenCalledTimes(1);
  });

  it('第一次點開月統計才訂閱一次，切走再切回沿用同一元件與訂閱', async () => {
    expect(monthlyQuerySubscriptions).toBe(0);

    await openTab('月統計');
    const firstOpened = statsElement();
    expect(firstOpened).not.toBeNull();
    expect(statsCreations).toBe(1);
    expect(monthlyQuerySubscriptions).toBe(1);

    await openTab('申請紀錄');
    await openTab('月統計');

    expect(statsElement()).toBe(firstOpened);
    expect(statsCreations).toBe(1);
    expect(monthlyQuerySubscriptions).toBe(1);
    expect(monthlyQueryUnsubscriptions).toBe(0);
  });
});

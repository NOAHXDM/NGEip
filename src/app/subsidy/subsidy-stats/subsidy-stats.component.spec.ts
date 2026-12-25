import { HarnessLoader } from '@angular/cdk/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MatSelectHarness } from '@angular/material/select/testing';
import { MatTabGroupHarness } from '@angular/material/tabs/testing';
import { NEVER, Observable, defer, of } from 'rxjs';

import {
  SubsidyStatsService,
  SystemMealStats,
  SystemSubsidySummary,
} from '../../services/subsidy-stats.service';
import { UserService } from '../../services/user.service';
import { SubsidyStatsComponent } from './subsidy-stats.component';

describe('SubsidyStatsComponent 系統統計分頁', () => {
  const currentYear = new Date().getFullYear();
  const previousYear = currentYear - 1;

  let fixture: ComponentFixture<SubsidyStatsComponent>;
  let loader: HarnessLoader;
  let subsidyReads: number[];
  let mealReads: number[];
  let mealResult: Observable<SystemMealStats[]>;

  beforeEach(() => {
    subsidyReads = [];
    mealReads = [];
    mealResult = of([]);
    TestBed.configureTestingModule({
      imports: [SubsidyStatsComponent],
      providers: [
        { provide: UserService, useValue: { currentUser$: of(null) } },
        {
          provide: SubsidyStatsService,
          useValue: {
            getSystemAllSubsidyStats: (year: number) =>
              defer(() => {
                subsidyReads.push(year);
                return of<SystemSubsidySummary>({
                  year,
                  totalAmount: 0,
                  totalCount: 0,
                  totalUsers: 0,
                  byType: [],
                });
              }),
            getSystemMealStatsByYear: (year: number) =>
              defer(() => {
                mealReads.push(year);
                return mealResult;
              }),
          },
        },
      ],
    });
    fixture = TestBed.createComponent(SubsidyStatsComponent);
    loader = TestbedHarnessEnvironment.loader(fixture);
  });

  async function openTab(label: string) {
    const tabs = await loader.getHarness(MatTabGroupHarness);
    await tabs.selectTab({ label });
  }

  async function selectYear(year: number) {
    const select = await loader.getHarness(MatSelectHarness);
    await select.open();
    await select.clickOptions({ text: `${year} 年` });
  }

  function expectReads(years: number[]) {
    expect(subsidyReads).toEqual(years);
    expect(mealReads).toEqual(years);
  }

  it('未點開時不查詢，點開後各查一次，切回時不重查', async () => {
    await openTab('我的統計');
    expectReads([]);

    await openTab('系統統計');
    expectReads([currentYear]);

    await openTab('我的統計');
    await openTab('系統統計');
    expectReads([currentYear]);
  });

  it('未點開時切換年度不查詢，點開後只查最新選擇的年度', async () => {
    await selectYear(previousYear);
    expectReads([]);

    await openTab('系統統計');
    expectReads([previousYear]);
  });

  it('已點開後切換年度會重新查詢', async () => {
    await openTab('系統統計');
    await selectYear(previousYear);

    expectReads([currentYear, previousYear]);
  });

  it('餐費尚未載入時顯示載入中', async () => {
    mealResult = NEVER;
    await openTab('系統統計');

    const status = fixture.nativeElement.querySelector('.mat-mdc-tab-body-active [role="status"]');
    expect(status?.textContent).toContain('載入中');
  });
});

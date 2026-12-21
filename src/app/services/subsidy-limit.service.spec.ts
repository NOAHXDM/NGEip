import { TestBed } from '@angular/core/testing';
import { Firestore, Timestamp } from '@angular/fire/firestore';
import { of } from 'rxjs';
import {
  calculateTrainingAiSharedQuota,
  getSubsidyLimitPolicy,
  SUBSIDY_LIMIT_POLICIES,
  SubsidyLimitService,
  UserSubsidyLimitStatus,
} from './subsidy-limit.service';
import { SubsidyStatsService } from './subsidy-stats.service';
import { SubsidyApplication, SubsidyType } from './subsidy.service';

const BEFORE_2027 = new Date(2026, 11, 31, 23, 59, 59, 999);
const FROM_2027 = new Date(2027, 0, 1, 0, 0, 0, 0);

function healthCheckApplication(date: Date, approvedAmount: number): SubsidyApplication {
  return {
    applicationDate: Timestamp.fromDate(date),
    approvedAmount,
  } as SubsidyApplication;
}

describe('Subsidy limit policy by effective date', () => {
  it('keeps the old limits until 2026-12-31 23:59:59.999', () => {
    expect(getSubsidyLimitPolicy(BEFORE_2027)).toEqual(
      jasmine.objectContaining({
        trainingAiSharedLimit: 24000,
        healthCheckYearlyIncrement: 6000,
        healthCheckMaxAvailable: 12000,
      })
    );
  });

  it('lists policies in ascending effective date order', () => {
    const times = SUBSIDY_LIMIT_POLICIES.map((policy) => policy.effectiveFrom.getTime());
    expect(times).toEqual([...times].sort((a, b) => a - b));
  });

  it('switches to the 2027 limits at 2027-01-01 00:00 local time', () => {
    expect(getSubsidyLimitPolicy(FROM_2027)).toEqual(
      jasmine.objectContaining({
        trainingAiSharedLimit: 48000,
        healthCheckYearlyIncrement: 7500,
        healthCheckMaxAvailable: 15000,
      })
    );
  });
});

describe('Health check balance (bucket model)', () => {
  let service: SubsidyLimitService;
  const startDate = new Date(2020, 2, 1);

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        SubsidyLimitService,
        { provide: SubsidyStatsService, useValue: {} },
        { provide: Firestore, useValue: {} },
      ],
    });
    service = TestBed.inject(SubsidyLimitService);
  });

  it('caps an unused balance at 12,000 under the old policy', () => {
    expect(service.calculateHealthCheckBalance(startDate, [], 6000, 12000, BEFORE_2027)).toBe(12000);
  });

  it('recomputes all years with the 2027 policy, raising an unused balance to 15,000', () => {
    expect(service.calculateHealthCheckBalance(startDate, [], 7500, 15000, FROM_2027)).toBe(15000);
  });

  it('recomputes past usage with the 2027 policy', () => {
    const applications = [healthCheckApplication(new Date(2026, 5, 1), 12000)];

    expect(service.calculateHealthCheckBalance(startDate, applications, 6000, 12000, BEFORE_2027)).toBe(0);
    expect(service.calculateHealthCheckBalance(startDate, applications, 7500, 15000, FROM_2027)).toBe(3000);
  });

  it('adds 7,500 on the first anniversary after 2027 for a fully used bucket', () => {
    const applications = [healthCheckApplication(new Date(2026, 5, 1), 15000)];

    expect(service.calculateHealthCheckBalance(startDate, applications, 7500, 15000, FROM_2027)).toBe(0);
    expect(
      service.calculateHealthCheckBalance(startDate, applications, 7500, 15000, new Date(2027, 2, 1))
    ).toBe(7500);
  });

  it('gives no balance before the first anniversary', () => {
    expect(
      service.calculateHealthCheckBalance(new Date(2026, 5, 1), [], 7500, 15000, FROM_2027)
    ).toBe(0);
  });
});

describe('Training + AI Tool shared quota', () => {
  it('uses one 24,000 pool for both subsidy types', () => {
    const quota = calculateTrainingAiSharedQuota(4000, 8000, 24000);

    expect(quota).toEqual({
      totalLimit: 24000,
      usedAmount: 12000,
      availableAmount: 12000,
      trainingUsedAmount: 4000,
      aiToolUsedAmount: 8000,
    });
  });

  it('allows AI Tool to consume more than the removed 10,000 sublimit', () => {
    const quota = calculateTrainingAiSharedQuota(0, 20000, 24000);

    expect(quota.usedAmount).toBe(20000);
    expect(quota.availableAmount).toBe(4000);
  });

  it('allows Training to consume the remaining amount after AI Tool usage', () => {
    const quota = calculateTrainingAiSharedQuota(14000, 10000, 24000);

    expect(quota.usedAmount).toBe(24000);
    expect(quota.availableAmount).toBe(0);
  });

  it('clamps the available amount to zero when approved usage exceeds the pool', () => {
    const quota = calculateTrainingAiSharedQuota(18000, 8000, 24000);

    expect(quota.usedAmount).toBe(26000);
    expect(quota.availableAmount).toBe(0);
  });

  it('uses a 48,000 pool under the 2027 policy, keeping approved usage', () => {
    const quota = calculateTrainingAiSharedQuota(14000, 10000, 48000);

    expect(quota.totalLimit).toBe(48000);
    expect(quota.usedAmount).toBe(24000);
    expect(quota.availableAmount).toBe(24000);
  });
});

describe('SubsidyLimitService.getUserSubsidyLimitStatus', () => {
  function loadStatus(
    now: Date,
    healthCheckApplications: SubsidyApplication[] = []
  ): Promise<UserSubsidyLimitStatus> {
    const statsService = {
      getUserAllSubsidyStats: () =>
        of({
          userId: 'user-1',
          totalAmount: 12000,
          totalCount: 2,
          byType: [
            { type: SubsidyType.Laptop, totalAmount: 0, count: 0, applications: [] },
            { type: SubsidyType.HealthCheck, totalAmount: 0, count: 0, applications: [] },
            { type: SubsidyType.Training, totalAmount: 4000, count: 1, applications: [] },
            { type: SubsidyType.AITool, totalAmount: 8000, count: 1, applications: [] },
            { type: SubsidyType.Travel, totalAmount: 0, count: 0, applications: [] },
          ],
        }),
      // getUserSubsidyLimitStatus 只透過此方法查詢跨年度健檢資料。
      getUserSubsidyStatsByType: () =>
        of({
          type: SubsidyType.HealthCheck,
          totalAmount: 0,
          count: healthCheckApplications.length,
          applications: healthCheckApplications,
        }),
    };

    TestBed.configureTestingModule({
      providers: [
        SubsidyLimitService,
        { provide: SubsidyStatsService, useValue: statsService },
        { provide: Firestore, useValue: {} },
      ],
    });

    const service = TestBed.inject(SubsidyLimitService);
    spyOn(service, 'getUserLaptopInstallmentStatus').and.returnValue(
      of({
        totalReceivedAmount: 0,
        totalReceivedCount: 0,
        hasOngoingApplication: false,
        ongoingApplicationInfo: null,
      })
    );

    jasmine.clock().mockDate(now);
    return new Promise((resolve) =>
      service
        .getUserSubsidyLimitStatus('user-1', Timestamp.fromDate(new Date(2020, 2, 1)))
        .subscribe(resolve)
    );
  }

  beforeEach(() => jasmine.clock().install());
  afterEach(() => jasmine.clock().uninstall());

  it('returns one combined card instead of a separate AI Tool card', async () => {
    const status = await loadStatus(BEFORE_2027);
    const sharedCard = status.subsidies.find(
      (subsidy) => subsidy.type === SubsidyType.Training
    );

    expect(sharedCard?.displayName).toBe('Training + AI Tool');
    expect(sharedCard?.usedAmount).toBe(12000);
    expect(sharedCard?.availableAmount).toBe(12000);
    expect(
      status.subsidies.some((subsidy) => subsidy.type === SubsidyType.AITool)
    ).toBeFalse();
  });

  it('keeps 24,000 / 6,000 / 12,000 on 2026-12-31', async () => {
    const status = await loadStatus(BEFORE_2027);
    const training = status.subsidies.find((s) => s.type === SubsidyType.Training);
    const healthCheck = status.subsidies.find((s) => s.type === SubsidyType.HealthCheck);

    expect(training?.totalLimit).toBe(24000);
    expect(training?.note).toContain('24,000');
    expect(healthCheck?.annualLimit).toBe(6000);
    expect(healthCheck?.totalLimit).toBe(12000);
    expect(healthCheck?.availableAmount).toBe(12000);
  });

  it('applies 48,000 / 7,500 / 15,000 from 2027-01-01 and keeps used amounts', async () => {
    const status = await loadStatus(FROM_2027);
    const training = status.subsidies.find((s) => s.type === SubsidyType.Training);
    const healthCheck = status.subsidies.find((s) => s.type === SubsidyType.HealthCheck);

    expect(training?.totalLimit).toBe(48000);
    expect(training?.usedAmount).toBe(12000);
    expect(training?.availableAmount).toBe(36000);
    expect(training?.note).toContain('48,000');
    expect(healthCheck?.annualLimit).toBe(7500);
    expect(healthCheck?.totalLimit).toBe(15000);
    expect(healthCheck?.availableAmount).toBe(15000);
  });

  it('leaves no health check balance on 2026-12-31 after 12,000 was approved', async () => {
    const applications = [healthCheckApplication(new Date(2026, 5, 1), 12000)];
    const status = await loadStatus(BEFORE_2027, applications);
    const healthCheck = status.subsidies.find((s) => s.type === SubsidyType.HealthCheck);

    expect(healthCheck?.availableAmount).toBe(0);
    expect(healthCheck?.eligible).toBeFalse();
  });

  it('recomputes the health check balance with the 2027 policy', async () => {
    const applications = [healthCheckApplication(new Date(2026, 5, 1), 12000)];
    const status = await loadStatus(FROM_2027, applications);
    const healthCheck = status.subsidies.find((s) => s.type === SubsidyType.HealthCheck);

    expect(healthCheck?.availableAmount).toBe(3000);
    expect(healthCheck?.usedAmount).toBe(12000);
    expect(healthCheck?.eligible).toBeTrue();
  });
});

import { TestBed } from '@angular/core/testing';
import { deleteApp, FirebaseApp, initializeApp } from '@angular/fire/app';
import { Firestore, getFirestore, terminate } from '@angular/fire/firestore';
import { firstValueFrom } from 'rxjs';

import { SubsidyStatsService } from './subsidy-stats.service';

describe('SubsidyStatsService 年度餐費統計', () => {
  let app: FirebaseApp;

  afterEach(() => deleteApp(app));

  it('呼叫方法時不送出查詢，訂閱時才送出', async () => {
    app = initializeApp({ projectId: 'demo-subsidy-stats' }, 'subsidy-stats-spec');
    const terminatedFirestore = getFirestore(app);
    await terminate(terminatedFirestore);
    TestBed.configureTestingModule({
      providers: [{ provide: Firestore, useValue: terminatedFirestore }],
    });
    const service = TestBed.inject(SubsidyStatsService);

    const stats$ = service.getSystemMealStatsByYear(2026);

    await expectAsync(firstValueFrom(stats$)).toBeRejectedWithError(/terminated/);
  });
});

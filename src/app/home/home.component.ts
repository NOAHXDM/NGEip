import { AsyncPipe } from '@angular/common';
import { Component, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { MatTabsModule } from '@angular/material/tabs';
import { MatIconModule } from '@angular/material/icon';
import { MatButtonModule } from '@angular/material/button';
import { combineLatest, map } from 'rxjs';
import { AttendanceListComponent } from '../attendance/attendance-list/attendance-list.component';
import { AttendanceStatsComponent } from '../attendance/attendance-stats/attendance-stats.component';
import { UserService } from '../services/user.service';
import { UserCardEasyComponent } from '../user-card-easy/user-card-easy.component';
import { OpsDutyPanelComponent } from '../ops-duty/ops-duty-panel.component';
import { pickDailyColleagues } from './colleague-sample.util';

/** 桌面側欄顯示的同仁數（設計稿 home-v10） */
export const HOME_COLLEAGUE_COUNT = 4;
@Component({
  selector: 'app-home',
  standalone: true,
  imports: [
    AsyncPipe,
    RouterLink,
    MatTabsModule,
    MatButtonModule,
    MatIconModule,
    AttendanceListComponent,
    AttendanceStatsComponent,
    UserCardEasyComponent,
    OpsDutyPanelComponent,
  ],
  templateUrl: './home.component.html',
  styleUrl: './home.component.scss',
})
export class HomeComponent {
  /** 每日輪替的同仁樣本：排除自己與離職者，同一天內穩定不跳動 */
  readonly colleagues$;
  readonly selectedTab = signal(0);
  constructor(userService: UserService) {
    this.colleagues$ = combineLatest([
      userService.currentUser$,
      userService.list$,
    ]).pipe(
      map(([currentUser, users]) =>
        pickDailyColleagues(users, currentUser?.uid, HOME_COLLEAGUE_COUNT),
      ),
    );
  }
}

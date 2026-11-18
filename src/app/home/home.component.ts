import { AsyncPipe } from '@angular/common';
import { Component, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { MatTabsModule } from '@angular/material/tabs';
import { MatIconModule } from '@angular/material/icon';
import { MatButtonModule } from '@angular/material/button';
import { map } from 'rxjs';
import { AttendanceListComponent } from '../attendance/attendance-list/attendance-list.component';
import { AttendanceStatsComponent } from '../attendance/attendance-stats/attendance-stats.component';
import { UserService } from '../services/user.service';
import { UserCardEasyComponent } from '../user-card-easy/user-card-easy.component';
import { OpsDutyPanelComponent } from '../ops-duty/ops-duty-panel.component';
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
  readonly userList$;
  readonly selectedTab = signal(0);
  constructor(userService: UserService) {
    this.userList$ = userService.list$.pipe(
      map((users) => users.filter((user) => !user.exitDate)),
    );
  }
}

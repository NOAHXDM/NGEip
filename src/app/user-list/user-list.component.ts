import { MatSelectModule } from '@angular/material/select';
import { MatFormFieldModule } from '@angular/material/form-field';
import { AsyncPipe } from '@angular/common';
import { Component, inject, ViewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatTableDataSource, MatTableModule } from '@angular/material/table';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatChipsModule } from '@angular/material/chips';
import { MatDialogModule, MatDialog } from '@angular/material/dialog';
import { MatSort, MatSortModule } from '@angular/material/sort';

import { UserNamePipe } from '../pipes/user-name.pipe';
import { FirestoreTimestampPipe } from '../pipes/firestore-timestamp.pipe';
import {
  telegramProfileUrl,
  User,
  UserService,
} from '../services/user.service';
import { UserDetailComponent } from '../user-detail/user-detail.component';
import { UserProfileComponent } from '../user-profile/user-profile.component';
import { LineThroughDirective } from '../directives/line-through.directive';

@Component({
  selector: 'app-user-list',
  styleUrl: './user-list.component.scss',
  templateUrl: './user-list.component.html',
  standalone: true,
  imports: [
    AsyncPipe,
    MatSelectModule,
    MatFormFieldModule,
    FirestoreTimestampPipe,
    MatButtonModule,
    MatChipsModule,
    MatDialogModule,
    MatIconModule,
    MatTableModule,
    UserNamePipe,
    MatSortModule,
    LineThroughDirective,
  ],
})
export class UserListComponent {
  displayedColumns: string[] = [
    'name',
    'startDate',
    'jobTitle',
    'jobRank',
    'remainingLeaveHours',
    'birthday',
    'exitDate',
    'actions',
  ];
  userService = inject(UserService);
  _dialog = inject(MatDialog);
  list$ = this.userService.list$;
  isAdmin$ = this.userService.isAdmin$;
  dataSource = new MatTableDataSource();
  @ViewChild(MatSort) sort?: MatSort;

  constructor() {
    this.list$ = this.userService.list$;
    this.list$.pipe(takeUntilDestroyed()).subscribe({
      next: (userList) => (this.dataSource.data = userList),
    });
  }

  ngAfterViewInit() {
    if (this.sort) {
      this.dataSource.sort = this.sort;
    }
  }

  changeSort(active: string, direction: 'asc' | 'desc') {
    if (!this.sort) return;
    this.sort.active = active;
    this.sort.direction = direction;
    this.sort.sortChange.emit({active, direction});
  }

  openDetail(user: User) {
    this._dialog.open(UserDetailComponent, {
      data: user,
      width: '600px',
      maxWidth: 'calc(100vw - 32px)',
      maxHeight: '90dvh',
    });
  }

  openUserProfileDialog(user: User) {
    const dialogRef = this._dialog.open(UserProfileComponent, {
      data: { user },
      width: '896px',
      maxWidth: 'calc(100vw - 32px)',
      maxHeight: '90vh',
    });
  }

  telegramUrl(user: User): string | null {
    return telegramProfileUrl(user.telegramUsername);
  }
}

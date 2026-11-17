import { AfterViewInit, Component, inject, ViewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { MatDividerModule } from '@angular/material/divider';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule } from '@angular/material/menu';
import { MatSort, MatSortModule } from '@angular/material/sort';
import { MatTableDataSource, MatTableModule } from '@angular/material/table';

import { FirestoreTimestampPipe } from '../pipes/firestore-timestamp.pipe';
import { telegramProfileUrl, User, UserService } from '../services/user.service';
import { UserDetailComponent } from '../user-detail/user-detail.component';
import { UserProfileComponent } from '../user-profile/user-profile.component';

@Component({
  selector: 'app-user-list',
  styleUrl: './user-list.component.scss',
  templateUrl: './user-list.component.html',
  standalone: true,
  imports: [
    FirestoreTimestampPipe,
    MatButtonModule,
    MatDialogModule,
    MatDividerModule,
    MatIconModule,
    MatMenuModule,
    MatSortModule,
    MatTableModule,
  ],
})
export class UserListComponent implements AfterViewInit {
  readonly displayedColumns: string[] = [
    'name',
    'jobTitle',
    'startDate',
    'birthday',
    'exitDate',
    'remainingLeaveHours',
    'open',
  ];
  readonly sortOptions = [
    { value: 'name', label: '姓名' },
    { value: 'startDate', label: '入職日期' },
    { value: 'jobTitle', label: '職稱' },
    { value: 'jobRank', label: '職級' },
    { value: 'remainingLeaveHours', label: '剩餘特休' },
    { value: 'birthday', label: '生日' },
    { value: 'exitDate', label: '離職日期' },
  ];

  private readonly userService = inject(UserService);
  private readonly dialog = inject(MatDialog);
  readonly dataSource = new MatTableDataSource<User>();
  loaded = false;
  @ViewChild(MatSort) sort?: MatSort;

  constructor() {
    this.dataSource.sortingDataAccessor = userSortValue;
    this.userService.list$.pipe(takeUntilDestroyed()).subscribe({
      next: (userList) => {
        this.dataSource.data = userList;
        this.loaded = true;
      },
    });
  }

  ngAfterViewInit() {
    if (this.sort) {
      this.dataSource.sort = this.sort;
    }
  }

  get sortLabel() {
    return this.sortOptions.find((option) => option.value === (this.sort?.active || 'name'))?.label;
  }

  changeSort(active: string, direction: 'asc' | 'desc') {
    if (!this.sort) return;
    this.sort.active = active;
    this.sort.direction = direction;
    this.sort.sortChange.emit({ active, direction });
  }

  openDetail(user: User) {
    this.dialog
      .open(UserDetailComponent, {
        data: user,
        width: '600px',
        maxWidth: 'calc(100vw - 32px)',
        maxHeight: '90dvh',
      })
      .afterClosed()
      .subscribe((result) => {
        if (result === 'edit') this.openUserProfileDialog(user);
      });
  }

  openUserProfileDialog(user: User) {
    this.dialog.open(UserProfileComponent, {
      data: { user },
      width: '896px',
      maxWidth: 'calc(100vw - 32px)',
      maxHeight: '90dvh',
    });
  }

  telegramUrl(user: User): string | null {
    return telegramProfileUrl(user.telegramUsername);
  }
}

/**
 * 同仁排序取值。
 * - 日期轉為毫秒，避免依物件字串比較。
 * - 離職者的生日在畫面上被遮蔽，排序也視為無值，不透露先後順序。
 * - 無值一律回傳 null，MatTableDataSource 會視為最小值（升冪在前、降冪在後）。
 */
export function userSortValue(user: User, property: string): string | number {
  if (property === 'birthday' && user.exitDate) {
    return null as unknown as number;
  }
  const value = (user as unknown as Record<string, unknown>)[property];
  if (value == null || value === '') {
    return null as unknown as number;
  }
  if (typeof (value as { toMillis?: () => number }).toMillis === 'function') {
    return (value as { toMillis: () => number }).toMillis();
  }
  if (value instanceof Date) {
    return value.getTime();
  }
  if (typeof value === 'number') {
    return value;
  }
  return String(value);
}

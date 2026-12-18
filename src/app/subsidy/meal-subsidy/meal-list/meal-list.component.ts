import { MobileTableSortComponent } from '../../../shared/mobile-table-sort.component';
import { AsyncPipe, DecimalPipe } from '@angular/common';
import { Component, inject, signal } from '@angular/core';
import { toObservable } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule } from '@angular/material/menu';
import { MatSnackBar, MatSnackBarModule } from '@angular/material/snack-bar';
import { MatSortModule } from '@angular/material/sort';
import { MatTableModule, MatTableDataSource } from '@angular/material/table';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatDatepickerModule } from '@angular/material/datepicker';
import { provideNativeDateAdapter } from '@angular/material/core';
import { RouterLink } from '@angular/router';
import {
  combineLatest,
  distinctUntilChanged,
  map,
  of,
  shareReplay,
  startWith,
  switchMap,
} from 'rxjs';

import {
  DailyMealRecord,
  MealSubsidyService,
} from '../../../services/meal-subsidy.service';
import { UserService } from '../../../services/user.service';
import { FirestoreTimestampPipe } from '../../../pipes/firestore-timestamp.pipe';
import { MealDailyFormComponent } from '../meal-daily-form/meal-daily-form.component';
import { MealPeriod, MealRange, mealRange } from './meal-period';
import { ClockService } from '../../../services/clock.service';
import { isSameRange } from '../../../utils/date-range';

function isSameMealRange(a: MealRange | null, b: MealRange | null): boolean {
  return a === b || (!!a && !!b && isSameRange(a, b));
}

@Component({
  selector: 'app-meal-list',
  standalone: true,
  imports: [
    MobileTableSortComponent,
    AsyncPipe,
    DecimalPipe,
    RouterLink,
    MatButtonToggleModule,
    ReactiveFormsModule,
    MatButtonModule,
    MatIconModule,
    MatMenuModule,
    MatSnackBarModule,
    MatSortModule,
    MatTableModule,
    MatFormFieldModule,
    MatInputModule,
    MatDatepickerModule,
    FirestoreTimestampPipe,
  ],
  templateUrl: './meal-list.component.html',
  styleUrl: './meal-list.component.scss',
  providers: [provideNativeDateAdapter()],
})
export class MealListComponent {
  readonly mealService = inject(MealSubsidyService);
  readonly userService = inject(UserService);
  readonly dialog = inject(MatDialog);
  readonly snackBar = inject(MatSnackBar);
  private readonly clock = inject(ClockService);

  readonly isAdmin$ = this.userService.isAdmin$;

  readonly sortOptions = [
    { value: 'date', label: '日期' },
    { value: 'dailyTotal', label: '當日金額' },
  ];

  readonly period = signal<MealPeriod>('month');

  // 日期範圍表單
  dateRangeForm = new FormGroup({
    start: new FormControl<Date | null>(null),
    end: new FormControl<Date | null>(null),
  });

  displayedColumns: string[] = [
    'date',
    'dayOfWeek',
    'mealCount',
    'dailyTotal',
    'actions',
  ];

  readonly range$ = combineLatest([
    toObservable(this.period),
    this.dateRangeForm.valueChanges.pipe(
      startWith(this.dateRangeForm.getRawValue()),
    ),
    this.clock.now$,
  ]).pipe(
    map(([period, { start, end }, now]) => mealRange(period, now, start, end)),
    distinctUntilChanged(isSameMealRange),
    shareReplay({ bufferSize: 1, refCount: true }),
  );

  readonly mealRecordsList$ = this.range$.pipe(
    switchMap((range) =>
      range
        ? this.mealService
            .searchByDateRange(range.start, range.endExclusive)
            .pipe(map((data) => this.transformToDataSource(data)))
        : of(null),
    ),
    shareReplay({ bufferSize: 1, refCount: true }),
  );

  onPeriodChange(period: MealPeriod) {
    this.period.set(period);
  }

  totalOf(records: readonly DailyMealRecord[]): number {
    return records.reduce((sum, record) => sum + (Number(record.dailyTotal) || 0), 0);
  }

  transformToDataSource(
    data: DailyMealRecord[]
  ): MatTableDataSource<DailyMealRecord> {
    const dataSource = new MatTableDataSource(data);
    return dataSource;
  }

  openNewMealDialog() {
    const dialogRef = this.dialog.open(MealDailyFormComponent, {
      data: { title: '新增每日餐費記錄' },
      width: '800px',
      maxWidth: 'calc(100vw - 32px)',
      maxHeight: '90dvh',
    });

    dialogRef.afterClosed().subscribe({
      next: (message) => {
        if (message) {
          this.openSnackBar(message);
        }
      },
    });
  }

  openViewMealDialog(record: DailyMealRecord) {
    const dialogRef = this.dialog.open(MealDailyFormComponent, {
      data: { title: '查看每日餐費記錄', record, readOnly: true },
      width: '800px',
      maxWidth: 'calc(100vw - 32px)',
      maxHeight: '90dvh',
    });

    dialogRef.afterClosed().subscribe({
      next: (message) => {
        if (message) {
          this.openSnackBar(message);
        }
      },
    });
  }

  openEditMealDialog(record: DailyMealRecord) {
    const dialogRef = this.dialog.open(MealDailyFormComponent, {
      data: { title: '編輯每日餐費記錄', record, readOnly: false },
      width: '800px',
      maxWidth: 'calc(100vw - 32px)',
      maxHeight: '90dvh',
    });

    dialogRef.afterClosed().subscribe({
      next: (message) => {
        if (message) {
          this.openSnackBar(message);
        }
      },
    });
  }

  getDayOfWeekName(dayOfWeek: number): string {
    const days = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'];
    return days[dayOfWeek] || '';
  }

  openSnackBar(message: string) {
    this.snackBar.open(message, '關閉', {
      horizontalPosition: 'center',
      verticalPosition: 'top',
      duration: 5000,
    });
  }
}

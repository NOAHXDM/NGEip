import { MobileTableSortComponent } from '../../../shared/mobile-table-sort.component';
import { AsyncPipe, DecimalPipe } from '@angular/common';
import { Component, inject } from '@angular/core';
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
import { map, Observable } from 'rxjs';

import {
  DailyMealRecord,
  MealSubsidyService,
} from '../../../services/meal-subsidy.service';
import { UserService } from '../../../services/user.service';
import { FirestoreTimestampPipe } from '../../../pipes/firestore-timestamp.pipe';
import { MealDailyFormComponent } from '../meal-daily-form/meal-daily-form.component';
import { MealPeriod, mealRange } from './meal-period';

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

  readonly isAdmin$ = this.userService.isAdmin$;

  readonly sortOptions = [
    { value: 'date', label: '日期' },
    { value: 'dailyTotal', label: '當日金額' },
  ];

  period: MealPeriod = 'month';
  rangeLabel = '';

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

  mealRecordsList$?: Observable<MatTableDataSource<DailyMealRecord>>;

  ngOnInit() {
    // 預設載入當月餐點記錄
    this.applyPeriod();
  }

  onPeriodChange(period: MealPeriod) {
    this.period = period;
    this.applyPeriod();
  }

  onDateRangeChange() {
    if (this.period === 'custom') this.applyPeriod();
  }

  /** 依目前期間查詢；自訂區間未選完整時不送出查詢。 */
  private applyPeriod() {
    const { start, end } = this.dateRangeForm.getRawValue();
    const range = mealRange(this.period, new Date(), start, end);
    this.rangeLabel = range?.label ?? '';
    if (!range) {
      this.mealRecordsList$ = undefined;
      return;
    }
    this.mealRecordsList$ = this.mealService
      .searchByDateRange(range.start, range.endExclusive)
      .pipe(map((data) => this.transformToDataSource(data)));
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

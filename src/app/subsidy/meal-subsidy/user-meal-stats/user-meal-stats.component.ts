import { AsyncPipe, DecimalPipe } from '@angular/common';
import { Component, inject, OnInit } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { MatDialog } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatSelectModule } from '@angular/material/select';
import { RouterLink } from '@angular/router';
import { map, Observable, of, switchMap } from 'rxjs';

import { MealSubsidyService, UserMealStats } from '../../../services/meal-subsidy.service';
import { UserService } from '../../../services/user.service';
import { MonthDetailsDialogComponent } from '../month-details-dialog/month-details-dialog.component';
import { formatYearMonth, MealYearSummary, summarizeMealYear } from './meal-stats-format';

@Component({
  selector: 'app-user-meal-stats',
  standalone: true,
  imports: [AsyncPipe, DecimalPipe, ReactiveFormsModule, RouterLink, MatFormFieldModule, MatIconModule, MatSelectModule],
  templateUrl: './user-meal-stats.component.html',
  styleUrl: './user-meal-stats.component.scss',
})
export class UserMealStatsComponent implements OnInit {
  readonly mealService = inject(MealSubsidyService);
  readonly userService = inject(UserService);
  readonly dialog = inject(MatDialog);

  readonly currentUser$ = this.userService.currentUser$;
  readonly formatYearMonth = formatYearMonth;

  yearForm = new FormGroup({
    year: new FormControl(new Date().getFullYear()),
  });

  yearlyStats$?: Observable<UserMealStats[]>;
  summary: MealYearSummary = summarizeMealYear([]);

  ngOnInit() {
    this.loadStats(this.yearForm.value.year || new Date().getFullYear());
    this.yearForm.get('year')?.valueChanges.subscribe((value) => this.loadStats(value!));
  }

  loadStats(year: number) {
    this.yearlyStats$ = this.currentUser$.pipe(
      switchMap((user) => (user?.uid ? this.mealService.getUserYearlyStats(user.uid, year) : of([]))),
      map((stats) => {
        this.summary = summarizeMealYear(stats);
        return stats;
      }),
    );
  }

  openMonthDetails(stats: UserMealStats) {
    this.dialog.open(MonthDetailsDialogComponent, {
      data: { stats },
      width: '520px',
      maxWidth: 'calc(100vw - 32px)',
      maxHeight: '90dvh',
      panelClass: 'app-bottom-sheet-panel',
    });
  }

  getYearOptions(): number[] {
    const currentYear = new Date().getFullYear();
    return Array.from({ length: 6 }, (_, i) => currentYear - i);
  }
}

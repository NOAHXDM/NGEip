import { DecimalPipe } from '@angular/common';
import { Component, Inject } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';

import { UserMealStats } from '../../../services/meal-subsidy.service';
import { formatMealDay, formatYearMonth, sortedMealDetails } from '../user-meal-stats/meal-stats-format';

@Component({
  selector: 'app-month-details-dialog',
  standalone: true,
  imports: [DecimalPipe, MatDialogModule, MatButtonModule, MatIconModule],
  templateUrl: './month-details-dialog.component.html',
  styleUrl: './month-details-dialog.component.scss',
})
export class MonthDetailsDialogComponent {
  readonly formatMealDay = formatMealDay;
  readonly formatYearMonth = formatYearMonth;
  readonly details: UserMealStats['details'];

  constructor(@Inject(MAT_DIALOG_DATA) public data: { stats: UserMealStats }) {
    this.details = sortedMealDetails(data.stats.details ?? []);
  }
}

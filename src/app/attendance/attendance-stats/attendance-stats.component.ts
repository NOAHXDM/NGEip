import { Component, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { MatSelectModule } from '@angular/material/select';
import { MatFormFieldModule } from '@angular/material/form-field';
import { AsyncPipe } from '@angular/common';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatSnackBar, MatSnackBarModule } from '@angular/material/snack-bar';
import { Timestamp } from '@angular/fire/firestore';

import { format } from 'date-fns';
import {
  catchError,
  combineLatest,
  finalize,
  map,
  Observable,
  of,
  switchMap,
  take,
  tap,
} from 'rxjs';

import {
  AttendanceService,
  AttendanceType,
  ATTENDANCE_TYPE_LABELS,
} from '../../services/attendance.service';
import {
  UserAttendanceStatsModel,
  AttendanceStatsService,
} from '../../services/attendance-stats.service';
import { ClientPreferencesService } from '../../services/client-preferences.service';
import { SystemConfigService } from '../../services/system-config.service';
import { UserNamePipe } from '../../pipes/user-name.pipe';
import { UserService } from '../../services/user.service';
import { TimezoneService } from '../../services/timezone.service';
import { FirestoreTimestampPipe } from '../../pipes/firestore-timestamp.pipe';
import { AttendanceSettleConfirmComponent } from './attendance-settle-confirm.component';
import { ClockService } from '../../services/clock.service';
import { isSameInstant, monthOf } from '../../utils/date-range';

@Component({
  selector: 'app-attendance-stats',
  standalone: true,
  imports: [
    MatButtonModule,
    MatSelectModule,
    MatFormFieldModule,
    MatSnackBarModule,
    MatDialogModule,
    MatIconModule,
    AsyncPipe,
    UserNamePipe,
    FirestoreTimestampPipe,
  ],
  providers: [UserNamePipe],
  templateUrl: './attendance-stats.component.html',
  styleUrl: './attendance-stats.component.scss',
})
export class AttendanceStatsComponent {
  private static readonly MAX_QUICK_PICK_OPTIONS = 12;
  private static readonly CURRENT_QUICK_PICK_OPTION = 'CURRENT';

  displayedColumns: string[];
  list$?: Observable<UserAttendanceStatsModel[]>;
  listLastUpdated?: Timestamp;
  quickPickOptions$: Observable<string[]>;
  quickPickOption?: string | null;
  settlementDisabled = signal(false);
  readonly isAdmin$: Observable<boolean>;
  readonly userNamePipe = inject(UserNamePipe);
  private readonly dialog = inject(MatDialog);
  private readonly clock = inject(ClockService);
  private readonly currentMonthStart$ = this.clock.select(
    (now) => monthOf(now).start,
    isSameInstant,
  );
  readonly currentMonth = toSignal(
    this.currentMonthStart$.pipe(map((start) => format(start, 'yyyy/MM'))),
    { requireSync: true },
  );
  /** 最近一次載入的列；下載 CSV 直接使用，避免重新讀取 Firestore。 */
  private lastRows: UserAttendanceStatsModel[] | null = null;

  constructor(
    private clientPreferencesService: ClientPreferencesService,
    private attendanceService: AttendanceService,
    private attendanceStatsService: AttendanceStatsService,
    private userService: UserService,
    private systemConfigService: SystemConfigService,
    private timezoneService: TimezoneService,
    private _snackBar: MatSnackBar,
  ) {
    this.isAdmin$ = this.userService.isAdmin$;
    this.displayedColumns = [
      'Name',
      ...this.attendanceService.typeList.map(
        (item) => AttendanceType[item.value],
      ),
    ];
    this.quickPickOptions$ = combineLatest([
      this.systemConfigService.license$,
      this.currentMonthStart$,
    ]).pipe(
      map(([license, currentMonthStart]) =>
        this.attendanceStatsService.getAllMonthsFromYear(
          license.initialSettlementYear || currentMonthStart.getFullYear(),
          currentMonthStart,
        ),
      ),
      map((options) =>
        options.slice(-(AttendanceStatsComponent.MAX_QUICK_PICK_OPTIONS - 1)),
      ),
      tap((options) => {
        if (
          !this.quickPickOption ||
          (this.quickPickOption !=
            AttendanceStatsComponent.CURRENT_QUICK_PICK_OPTION &&
            !options.includes(this.quickPickOption))
        ) {
          this.quickPickOption =
            AttendanceStatsComponent.CURRENT_QUICK_PICK_OPTION;
          this.clientPreferencesService.setPreference(
            'statQuickPickOption',
            this.quickPickOption,
          );
        }
      }),
    );
    this.quickPickOption = this.clientPreferencesService.getPreference(
      'statQuickPickOption',
    );
  }

  loadError = false;
  ngOnInit() {
    this.quickPickOptions$
      .pipe(take(1))
      .subscribe(() =>
        this.quickPickChanged(this.quickPickOption || 'CURRENT'),
      );
  }

  quickPickChanged(option: string) {
    this.loadError = false;
    this.lastRows = null;
    this.quickPickOption = option;
    this.clientPreferencesService.setPreference(
      'statQuickPickOption',
      this.quickPickOption,
    );
    this.settlementDisabled.set(option == 'CURRENT');

    if (option != 'CURRENT') {
      this.list$ = this.attendanceStatsService
        .getAttendanceStatsMonthly(option)
        .pipe(
          switchMap((summary) => {
            if (!summary) {
              this.listLastUpdated = undefined;
              return this.attendanceStatsService
                .getAttendanceStatsTemporaryForMonth(option)
                .pipe(map((fallback) => fallback.stats));
            }
            this.listLastUpdated = summary.lastUpdated as Timestamp;
            return of(summary.stats);
          }),
          tap((rows) => (this.lastRows = rows)),
          catchError(() => {
            this.loadError = true;
            return of([]);
          }),
        );
    } else {
      this.list$ = this.attendanceStatsService
        .getAttendanceStatsTemporary()
        .pipe(
          map((summary) => {
            this.listLastUpdated = undefined;
            return summary.stats;
          }),
          tap((rows) => (this.lastRows = rows)),
          catchError(() => {
            this.loadError = true;
            return of([]);
          }),
        );
    }
  }

  settling = signal(false);

  /** 顯示用的期別：本期顯示「2026/11 本期」，過去月份顯示 2026/10。 */
  get periodLabel(): string {
    return !this.quickPickOption ||
      this.quickPickOption === AttendanceStatsComponent.CURRENT_QUICK_PICK_OPTION
      ? `${this.currentMonth()} 本期`
      : this.quickPickOption.replace('-', '/');
  }

  /** 結算會覆寫該期統計，先以確認 Dialog 說明後果。 */
  confirmSettlement() {
    if (this.settling() || this.settlementDisabled()) return;
    this.dialog
      .open(AttendanceSettleConfirmComponent, {
        data: { period: this.periodLabel },
        width: '560px',
        maxWidth: 'calc(100vw - 32px)',
      })
      .afterClosed()
      .subscribe((confirmed) => {
        if (confirmed) this.settlement();
      });
  }

  /** 抵銷只影響事假與加班；數值不同時才顯示抵銷前。 */
  offsetBefore(row: any, column: string): number | null {
    if (column !== 'PersonalLeave' && column !== 'Overtime') return null;
    const before = row['_' + column];
    return before != null && before !== row[column] ? before : null;
  }

  settlement() {
    if (this.settling() || this.settlementDisabled()) return;
    if (!this.quickPickOption) {
      return this.openSnackBar('請選擇月份。');
    }

    this.settling.set(true);
    this.attendanceStatsService
      .updateAttendanceStatsMonthly(this.quickPickOption)
      .pipe(take(1), finalize(() => this.settling.set(false)))
      .subscribe({
        next: () => this.openSnackBar('結算完成。'),
        error: () => this.openSnackBar('結算失敗，請稍後再試。'),
      });
  }

  openSnackBar(message: string) {
    this._snackBar.open(message, '關閉', {
      horizontalPosition: 'center',
      verticalPosition: 'top',
      duration: 5000,
    });
  }

  downloadCsv() {
    const rows$ = this.lastRows ? of(this.lastRows) : this.list$;
    rows$
      ?.pipe(
        take(1),
        map((data) => {
          const filename = this.listLastUpdated
            ? format(
                this.timezoneService.convertDateByClientTimezone(
                  this.listLastUpdated,
                ),
                'yyyy_MM_dd_HH_mm_ss',
              ) + '.csv'
            : format(new Date(), 'yyyy_MM_dd_HH_mm_ss') + '.csv';
          // BOM 讓 Excel 以 UTF-8 開啟中文欄名。
          const csvContent = '\ufeff' + this.convertToCsv(data);
          const blob = new Blob([csvContent], {
            type: 'text/csv;charset=utf-8;',
          });
          const link = document.createElement('a');
          const url = URL.createObjectURL(blob);
          link.href = url;
          link.download = filename;
          link.click();
          setTimeout(() => URL.revokeObjectURL(url));
        }),
      )
      .subscribe();
  }

  getColumnLabel(column: string): string {
    return column === 'Name'
      ? '姓名'
      : (ATTENDANCE_TYPE_LABELS[
          AttendanceType[column as keyof typeof AttendanceType]
        ] ?? column);
  }

  convertToCsv(data: UserAttendanceStatsModel[]) {
    const headers = this.displayedColumns
      .map((column) => this.getColumnLabel(column))
      .join(',');
    const rows = data.map((row) => {
      return [
        `${this.userNamePipe.transform(row.userId)}`,
        ...this.attendanceService.typeList.map(
          (type) => `${row[AttendanceType[type.value]]}`,
        ),
      ].join(',');
    });

    return [headers, ...rows].join('\n');
  }
}

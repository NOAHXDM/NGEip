import { AsyncPipe } from '@angular/common';
import {
  OnInit,
  Component,
  ElementRef,
  inject,
} from '@angular/core';
import { FormGroup, FormControl } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { MatDividerModule } from '@angular/material/divider';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule } from '@angular/material/menu';
import { MatSnackBar, MatSnackBarModule } from '@angular/material/snack-bar';
import { MatTableDataSource } from '@angular/material/table';
import {
  combineLatest,
  catchError,
  of,
  filter,
  map,
  Observable,
  ReplaySubject,
  take,
} from 'rxjs';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { add, sub, startOfDay, startOfWeek, endOfWeek, startOfMonth, endOfMonth, subMonths } from 'date-fns';

import {
  AttendanceLog,
  AttendanceService,
} from '../../services/attendance.service';
import { AttendanceComponent } from '../attendance.component';
import { AttendanceTypePipe } from '../../pipes/attendance-type.pipe';
import { FirestoreTimestampPipe } from '../../pipes/firestore-timestamp.pipe';
import { UserNamePipe } from '../../pipes/user-name.pipe';
import { AttendanceStatusChangeComponent } from '../attendance-status-change/attendance-status-change.component';
import { AttendanceHistoryComponent } from '../attendance-history/attendance-history.component';
import { ClientPreferencesService } from '../../services/client-preferences.service';
import {
  License,
  SystemConfigService,
} from '../../services/system-config.service';
import { User, UserService } from '../../services/user.service';
import { AttendanceDetailComponent } from '../attendance-detail/attendance-detail.component';
import {
  AttendanceFilterComponent,
  AttendanceFilters,
} from '../attendance-filter/attendance-filter.component';
import {
  canEditAttendance,
  canApproveAttendance,
} from '../../utils/attendance-permission';
import {
  attendanceStatusIcon,
  attendanceStatusLabel,
} from '../../utils/attendance-status';
@Component({
  selector: 'app-attendance-list',
  standalone: true,
  imports: [
    AsyncPipe,
    MatButtonModule,
    MatDialogModule,
    MatDividerModule,
    MatIconModule,
    MatMenuModule,
    MatSnackBarModule,
    AttendanceTypePipe,
    FirestoreTimestampPipe,
    UserNamePipe,
  ],
  templateUrl: './attendance-list.component.html',
  styleUrl: './attendance-list.component.scss',
  providers: [UserNamePipe],
})
export class AttendanceListComponent implements OnInit {
  readonly userNamePipe = inject(UserNamePipe);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  readonly _filterRequesterSubject = new ReplaySubject<string[]>(1);
  currentUser: User | null = null;
  users: User[] = [];

  license$: Observable<License>;
  filterRequesterSet: Set<string>;
  _attendanceList?: MatTableDataSource<any>;
  attendanceList$?: Observable<MatTableDataSource<any>>;
  logsSearchOption: string;
  minDate: Date = sub(new Date(), { months: 2 });
  maxDate: Date = add(new Date(), { months: 2 });
  dateRangeForm = new FormGroup({
    start: new FormControl<Date | null>(null),
    end: new FormControl<Date | null>(null),
  });
  customDateRange = '4';

  constructor(
    private attendanceService: AttendanceService,
    private clientPreferencesService: ClientPreferencesService,
    private _dialog: MatDialog,
    private _snackBar: MatSnackBar,
    public systemConfigService: SystemConfigService,
    private userService: UserService,
  ) {
    this.userService.list$
      .pipe(takeUntilDestroyed())
      .subscribe((users) => (this.users = users));
    this.userService.currentUser$
      .pipe(takeUntilDestroyed())
      .subscribe({ next: (user) => (this.currentUser = user) });
    this.logsSearchOption =
      this.clientPreferencesService.getPreference('logsSearchOption') || '0';
    this.filterRequesterSet = new Set(
      JSON.parse(
        this.clientPreferencesService.getPreference('filterRequesters') || '[]',
      ),
    );
    this.license$ = this.systemConfigService.license$;
    combineLatest([
      this._filterRequesterSubject,
      this.userNamePipe.latestMapping$,
    ])
      .pipe(
        filter(
          ([filterValues, latestMapping]) =>
            !!latestMapping && !!this._attendanceList,
        ),
        takeUntilDestroyed(),
      )
      .subscribe({
        next: ([filterValues]) => {
          this._attendanceList!.filter = JSON.stringify(filterValues);
        },
      });
  }

  sortOrder = 'date-desc';
  loadError = false;
  ngOnInit() {
    this.dateRangeChange(
      this.logsSearchOption === '4' ? '0' : this.logsSearchOption,
    );
  }
  get requesterSummary() {
    return [...this.filterRequesterSet].join('、');
  }
  get periodLabel() {
    return ['今天', '本週', '本月', '上個月', '自訂日期'][
      Number(this.logsSearchOption)
    ];
  }
  get dateSummary() {
    const v = this.dateRangeForm.value;
    let start = v.start;
    let end = v.end;
    const today = startOfDay(new Date());
    switch (this.logsSearchOption) {
      case '0': start = end = today; break;
      case '1': start = startOfWeek(today, {weekStartsOn: 1}); end = endOfWeek(today, {weekStartsOn: 1}); break;
      case '2': start = startOfMonth(today); end = endOfMonth(today); break;
      case '3': start = startOfMonth(subMonths(today, 1)); end = endOfMonth(subMonths(today, 1)); break;
    }
    return start && end
      ? `${new Date(start).toLocaleDateString('zh-TW')} — ${new Date(end).toLocaleDateString('zh-TW')}`
      : this.periodLabel;
  }

  statusLabel(status: string) {
    return attendanceStatusLabel(status);
  }
  statusIcon(status: string) {
    return attendanceStatusIcon(status);
  }
  visibleRows(source: any) {
    return [...(source?.filteredData || [])].sort((a, b) =>
      this.sortOrder === 'name'
        ? this.userNamePipe
            .transform(a.userId)
            .localeCompare(this.userNamePipe.transform(b.userId), 'zh-TW')
        : this.sortOrder === 'type'
          ? a.type - b.type
          : (a.startDateTime.toMillis() - b.startDateTime.toMillis()) *
            (this.sortOrder === 'date-asc' ? 1 : -1),
    );
  }
  openDetail(attendance: AttendanceLog) {
    this._dialog
      .open(AttendanceDetailComponent, {
        data: attendance,
        width: '760px',
        maxWidth: 'calc(100vw - 32px)',
        maxHeight: '90dvh',
      })
      .afterClosed()
      .subscribe(() => this.restoreRowFocus(attendance.id));
  }

  clearDateRange() {
    this.dateRangeForm.patchValue({ start: null, end: null });
  }

  dateRangeChange(option: string) {
    // Save the selected option to the client preferences
    this.logsSearchOption = option;
    this.loadError = false;
    if (this.logsSearchOption != this.customDateRange) {
      this.clientPreferencesService.setPreference(
        'logsSearchOption',
        this.logsSearchOption,
      );
      this.clearDateRange();
    }

    // Load the attendance list based on the selected option
    switch (option) {
      case '0':
        this.attendanceList$ = this.attendanceService.getCurrentDay.pipe(
          map((data) => this.transformToDataSource(data)),
          catchError(() => {
            this.loadError = true;
            return of(this.transformToDataSource([]));
          }),
        );
        break;
      case '1':
        this.attendanceList$ = this.attendanceService.getCurrentWeek.pipe(
          map((data) => this.transformToDataSource(data)),
          catchError(() => {
            this.loadError = true;
            return of(this.transformToDataSource([]));
          }),
        );
        break;
      case '2':
        this.attendanceList$ = this.attendanceService.getCurrentMonth.pipe(
          map((data) => this.transformToDataSource(data)),
          catchError(() => {
            this.loadError = true;
            return of(this.transformToDataSource([]));
          }),
        );
        break;
      case '3':
        this.attendanceList$ = this.attendanceService.getPreviousMonth.pipe(
          map((data) => this.transformToDataSource(data)),
          catchError(() => {
            this.loadError = true;
            return of(this.transformToDataSource([]));
          }),
        );
        break;
      case '4': {
        const { start, end } = this.dateRangeForm.getRawValue();
        if (start && end)
          this.attendanceList$ = this.attendanceService
            .getTimeFilter(start, end)
            .pipe(
              map((data) => this.transformToDataSource(data)),
              catchError(() => {
                this.loadError = true;
                return of(this.transformToDataSource([]));
              }),
            );
        break;
      }

      default:
        break;
    }
  }

  transformToDataSource(data: any[]): MatTableDataSource<any> {
    this._attendanceList = new MatTableDataSource(data);
    this._attendanceList.filterPredicate = (
      data: AttendanceLog,
      filter: string,
    ) => {
      const filters = new Set(JSON.parse(filter));
      if (filters.size === 0) return true;
      return filters.has(this.userNamePipe.transform(data.userId));
    };
    this.applyFilter(Array.from(this.filterRequesterSet));
    return this._attendanceList;
  }

  openNewAttendanceDialog() {
    const dialogRef = this._dialog.open(AttendanceComponent, {
      data: { title: '建立新申請' },
      width: '896px',
      maxWidth: 'calc(100vw - 32px)',
      maxHeight: '90dvh',
    });

    dialogRef.afterClosed().subscribe({
      next: (result) => {
        if (result) {
          this.openSnackBar('申請已成功建立');
        }
      },
    });
  }

  /**
   * 與 firestore.rules 的 attendanceContentEditable() 對應：只有 admin、申請人本人
   * 與代理人本人看得到編輯入口。不比照收斂的話，無權限者按下去只會拿到
   * Security Rules 的拒絕（GitHub issue #38）。
   */
  canEdit(attendance: AttendanceLog): boolean {
    return canEditAttendance(attendance, this.currentUser);
  }

  canApprove(attendance: AttendanceLog): boolean {
    return canApproveAttendance(attendance, this.currentUser, this.users);
  }

  openEditAttendanceDialog(attendance: AttendanceLog) {
    const dialogRef = this._dialog.open(AttendanceComponent, {
      data: { title: '編輯申請', attendance },
      width: '896px',
      maxWidth: 'calc(100vw - 32px)',
      maxHeight: '90dvh',
    });

    dialogRef.afterClosed().subscribe({
      next: (message) => {
        this.restoreRowFocus(attendance.id);
        if (message) {
          this.openSnackBar(message);
        }
      },
    });
  }

  openAttendanceStatusChangeDialog(
    attendance: AttendanceLog,
    newStatus: string,
  ) {
    const dialogRef = this._dialog.open(AttendanceStatusChangeComponent, {
      data: { attendance, newStatus },
      width: '560px',
      maxWidth: 'calc(100vw - 32px)',
      maxHeight: '90dvh',
    });

    dialogRef.afterClosed().subscribe({
      next: (message) => {
        this.restoreRowFocus(attendance.id);
        if (message) {
          this.openSnackBar(message);
        }
      },
    });
  }

  openAttendanceHistoryDialog(attendance: AttendanceLog) {
    const dialogRef = this._dialog.open(AttendanceHistoryComponent, {
      data: { id: attendance.id },
      width: '560px',
      maxWidth: 'calc(100vw - 32px)',
      maxHeight: '90dvh',
    });

    dialogRef
      .afterClosed()
      .subscribe(() => this.restoreRowFocus(attendance.id));
  }

  /**
   * v11：列操作開出的 Dialog 關閉後，焦點回到該列的「⋯」。
   * 選單項目在 Dialog 開啟時已移除，Material 無法自動還原到它。
   */
  restoreRowFocus(id: string | undefined) {
    if (!id) return;
    setTimeout(() =>
      this.host.nativeElement
        .querySelector<HTMLButtonElement>(
          `.row-menu[data-row-id="${CSS.escape(id)}"]`,
        )
        ?.focus(),
    );
  }

  openFilterDialog() {
    this.license$.pipe(take(1)).subscribe((license) => {
      this._dialog
        .open(AttendanceFilterComponent, {
          panelClass: 'app-bottom-sheet-panel',
          data: {
            period: this.logsSearchOption,
            start: this.dateRangeForm.value.start,
            end: this.dateRangeForm.value.end,
            requesters: [...this.filterRequesterSet],
            sort: this.sortOrder,
            allowCustom: license.timeFilterRange,
            min: this.minDate,
            max: this.maxDate,
          },
          width: '560px',
          maxWidth: 'calc(100vw - 32px)',
          maxHeight: '90dvh',
        })
        .afterClosed()
        .subscribe((result: AttendanceFilters | undefined) => {
          if (!result) return;
          this.sortOrder = result.sort;
          this.applyFilter(result.requesters);
          this.clientPreferencesService.setPreference(
            'filterRequesters',
            JSON.stringify(result.requesters),
          );
          if (result.period === '4' && result.start && result.end) {
            this.logsSearchOption = '4';
            this.dateRangeForm.setValue({
              start: result.start,
              end: result.end,
            });
            this.loadError = false;
            this.attendanceList$ = this.attendanceService
              .getTimeFilter(result.start, result.end)
              .pipe(
                map((data) => this.transformToDataSource(data)),
                catchError(() => {
                  this.loadError = true;
                  return of(this.transformToDataSource([]));
                }),
              );
          } else this.dateRangeChange(result.period);
        });
    });
  }

  applyFilter(newFilters: string[]) {
    this.filterRequesterSet = new Set(newFilters);
    this._filterRequesterSubject.next(newFilters);
  }

  openSnackBar(message: string) {
    this._snackBar.open(message, '關閉', {
      horizontalPosition: 'center',
      verticalPosition: 'top',
      duration: 5000,
    });
  }
}

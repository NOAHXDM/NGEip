import { AsyncPipe } from '@angular/common';
import {
  OnInit,
  Component,
  ElementRef,
  inject,
  signal,
} from '@angular/core';
import { FormGroup, FormControl } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { MatDividerModule } from '@angular/material/divider';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule } from '@angular/material/menu';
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
import { format, startOfDay, startOfWeek, endOfWeek, startOfMonth, endOfMonth, subMonths } from 'date-fns';

import {
  AttendanceLog,
  AttendanceService,
  AttendanceType,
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
import {
  CALLOUT_UNSET,
  CalloutOption,
  calloutButtonLabel,
  calloutOptions,
  calloutSummary,
  knownName,
  matchesCalloutFilter,
} from '../../utils/attendance-callout-filter';
import {
  knownTypes,
  matchesTypeFilter,
  selectedTypeNames,
  typeButtonLabel,
  typeSummary,
  typesExcludeOvertime,
} from '../../utils/attendance-type-filter';
import { isSameInstant } from '../../utils/date-range';

interface ListFilter {
  requesters: string[];
  types: number[];
  callouts: string[];
}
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
    AttendanceTypePipe,
    FirestoreTimestampPipe,
    UserNamePipe,
  ],
  templateUrl: './attendance-list.component.html',
  styleUrl: './attendance-list.component.scss',
  providers: [UserNamePipe, FirestoreTimestampPipe],
})
export class AttendanceListComponent implements OnInit {
  readonly userNamePipe = inject(UserNamePipe);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly timestampPipe = inject(FirestoreTimestampPipe);
  readonly _filterSubject = new ReplaySubject<ListFilter>(1);
  currentUser: User | null = null;
  private nameOf = (uid: string) =>
    knownName(this.userNamePipe.transform(uid));
  users: User[] = [];

  license$: Observable<License>;
  requesterOptions$: Observable<User[]>;
  filterRequesterSet: Set<string>;
  filterTypeSet: Set<number>;
  /** v13：加班通報人 UID；CALLOUT_UNSET 代表未填通報人。 */
  filterCalloutSet: Set<string>;
  calloutOptions$: Observable<{ me: CalloutOption | null; others: CalloutOption[] }>;
  readonly calloutUnset = CALLOUT_UNSET;
  _attendanceList?: MatTableDataSource<any>;
  attendanceList$?: Observable<MatTableDataSource<any>>;
  logsSearchOption: string;
  dateRangeForm = new FormGroup({
    start: new FormControl<Date | null>(null),
    end: new FormControl<Date | null>(null),
  });
  customDateRange = '4';

  constructor(
    readonly attendanceService: AttendanceService,
    private clientPreferencesService: ClientPreferencesService,
    private _dialog: MatDialog,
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
    this.filterTypeSet = knownTypes(
      JSON.parse(
        this.clientPreferencesService.getPreference('filterTypes') || '[]',
      ),
      this.attendanceService.typeList,
    );
    this.filterCalloutSet = new Set(
      JSON.parse(
        this.clientPreferencesService.getPreference('filterCallouts') || '[]',
      ),
    );
    this.license$ = this.systemConfigService.license$;
    this.requesterOptions$ = this.userService.getUsersWithinExitWindow();
    this.calloutOptions$ = combineLatest([
      this.requesterOptions$,
      this.userService.currentUser$,
      this.userNamePipe.latestMapping$,
    ]).pipe(
      map(([users, me]) =>
        calloutOptions(
          users,
          me?.uid,
          [...this.filterCalloutSet],
          this.nameOf,
        ),
      ),
    );
    combineLatest([
      this._filterSubject,
      this.userNamePipe.latestMapping$,
    ])
      .pipe(
        filter(
          ([, latestMapping]) =>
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
    return ['今天', '本週', '本月', '上個月', '自訂日期範圍'][
      Number(this.logsSearchOption)
    ];
  }

  /** 手機期間按鈕的補充（例：本月 · 2026/11）；自訂範圍已在摘要列呈現。 */
  get periodHint(): string {
    const range = this.periodRange();
    if (!range || this.logsSearchOption === this.customDateRange) return '';
    const [start, end] = range;
    switch (this.logsSearchOption) {
      case '0':
        return format(start, 'MM/dd');
      case '1':
        return `${format(start, 'MM/dd')}–${format(end, 'MM/dd')}`;
      default:
        return format(start, 'yyyy/MM');
    }
  }

  /** 摘要列：快捷期間顯示名稱（起訖已在篩選列）；自訂範圍顯示實際起訖。 */
  get summaryPeriod(): string {
    const range = this.periodRange();
    return this.logsSearchOption === this.customDateRange && range
      ? `${format(range[0], 'MM/dd')}–${format(range[1], 'MM/dd')}`
      : this.periodLabel;
  }

  get calloutButtonLabel(): string {
    return calloutButtonLabel(
      [...this.filterCalloutSet],
      this.currentUser?.uid,
      this.nameOf,
    );
  }
  get calloutSummary(): string {
    return calloutSummary(
      [...this.filterCalloutSet],
      this.currentUser?.uid,
      this.nameOf,
    );
  }
  get activeFilterCount(): number {
    return [
      this.filterRequesterSet,
      this.filterTypeSet,
      this.filterCalloutSet,
    ].filter((condition) => condition.size > 0).length;
  }
  get typeButtonLabel(): string {
    return typeButtonLabel(this.selectedTypeNames);
  }
  get typeSummary(): string {
    return typeSummary(this.selectedTypeNames);
  }
  get calloutExcludedByType(): boolean {
    return (
      this.filterCalloutSet.size > 0 && typesExcludeOvertime(this.filterTypeSet)
    );
  }
  private get selectedTypeNames(): string[] {
    return selectedTypeNames(
      this.filterTypeSet,
      this.attendanceService.typeList,
    );
  }
  /** 篩選中時，加班列顯示「通報 姓名」，說明該筆為何符合條件。 */
  calloutLine(row: AttendanceLog): string {
    if (!this.filterCalloutSet.size) return '';
    if (Number(row.type) !== AttendanceType.Overtime) return '';
    return `通報 ${row.callout ? this.nameOf(row.callout) || '未知同仁' : '未填'}`;
  }

  typeDraft = new Set<number>();
  startTypeDraft() {
    this.typeDraft = new Set(this.filterTypeSet);
  }
  toggleTypeDraft(type: number) {
    const next = new Set(this.typeDraft);
    if (next.has(type)) next.delete(type);
    else next.add(type);
    this.typeDraft = next;
  }
  clearTypeDraft() {
    this.typeDraft = new Set();
  }
  applyTypeDraft() {
    const next = [...this.typeDraft];
    if (
      next.length === this.filterTypeSet.size &&
      next.every((type) => this.filterTypeSet.has(type))
    )
      return;
    this.applyTypeFilter(next);
  }
  clearTypeFilter() {
    this.applyTypeFilter([]);
    this.focusFirstVisible('.type-trigger, .filter-trigger');
  }
  applyTypeFilter(types: number[]) {
    this.filterTypeSet = new Set(types);
    this.clientPreferencesService.setPreference(
      'filterTypes',
      JSON.stringify(types),
    );
    this.emitFilter();
  }

  /** 桌面加班通報選單的草稿；選單關閉時才套用（同申請人選單）。 */
  calloutDraft = new Set<string>();
  startCalloutDraft() {
    this.calloutDraft = new Set(this.filterCalloutSet);
  }
  toggleCalloutDraft(uid: string) {
    const next = new Set(this.calloutDraft);
    if (next.has(uid)) next.delete(uid);
    else next.add(uid);
    this.calloutDraft = next;
  }
  clearCalloutDraft() {
    this.calloutDraft = new Set();
  }
  applyCalloutDraft() {
    const next = [...this.calloutDraft];
    if (
      next.length === this.filterCalloutSet.size &&
      next.every((uid) => this.filterCalloutSet.has(uid))
    )
      return;
    this.applyCalloutFilter(next);
  }
  /** 只清除加班通報條件；期間、申請人與排序保留，焦點回到觸發器。 */
  clearCalloutFilter() {
    this.applyCalloutFilter([]);
    this.focusFirstVisible('.callout-trigger, .filter-trigger');
  }
  private focusFirstVisible(selector: string) {
    setTimeout(() =>
      Array.from(
        this.host.nativeElement.querySelectorAll<HTMLButtonElement>(selector),
      )
        .find((el) => el.offsetParent !== null)
        ?.focus(),
    );
  }
  applyCalloutFilter(callouts: string[]) {
    this.filterCalloutSet = new Set(callouts);
    this.clientPreferencesService.setPreference(
      'filterCallouts',
      JSON.stringify(callouts),
    );
    this.emitFilter();
  }
  clearAllFilters() {
    this.applyFilter([]);
    this.clientPreferencesService.setPreference('filterRequesters', '[]');
    this.applyTypeFilter([]);
    this.applyCalloutFilter([]);
    this.focusFirstVisible('.requester-trigger, .filter-trigger');
  }

  get requesterButtonLabel(): string {
    const names = [...this.filterRequesterSet];
    if (!names.length) return '全部';
    return names.length === 1 ? names[0] : `${names.length} 人`;
  }

  /** 桌面申請人選單的草稿；選單關閉時才套用，與篩選面板的草稿規則一致。 */
  requesterDraft = new Set<string>();
  startRequesterDraft() {
    this.requesterDraft = new Set(this.filterRequesterSet);
  }
  toggleRequesterDraft(name: string) {
    const next = new Set(this.requesterDraft);
    if (next.has(name)) next.delete(name);
    else next.add(name);
    this.requesterDraft = next;
  }
  clearRequesterDraft() {
    this.requesterDraft = new Set();
  }
  applyRequesterDraft() {
    const next = [...this.requesterDraft];
    const current = [...this.filterRequesterSet];
    if (
      next.length === current.length &&
      next.every((name) => this.filterRequesterSet.has(name))
    )
      return;
    this.applyFilter(next);
    this.clientPreferencesService.setPreference(
      'filterRequesters',
      JSON.stringify(next),
    );
  }

  /** v10 清單結果：儲存成功在清單上方以狀態列回饋，取代頂部 Snackbar。 */
  readonly notice = signal<{ title: string; detail?: string } | null>(null);
  private noticeTimer?: ReturnType<typeof setTimeout>;
  showNotice(title: string, detail?: string) {
    clearTimeout(this.noticeTimer);
    this.notice.set({ title, detail });
    this.noticeTimer = setTimeout(() => this.notice.set(null), 8000);
  }

  /** 回饋列的辨識資訊：陳怡君 · 11/15 · 特休 8 小時 */
  describe(attendance: AttendanceLog): string {
    const type =
      this.attendanceService.typeList.find((t) => t.value === attendance.type)
        ?.text ?? '';
    const day = this.timestampPipe.transform(
      attendance.startDateTime as any,
      'MM/dd',
    );
    return `${this.userNamePipe.transform(attendance.userId)} · ${day} · ${type} ${attendance.hours} 小時`;
  }

  private periodRange(): [Date, Date] | null {
    const v = this.dateRangeForm.value;
    const today = startOfDay(new Date());
    switch (this.logsSearchOption) {
      case '0':
        return [today, today];
      case '1':
        return [startOfWeek(today, { weekStartsOn: 1 }), endOfWeek(today, { weekStartsOn: 1 })];
      case '2':
        return [startOfMonth(today), endOfMonth(today)];
      case '3':
        return [startOfMonth(subMonths(today, 1)), endOfMonth(subMonths(today, 1))];
      default:
        return v.start && v.end ? [new Date(v.start), new Date(v.end)] : null;
    }
  }
  get dateSummary() {
    const range = this.periodRange();
    return range
      ? `${range[0].toLocaleDateString('zh-TW')} — ${range[1].toLocaleDateString('zh-TW')}`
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

  showCurrentMonth() {
    this.dateRangeChange('2');
    this.focusFirstVisible('.period-trigger');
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
        this.attendanceList$ = this.attendanceService.currentDay$.pipe(
          map((data) => this.transformToDataSource(data)),
          catchError(() => {
            this.loadError = true;
            return of(this.transformToDataSource([]));
          }),
        );
        break;
      case '1':
        this.attendanceList$ = this.attendanceService.currentWeek$.pipe(
          map((data) => this.transformToDataSource(data)),
          catchError(() => {
            this.loadError = true;
            return of(this.transformToDataSource([]));
          }),
        );
        break;
      case '2':
        this.attendanceList$ = this.attendanceService.currentMonth$.pipe(
          map((data) => this.transformToDataSource(data)),
          catchError(() => {
            this.loadError = true;
            return of(this.transformToDataSource([]));
          }),
        );
        break;
      case '3':
        this.attendanceList$ = this.attendanceService.previousMonth$.pipe(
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
      const { requesters, types, callouts } = JSON.parse(filter) as ListFilter;
      const requesterSet = new Set(requesters);
      return (
        (requesterSet.size === 0 ||
          requesterSet.has(this.userNamePipe.transform(data.userId))) &&
        matchesTypeFilter(data, new Set(types)) &&
        matchesCalloutFilter(data, new Set(callouts))
      );
    };
    this.emitFilter();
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
          this.showNotice('申請已建立');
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
          this.showNotice(message, this.describe(attendance));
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
          this.showNotice(message, this.describe(attendance));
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
            types: [...this.filterTypeSet],
            callouts: [...this.filterCalloutSet],
            sort: this.sortOrder,
            allowCustom: license.timeFilterRange,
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
          this.applyTypeFilter(result.types);
          this.applyCalloutFilter(result.callouts);
          if (result.period === '4' && result.start && result.end) {
            const { start, end } = this.dateRangeForm.value;
            const alreadyShown =
              !this.loadError &&
              start &&
              end &&
              isSameInstant(start, result.start) &&
              isSameInstant(end, result.end);
            if (alreadyShown) return;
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
    this.emitFilter();
  }

  private emitFilter() {
    this._filterSubject.next({
      requesters: [...this.filterRequesterSet],
      types: [...this.filterTypeSet],
      callouts: [...this.filterCalloutSet],
    });
  }

}

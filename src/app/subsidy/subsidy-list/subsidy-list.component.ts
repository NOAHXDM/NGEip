import { MobileTableSortComponent } from '../../shared/mobile-table-sort.component';
import { AsyncPipe, DecimalPipe, formatDate, NgTemplateOutlet } from '@angular/common';
import { Component, inject, TemplateRef } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { MatDividerModule } from '@angular/material/divider';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule } from '@angular/material/menu';
import { MatSnackBar, MatSnackBarModule } from '@angular/material/snack-bar';
import { MatSortModule } from '@angular/material/sort';
import { MatTableModule, MatTableDataSource } from '@angular/material/table';
import { MatTabsModule } from '@angular/material/tabs';
import { MatSelectModule } from '@angular/material/select';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatDatepickerModule } from '@angular/material/datepicker';
import { provideNativeDateAdapter } from '@angular/material/core';
import { combineLatest, map, Observable, take } from 'rxjs';

import {
  SubsidyApplication,
  SubsidyService,
  SubsidyStatus,
  SubsidyType,
} from '../../services/subsidy.service';
import { User, UserService } from '../../services/user.service';
import { SubsidyTypePipe } from '../../pipes/subsidy-type.pipe';
import { FirestoreTimestampPipe } from '../../pipes/firestore-timestamp.pipe';
import { UserNamePipe } from '../../pipes/user-name.pipe';
import { SubsidyApplicationComponent } from '../subsidy-application/subsidy-application.component';
import { SubsidyStatusChangeComponent } from '../subsidy-status-change/subsidy-status-change.component';
import { SubsidyHistoryComponent } from '../subsidy-history/subsidy-history.component';
import { LaptopInstallmentDialogComponent } from '../laptop-installment-dialog/laptop-installment-dialog.component';

@Component({
  selector: 'app-subsidy-list',
  standalone: true,
  imports: [
    MobileTableSortComponent,
    AsyncPipe, DecimalPipe, NgTemplateOutlet, MatDialogModule,
    ReactiveFormsModule,
    MatButtonModule,

    MatDividerModule,
    MatIconModule,
    MatMenuModule,
    MatSnackBarModule,
    MatSortModule,
    MatTableModule,
    MatTabsModule,
    MatSelectModule,
    MatFormFieldModule,
    MatInputModule,
    MatDatepickerModule,
    SubsidyTypePipe,
    FirestoreTimestampPipe,
    UserNamePipe,
  ],
  templateUrl: './subsidy-list.component.html',
  styleUrl: './subsidy-list.component.scss',
  providers: [provideNativeDateAdapter()],
})
export class SubsidyListComponent {
  readonly subsidyService = inject(SubsidyService);
  readonly userService = inject(UserService);
  readonly dialog = inject(MatDialog);
  readonly snackBar = inject(MatSnackBar);

  readonly currentUser$ = this.userService.currentUser$;
  readonly isAdmin$ = this.userService.isAdmin$;

  readonly sortOptions = [
    { value: 'type', label: '類型' },
    { value: 'userId', label: '申請人' },
    { value: 'applicationDate', label: '申請日期' },
  ];

  readonly outstandingLaptopTabIndex = 3;
  selectedTabIndex = 0;
  selectedType: SubsidyType | null = null;
  typeList = this.subsidyService.typeList;

  // 日期範圍表單
  dateRangeForm = new FormGroup({
    start: new FormControl<Date | null>(null),
    end: new FormControl<Date | null>(null),
  });

  displayedColumns: string[] = [
    'status', 'userId', 'type', 'applicationDate', 'invoiceAmount', 'approvedAmount', 'actions',
  ];

  get filterSummary(): string {
    const type = this.typeList.find(item => item.value === this.selectedType)?.text || '所有類型';
    const { start, end } = this.dateRangeForm.getRawValue();
    return `${type} · ${start && end ? formatDateRangeLabel(start, end) : this.defaultDateLabel}`;
  }

  /** 未選日期時的實際查詢範圍：只有「所有申請」預設本月，其餘分頁不限日期。 */
  get defaultDateLabel(): string {
    return defaultDateLabel(this.selectedTabIndex);
  }

  get hasActiveFilters(): boolean {
    const { start, end } = this.dateRangeForm.getRawValue();
    return this.selectedType !== null || !!start || !!end;
  }

  /** 手機以底部面板呈現篩選；選值仍即時套用，「完成」只關閉面板。 */
  openFilterSheet(template: TemplateRef<unknown>) {
    if (this.filtersDisabled) return;
    this.dialog.open(template, {
      panelClass: 'app-bottom-sheet-panel',
      width: '560px',
      maxWidth: 'calc(100vw - 32px)',
      maxHeight: '90dvh',
    });
  }

  statusLabel(status: SubsidyStatus): string {
    return SUBSIDY_STATUS_TEXT[status] ?? status;
  }

  statusIcon(status: SubsidyStatus): string {
    return SUBSIDY_STATUS_ICON[status] ?? 'help';
  }

  rowActions(application: SubsidyApplication, tab: SubsidyListTab, isAdmin: boolean): SubsidyRowActions {
    return getSubsidyRowActions(application, tab, isAdmin);
  }

  allApplicationsList$?: Observable<MatTableDataSource<SubsidyApplication>>;
  myApplicationsList$?: Observable<MatTableDataSource<SubsidyApplication>>;
  pendingApplicationsList$?: Observable<MatTableDataSource<SubsidyApplication>>;
  outstandingLaptopApplicationsList$?: Observable<
    MatTableDataSource<SubsidyApplication>
  >;

  /** 目前分頁的清單；篩選列與表格只渲染一份，依分頁切換資料來源。 */
  get currentList$(): Observable<MatTableDataSource<SubsidyApplication>> | undefined {
    return [
      this.allApplicationsList$,
      this.myApplicationsList$,
      this.pendingApplicationsList$,
      this.outstandingLaptopApplicationsList$,
    ][this.selectedTabIndex];
  }

  get currentTab(): SubsidyListTab {
    return subsidyListTabAt(this.selectedTabIndex);
  }

  get filtersDisabled(): boolean {
    return this.selectedTabIndex === this.outstandingLaptopTabIndex;
  }

  ngOnInit() {
    // 預設載入當月所有申請
    this.loadAllApplications();

    this.currentUser$.subscribe((user) => {
      if (user && user.uid) {
        this.loadMyApplications(user.uid);
      }
    });

    this.isAdmin$.subscribe((isAdmin) => {
      if (isAdmin) {
        this.loadPendingApplications();
      }
    });
  }

  onTabChange(index: number) {
    if (index === this.selectedTabIndex) return;
    this.selectedTabIndex = index;

    if (this.filtersDisabled) {
      this.dateRangeForm.disable({ emitEvent: false });
      this.loadOutstandingLaptopApplications();
      return;
    }

    this.dateRangeForm.enable({ emitEvent: false });
    // 切換 Tab 時應用當前的過濾條件
    this.applyFilters();
  }

  onTypeFilterChange(type: SubsidyType | null) {
    if (this.filtersDisabled) {
      return;
    }

    this.selectedType = type;
    this.applyFilters();
  }

  onDateRangeChange() {
    if (this.filtersDisabled) {
      return;
    }

    this.applyFilters();
  }

  clearFilters() {
    this.dateRangeForm.reset();
    this.selectedType = null;
    this.applyFilters();
  }

  /**
   * 根據當前的過濾條件重新載入資料
   */
  private applyFilters() {
    const start = this.dateRangeForm.value.start;
    // 日期選擇器的結束日是當天 00:00；查詢以「<」比較，需改為隔天 00:00 才會包含結束日當天。
    const end = this.dateRangeForm.value.end ? toExclusiveEndDate(this.dateRangeForm.value.end) : null;

    // 根據當前 Tab 重新載入資料
    if (this.selectedTabIndex === 0) {
      // 全部申請 Tab
      this.loadAllApplications(start || undefined, end || undefined);
    } else if (this.selectedTabIndex === 1) {
      // 我的申請 Tab
      this.currentUser$.pipe(take(1)).subscribe((user) => {
        if (user && user.uid) {
          this.loadMyApplications(
            user.uid,
            start || undefined,
            end || undefined,
          );
        }
      });
    } else if (this.selectedTabIndex === 2) {
      // 待審核 Tab
      this.loadPendingApplications(start || undefined, end || undefined);
    }
  }

  loadAllApplications(startDate?: Date, endDate?: Date) {
    let observable: Observable<SubsidyApplication[]>;

    if (startDate && endDate) {
      // 有日期範圍：使用日期範圍查詢（會同時考慮類型過濾）
      observable = this.subsidyService.searchByTypeAndDate(
        this.selectedType,
        startDate,
        endDate,
      );
    } else if (this.selectedType !== null) {
      // 只有類型過濾，沒有日期範圍：使用當月資料並過濾類型
      const now = new Date();
      const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
      const startOfNextMonth = new Date(
        now.getFullYear(),
        now.getMonth() + 1,
        1,
      );
      observable = this.subsidyService.searchByTypeAndDate(
        this.selectedType,
        startOfMonth,
        startOfNextMonth,
      );
    } else {
      // 沒有任何過濾：顯示當月所有資料
      observable = this.subsidyService.getCurrentMonthApplications();
    }

    this.allApplicationsList$ = this.withUserNames(observable);
  }

  loadMyApplications(userId: string, startDate?: Date, endDate?: Date) {
    let observable: Observable<SubsidyApplication[]>;

    if (startDate && endDate) {
      // 有日期範圍：先取得所有我的申請，然後在客戶端過濾
      observable = this.subsidyService.getMyApplications(userId).pipe(
        map((applications) => {
          return applications.filter((app) => {
            const appDate = (app.applicationDate as any).toDate();
            const matchesDate = appDate >= startDate && appDate < endDate;
            const matchesType =
              this.selectedType === null || app.type === this.selectedType;
            return matchesDate && matchesType;
          });
        }),
      );
    } else if (this.selectedType !== null) {
      // 只有類型過濾
      observable = this.subsidyService.getMyApplicationsByType(
        userId,
        this.selectedType,
      );
    } else {
      // 沒有任何過濾
      observable = this.subsidyService.getMyApplications(userId);
    }

    this.myApplicationsList$ = this.withUserNames(observable);
  }

  loadPendingApplications(startDate?: Date, endDate?: Date) {
    let observable: Observable<SubsidyApplication[]>;

    if (startDate && endDate) {
      // 有日期範圍：先取得所有待審核申請，然後在客戶端過濾
      observable = this.subsidyService.getPendingApplications().pipe(
        map((applications) => {
          return applications.filter((app) => {
            const appDate = (app.applicationDate as any).toDate();
            const matchesDate = appDate >= startDate && appDate < endDate;
            const matchesType =
              this.selectedType === null || app.type === this.selectedType;
            return matchesDate && matchesType;
          });
        }),
      );
    } else if (this.selectedType !== null) {
      // 只有類型過濾：先取得所有待審核申請，然後在客戶端過濾類型
      observable = this.subsidyService.getPendingApplications().pipe(
        map((applications) => {
          return applications.filter((app) => app.type === this.selectedType);
        }),
      );
    } else {
      // 沒有任何過濾：顯示所有待審核申請
      observable = this.subsidyService.getPendingApplications();
    }

    this.pendingApplicationsList$ = this.withUserNames(observable);
  }

  loadOutstandingLaptopApplications() {
    this.outstandingLaptopApplicationsList$ = this.withUserNames(
      this.subsidyService.getOutstandingLaptopApplications(),
    );
  }

  private withUserNames(applications$: Observable<SubsidyApplication[]>) {
    // 姓名載入或更新後重建資料來源，保持排序與畫面顯示一致。
    return combineLatest([applications$, this.userService.list$]).pipe(
      map(([applications, users]) => this.transformToDataSource(applications, users)),
    );
  }

  transformToDataSource(
    data: SubsidyApplication[],
    users: readonly Pick<User, 'uid' | 'name'>[],
  ): MatTableDataSource<SubsidyApplication> {
    const dataSource = new MatTableDataSource(data);
    const names = new Map(users.map((user) => [user.uid, user.name || '-']));
    const defaultSort = dataSource.sortData;
    const collator = new Intl.Collator('zh-TW', { numeric: true, sensitivity: 'base' });
    dataSource.sortData = (rows, sort) => {
      if (sort.active !== 'userId' || !sort.direction) return defaultSort(rows, sort);
      const direction = sort.direction === 'asc' ? 1 : -1;
      return rows.sort((a, b) => direction * collator.compare(
        names.get(a.userId) || '-', names.get(b.userId) || '-',
      ));
    };
    return dataSource;
  }

  openNewApplicationDialog() {
    const dialogRef = this.dialog.open(SubsidyApplicationComponent, {
      data: { title: '新增補助申請' },
      width: '960px',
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

  openEditApplicationDialog(application: SubsidyApplication) {
    const dialogRef = this.dialog.open(SubsidyApplicationComponent, {
      data: { title: '編輯補助申請', application },
      width: '960px',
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

  openStatusChangeDialog(
    application: SubsidyApplication,
    newStatus: 'approved' | 'rejected',
  ) {
    const dialogRef = this.dialog.open(SubsidyStatusChangeComponent, {
      data: { application, newStatus },
      width: '560px',
      maxWidth: 'calc(100vw - 32px)',
      maxHeight: '90dvh',
      autoFocus: 'first-tabbable',
    });

    dialogRef.afterClosed().subscribe({
      next: (message) => {
        if (message) {
          this.openSnackBar(message);
        }
      },
    });
  }

  openHistoryDialog(application: SubsidyApplication) {
    this.dialog.open(SubsidyHistoryComponent, {
      data: { id: application.id },
      width: '560px',
      maxWidth: 'calc(100vw - 32px)',
      maxHeight: '90dvh',
    });
  }

  openInstallmentDialog(application: SubsidyApplication) {
    this.dialog.open(LaptopInstallmentDialogComponent, {
      data: { application },
      width: '640px',
      maxWidth: 'calc(100vw - 32px)',
      maxHeight: '90dvh',
    });
  }

  openSnackBar(message: string) {
    this.snackBar.open(message, '關閉', {
      horizontalPosition: 'center',
      verticalPosition: 'top',
      duration: 5000,
    });
  }
}

export type SubsidyListTab = 'all' | 'mine' | 'pending' | 'outstanding';

export interface SubsidyRowActions {
  history: boolean;
  installments: boolean;
  edit: boolean;
  /** 核准／拒絕 */
  decide: boolean;
}

const SUBSIDY_STATUS_TEXT: Record<SubsidyStatus, string> = {
  pending: '待審核',
  approved: '已核准',
  rejected: '已拒絕',
};

const SUBSIDY_STATUS_ICON: Record<SubsidyStatus, string> = {
  pending: 'schedule',
  approved: 'check',
  rejected: 'close',
};

/**
 * 依分頁與身分決定每列「⋯」選單的項目。
 * 沿用 v10 各分頁原有的判斷，只把四份重複模板集中成一處。
 */
export function getSubsidyRowActions(
  application: Pick<SubsidyApplication, 'status' | 'type'>,
  tab: SubsidyListTab,
  isAdmin: boolean,
): SubsidyRowActions {
  const pending = application.status === 'pending';
  const approvedLaptop = application.type === SubsidyType.Laptop && application.status === 'approved';
  switch (tab) {
    case 'all':
      return { history: true, installments: approvedLaptop, edit: isAdmin && pending, decide: isAdmin && pending };
    case 'mine':
      return { history: true, installments: approvedLaptop, edit: pending, decide: false };
    case 'pending':
      return { history: true, installments: false, edit: isAdmin, decide: isAdmin };
    case 'outstanding':
      return { history: true, installments: true, edit: false, decide: false };
  }
}

/** 對應 loadAllApplications／loadMyApplications／loadPendingApplications 未帶日期時的查詢範圍。 */
export function defaultDateLabel(tabIndex: number): string {
  return tabIndex === 0 ? '本月' : '不限日期';
}

/**
 * 篩選摘要的日期範圍文字。
 * 格式只含數字，固定使用 Angular 內建的 en-US locale，避免依賴未註冊的 zh-TW locale data（NG0701）。
 */
export function formatDateRangeLabel(start: Date, end: Date): string {
  const format = (date: Date) => formatDate(date, 'yyyy/MM/dd', 'en-US');
  return `${format(start)} – ${format(end)}`;
}

/** 將選擇器的結束日（當天 00:00）轉為查詢用的不含上界：隔天 00:00。 */
export function toExclusiveEndDate(end: Date): Date {
  return new Date(end.getFullYear(), end.getMonth(), end.getDate() + 1);
}

const SUBSIDY_LIST_TABS: readonly SubsidyListTab[] = ['all', 'mine', 'pending', 'outstanding'];

/** 分頁索引對應的清單類型（決定資料來源與「⋯」選單權限）。 */
export function subsidyListTabAt(index: number): SubsidyListTab {
  return SUBSIDY_LIST_TABS[index] ?? 'all';
}

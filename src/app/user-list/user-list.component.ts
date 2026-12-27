import { AsyncPipe, NgTemplateOutlet } from '@angular/common';
import { AfterViewInit, Component, ElementRef, inject, TemplateRef, ViewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { MatDividerModule } from '@angular/material/divider';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule } from '@angular/material/menu';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MatSort, MatSortModule } from '@angular/material/sort';
import { MatTableDataSource, MatTableModule } from '@angular/material/table';

import { FirestoreTimestampPipe } from '../pipes/firestore-timestamp.pipe';
import { User, UserService } from '../services/user.service';
import { openUserDetail } from '../user-detail/open-user-detail';
import {
  hasRemoteEligibility,
  indexUsers,
  isResigned,
  matchesRecommenderFilter,
  NO_RECOMMENDER,
  RecommenderFilterOptions,
  recommenderFilterOptions,
  recommenderFilterSummary,
  RecommenderLabel,
  recommenderLabels,
  remoteEligibilitySortKey,
} from '../utils/remote-work-recommendation';
import { AddUserDialogComponent } from './add-user-dialog.component';

@Component({
  selector: 'app-user-list',
  styleUrl: './user-list.component.scss',
  templateUrl: './user-list.component.html',
  standalone: true,
  imports: [
    AsyncPipe,
    FirestoreTimestampPipe,
    NgTemplateOutlet,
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
    'remoteWork',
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
    { value: 'remoteWork', label: '遠距資格' },
  ];
  readonly noRecommender = NO_RECOMMENDER;
  readonly hasRemoteEligibility = hasRemoteEligibility;

  private readonly userService = inject(UserService);
  private readonly dialog = inject(MatDialog);
  private readonly snackBar = inject(MatSnackBar);
  readonly isAdmin$ = this.userService.isAdmin$;
  readonly dataSource = new MatTableDataSource<User>();
  readonly trackByUid = (_index: number, user: User) => user.uid;
  loaded = false;
  @ViewChild(MatSort) sort?: MatSort;
  @ViewChild('recommenderTrigger', { read: ElementRef }) recommenderTrigger?: ElementRef<HTMLElement>;
  @ViewChild('mobileRecommenderTrigger', { read: ElementRef }) mobileRecommenderTrigger?: ElementRef<HTMLElement>;

  /** 目前使用者 UID：`list$` 第一筆固定是自己。 */
  currentUid: string | null = null;
  /** 推薦人篩選（本機篩選，不寫入偏好；離開頁面即重設）。 */
  selectedRecommenders: ReadonlySet<string> = new Set();
  hideResigned = false;
  filterOptions: RecommenderFilterOptions = { self: null, active: [], resigned: [] };
  /** 選單分組：我 → 在職推薦人 → 已離職推薦人 → 未設定推薦人（各組以分隔線隔開）。 */
  recommenderGroups: RecommenderMenuItem[][] = [];
  private usersById = new Map<string, User>();
  private labelsByUid = new Map<string, RecommenderLabel[]>();

  constructor() {
    this.dataSource.sortingDataAccessor = userSortValue;
    this.dataSource.filterPredicate = (user) =>
      matchesRecommenderFilter(user, this.selectedRecommenders) && !(this.hideResigned && isResigned(user));
    this.userService.list$.pipe(takeUntilDestroyed()).subscribe({
      next: (userList) => {
        this.currentUid = userList[0]?.uid ?? null;
        this.usersById = indexUsers(userList);
        this.labelsByUid = new Map(
          userList.map((user) => [user.uid!, recommenderLabels(user, this.usersById, this.currentUid)]),
        );
        this.filterOptions = recommenderFilterOptions(userList, this.currentUid);
        this.recommenderGroups = recommenderMenuGroups(this.filterOptions);
        this.pruneSelection();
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

  openAddUser() {
    this.dialog.open(AddUserDialogComponent, {
      width: '480px',
      maxWidth: 'calc(100vw - 32px)',
      maxHeight: '90dvh',
    });
  }

  openDetail(user: User) {
    openUserDetail(this.dialog, this.snackBar, user);
  }

  recommenderLabelsOf(user: User): RecommenderLabel[] {
    return this.labelsByUid.get(user.uid!) ?? [];
  }

  get recommenderSummary(): string {
    return recommenderFilterSummary(this.selectedRecommenders, this.usersById, this.currentUid);
  }

  get hasRecommenderFilter(): boolean {
    return this.selectedRecommenders.size > 0;
  }

  get visibleCount(): number {
    return this.dataSource.filteredData.length;
  }

  isRecommenderSelected(uid: string): boolean {
    return this.selectedRecommenders.has(uid);
  }

  /** 勾選即更新清單；選單維持開啟，可連續勾選。 */
  toggleRecommender(uid: string) {
    const next = new Set(this.selectedRecommenders);
    if (next.has(uid)) next.delete(uid);
    else next.add(uid);
    this.applyRecommenderFilter(next);
  }

  /** 清除後焦點回到觸發器（桌面／手機依目前可見者）。 */
  clearRecommenderFilter(restoreFocus = true) {
    this.applyRecommenderFilter(new Set());
    if (!restoreFocus) return;
    const target = [this.recommenderTrigger, this.mobileRecommenderTrigger]
      .map((ref) => ref?.nativeElement)
      .find((el) => el && el.offsetParent !== null);
    target?.focus();
  }

  toggleHideResigned() {
    this.hideResigned = !this.hideResigned;
    this.refreshFilter();
  }

  clearAllFilters() {
    this.hideResigned = false;
    this.clearRecommenderFilter();
  }

  /** 手機以共用底部面板呈現推薦人篩選；勾選仍即時套用，「完成」只關閉面板。 */
  openRecommenderSheet(template: TemplateRef<unknown>) {
    this.dialog.open(template, {
      panelClass: 'app-bottom-sheet-panel',
      width: '560px',
      maxWidth: 'calc(100vw - 32px)',
      maxHeight: '90dvh',
      restoreFocus: true,
    });
  }

  private applyRecommenderFilter(selected: ReadonlySet<string>) {
    this.selectedRecommenders = selected;
    this.refreshFilter();
  }

  private refreshFilter() {
    // filter 字串只用來觸發重算；實際條件由 filterPredicate 讀取元件狀態。
    this.dataSource.filter = [`hideResigned:${this.hideResigned}`, ...this.selectedRecommenders].join('|');
  }

  /** 推薦人從名單消失（例如對方取消推薦）時移除該條件，避免看不到卻仍生效。 */
  private pruneSelection() {
    if (!this.hasRecommenderFilter) return;
    const valid = new Set([
      NO_RECOMMENDER,
      ...(this.filterOptions.self ? [this.filterOptions.self.uid] : []),
      ...this.filterOptions.active.map((option) => option.uid),
      ...this.filterOptions.resigned.map((option) => option.uid),
    ]);
    const pruned = new Set([...this.selectedRecommenders].filter((uid) => valid.has(uid)));
    if (pruned.size !== this.selectedRecommenders.size) this.applyRecommenderFilter(pruned);
  }
}

export interface RecommenderMenuItem {
  uid: string;
  label: string;
  resigned: boolean;
}

export function recommenderMenuGroups(options: RecommenderFilterOptions): RecommenderMenuItem[][] {
  const toItem = (option: { uid: string; name: string; resigned: boolean }) => ({
    uid: option.uid,
    label: option.name,
    resigned: option.resigned,
  });
  return [
    options.self ? [{ uid: options.self.uid, label: `我（${options.self.name}）`, resigned: false }] : [],
    options.active.map(toItem),
    options.resigned.map(toItem),
    [{ uid: NO_RECOMMENDER, label: '未設定推薦人', resigned: false }],
  ];
}

/**
 * 同仁排序取值。
 * - 日期轉為毫秒，避免依物件字串比較。
 * - 離職者的生日在畫面上被遮蔽，排序也視為無值，不透露先後順序。
 * - 遠距資格依 WFH4.5 → WFH2 → N/A，同資格依姓名。
 * - 無值一律回傳 null，MatTableDataSource 會視為最小值（升冪在前、降冪在後）。
 */
export function userSortValue(user: User, property: string): string | number {
  if (property === 'remoteWork') {
    return remoteEligibilitySortKey(user);
  }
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

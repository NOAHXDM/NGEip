import { NgTemplateOutlet } from '@angular/common';
import { afterNextRender, Component, computed, ElementRef, inject, Injector, OnInit, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule } from '@angular/material/menu';
import { catchError, of } from 'rxjs';

import { telegramProfileUrl, User, UserService } from '../services/user.service';
import { ClockService } from '../services/clock.service';
import { DutyMonthlyService } from './duty-monthly.service';
import { DutyDay, DutyMonth } from './duty.models';
import {
  addMonths,
  ariaName,
  attemptErrorMessage,
  avatarChar,
  CalendarCell,
  dayDetail,
  DutyGroup,
  DutyPerson,
  filterGroups,
  filterOptions,
  filterSummary,
  filterTriggerLabel,
  groupByJobTitle,
  monthGrid,
  monthLabel,
  partialWarnings,
  shortDateLabel,
  syncErrorMessage,
  taipeiDate,
  toggleFilter,
  UNMAPPED_GROUP,
  weekdayLabel,
} from './duty-view';

type LoadState = 'loading' | 'ready' | 'readError';

interface SyncFeedback {
  /** 回饋所屬月份；只在檢視同一月份時顯示，重試也只會同步該月。 */
  month: string;
  kind: 'success' | 'error';
  message: string;
}

export const WEEK_HEADERS = ['週一', '週二', '週三', '週四', '週五', '週六', '週日'];
export const MINI_WEEK_HEADERS = ['一', '二', '三', '四', '五', '六', '日'];
const LONG_WEEKDAYS = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'];
/** 迷你月曆方向鍵：左右一天、上下一週；Home／End 由該週位置計算。 */
const ARROW_STEPS: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };

@Component({
  selector: 'app-duty-monthly',
  standalone: true,
  imports: [NgTemplateOutlet, MatButtonModule, MatIconModule, MatMenuModule],
  templateUrl: './duty-monthly.component.html',
  styleUrl: './duty-monthly.component.scss',
})
export class DutyMonthlyComponent implements OnInit {
  private readonly dutyService = inject(DutyMonthlyService);
  private readonly userService = inject(UserService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);
  private readonly clock = inject(ClockService);

  readonly weekHeaders = WEEK_HEADERS;
  readonly miniWeekHeaders = MINI_WEEK_HEADERS;
  readonly unmappedGroup = UNMAPPED_GROUP;
  readonly today = toSignal(this.clock.select(taipeiDate), { requireSync: true });
  readonly month = signal(this.today().slice(0, 7));
  readonly data = signal<DutyMonth | null>(null);
  readonly loadState = signal<LoadState>('loading');
  /** 同步中的月份（同時只允許一個同步）；切月後仍顯示實際同步的月份。 */
  readonly syncingMonth = signal<string | null>(null);
  readonly syncing = computed(() => this.syncingMonth() !== null);
  readonly syncingLabel = computed(() => {
    const month = this.syncingMonth();
    return month ? monthLabel(month) : '';
  });
  private readonly feedbackState = signal<SyncFeedback | null>(null);
  /** 目前檢視月份的同步回饋；其他月份的結果不顯示在此月。 */
  readonly syncFeedback = computed(() => {
    const feedback = this.feedbackState();
    return feedback?.month === this.month() ? feedback : null;
  });
  readonly partialDismissed = signal(false);
  readonly selected = signal<ReadonlySet<string>>(new Set());
  readonly selectedDate = signal<string | null>(this.today());

  readonly isAdmin = toSignal(this.userService.isAdmin$.pipe(catchError(() => of(false))), { initialValue: false });
  private readonly users = toSignal(
    this.userService.list$.pipe(catchError(() => of([] as User[]))),
    { initialValue: [] as User[] },
  );
  private readonly usersByUid = computed(() => new Map(this.users().map((u) => [u.uid, u])));

  readonly monthTitle = computed(() => monthLabel(this.month()));
  readonly cells = computed(() => monthGrid(this.month()));
  readonly dayMap = computed(() => new Map((this.data()?.days ?? []).map((d) => [d.id, d])));
  readonly state = computed(() => this.data()?.state ?? null);
  readonly synced = computed(() => !!this.state()?.lastSyncedAt);
  readonly lastAttemptFailed = computed(() => this.state()?.lastAttempt?.ok === false);
  readonly options = computed(() => filterOptions(this.data()?.days ?? []));
  readonly triggerLabel = computed(() => filterTriggerLabel(this.selected()));
  readonly summaryLabel = computed(() => `${this.monthTitle()} · ${filterSummary(this.selected())}`);
  readonly unmapped = computed(() => this.state()?.unmappedNicknames ?? []);
  readonly warnings = computed(() => partialWarnings(this.state(), this.month()));
  readonly lastSyncedLabel = computed(() => {
    const state = this.state();
    if (!state?.lastSyncedAt) return '';
    return `上次同步 ${this.formatTime(state.lastSyncedAt.toDate())} · ${this.actorName(state.syncedBy)}`;
  });
  /** 所選職能當月都沒有 on-call 人員。 */
  readonly noFilterResults = computed(() => {
    const selected = this.selected();
    if (!selected.size || !this.synced()) return false;
    return (this.data()?.days ?? []).every((day) => filterGroups(groupByJobTitle(day), selected).length === 0);
  });
  /** 手機迷你月曆：每週一列，月份前後以空格留白。 */
  readonly miniWeeks = computed(() => {
    const cells = this.cells();
    const weeks: CalendarCell[][] = [];
    for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
    return weeks;
  });
  /** roving tabindex：方向鍵移動的焦點日期；未移動過時跟著選取日期。 */
  private readonly focusedDate = signal<string | null>(null);
  readonly miniFocusDate = computed(() => {
    const focused = this.focusedDate();
    if (focused?.startsWith(this.month())) return focused;
    const selected = this.selectedDate();
    return selected?.startsWith(this.month()) ? selected : `${this.month()}-01`;
  });
  readonly detail = computed(() => {
    const date = this.selectedDate();
    if (!date || !date.startsWith(this.month())) return null;
    const day = this.dayMap().get(date);
    return { date, day: day ?? null, isDayOff: day?.isDayOff === true, view: day ? dayDetail(day, this.selected()) : null };
  });

  readonly shortDateLabel = shortDateLabel;
  readonly avatarChar = avatarChar;

  ngOnInit(): void {
    void this.load();
  }

  async load(): Promise<void> {
    const month = this.month();
    this.loadState.set('loading');
    try {
      const data = await this.dutyService.getMonth(month);
      if (month !== this.month()) return; // 已切到其他月份
      this.data.set(data);
      this.loadState.set('ready');
    } catch {
      if (month !== this.month()) return;
      this.data.set(null);
      this.loadState.set('readError');
    }
  }

  shiftMonth(delta: number): void {
    this.setMonth(addMonths(this.month(), delta));
  }

  goToday(): void {
    this.setMonth(this.today().slice(0, 7));
    this.selectedDate.set(this.today());
  }

  private setMonth(month: string): void {
    if (month === this.month()) return;
    this.month.set(month);
    this.data.set(null);
    this.partialDismissed.set(false);
    this.focusedDate.set(null);
    this.selectedDate.set(this.today().startsWith(month) ? this.today() : `${month}-01`);
    void this.load();
  }

  toggle(key: string): void {
    this.selected.set(toggleFilter(this.selected(), key));
  }

  isChecked(key: string): boolean {
    return key === 'all' ? this.selected().size === 0 : this.selected().has(key);
  }

  selectDate(cell: CalendarCell): void {
    if (cell.inMonth) this.selectedDate.set(cell.date);
  }

  /** 手機迷你月曆：點選或 Enter／Space 選取，下方當日詳情隨之更新。 */
  selectMiniDate(cell: CalendarCell): void {
    if (!cell.inMonth) return;
    this.selectedDate.set(cell.date);
    this.focusedDate.set(cell.date);
  }

  /** 方向鍵只移動焦點（不選取），避免 aria-live 詳情每移一格就朗讀；超出月份時停在月初或月底。 */
  onMiniKeydown(event: KeyboardEvent, cell: CalendarCell): void {
    const days = this.cells().filter((c) => c.inMonth);
    const index = days.findIndex((c) => c.date === cell.date);
    if (index < 0) return;
    const weekday = (new Date(`${cell.date}T00:00:00Z`).getUTCDay() + 6) % 7;
    let target: number;
    if (event.key in ARROW_STEPS) target = index + ARROW_STEPS[event.key];
    else if (event.key === 'Home') target = index - weekday;
    else if (event.key === 'End') target = index + (6 - weekday);
    else return;
    event.preventDefault();
    const date = days[Math.min(Math.max(target, 0), days.length - 1)].date;
    this.focusedDate.set(date);
    afterNextRender(
      () => this.host.nativeElement.querySelector<HTMLElement>(`.mini-grid [data-date="${date}"]`)?.focus(),
      { injector: this.injector },
    );
  }

  /** 迷你月曆的人數：符合目前職能篩選的 on-call 人員，同一天同一人只算一次（uid，未對應以原文）。 */
  dayCount(date: string): number {
    const keys = new Set<string>();
    for (const group of this.cellGroups(date)) {
      for (const person of group.people) keys.add(person.uid ? `uid:${person.uid}` : `label:${person.label.primary}`);
    }
    return keys.size;
  }

  /** 例如「12 月 11 日 星期五，今天，放假日，on-call 8 人」，不適用的部分省略。 */
  miniAriaLabel(cell: CalendarCell): string {
    const parts = [`${Number(cell.date.slice(5, 7))} 月 ${cell.day} 日 ${LONG_WEEKDAYS[new Date(`${cell.date}T00:00:00Z`).getUTCDay()]}`];
    if (cell.date === this.today()) parts.push('今天');
    if (this.dayOf(cell.date)?.isDayOff) parts.push('放假日');
    parts.push(`on-call ${this.dayCount(cell.date)} 人`);
    return parts.join('，');
  }

  async sync(): Promise<void> {
    if (this.syncing()) return;
    const month = this.month();
    this.syncingMonth.set(month);
    this.feedbackState.set(null);
    try {
      const result = await this.dutyService.sync(month);
      const unmapped = result.unmappedNicknames.length
        ? `未對應暱稱：${result.unmappedNicknames.join('、')}。`
        : '';
      this.feedbackState.set({
        month,
        kind: 'success',
        message: `同步完成：新增 ${result.added} 筆、更新 ${result.updated} 筆。${unmapped}`,
      });
      if (month === this.month()) {
        // 只重設同一月份的警告關閉狀態；使用者已切到別月時不影響該月。
        this.partialDismissed.set(false);
        await this.load();
      }
    } catch (error) {
      this.feedbackState.set({ month, kind: 'error', message: syncErrorMessage(error) });
      // 失敗後重讀，顯示伺服器端最新的 lastAttempt，舊資料保留。
      this.dutyService.invalidate(month);
      if (month === this.month()) await this.load();
    } finally {
      this.syncingMonth.set(null);
    }
  }

  dismissFeedback(): void {
    this.feedbackState.set(null);
  }

  /* ── 顯示 ── */

  dayOf(date: string): DutyDay | undefined {
    return this.dayMap().get(date);
  }

  cellGroups(date: string): DutyGroup[] {
    const day = this.dayOf(date);
    return day ? filterGroups(groupByJobTitle(day), this.selected()) : [];
  }

  cellAriaLabel(cell: CalendarCell): string {
    const day = this.dayOf(cell.date);
    const parts = [`${Number(cell.date.slice(5, 7))} 月 ${cell.day} 日${weekdayLabel(cell.date)}`];
    if (cell.date === this.today()) parts.push('今天');
    if (day?.isDayOff) parts.push('放假日');
    for (const group of this.cellGroups(cell.date)) {
      parts.push(`${group.key} ${group.people.map((p) => ariaName(p.label)).join('、')}`);
    }
    return parts.join('，');
  }

  telegramUrl(person: DutyPerson): string | null {
    if (!person.uid) return null;
    return telegramProfileUrl(this.usersByUid().get(person.uid)?.telegramUsername);
  }

  personAria(person: DutyPerson): string {
    return ariaName(person.label);
  }

  failureMessage(): string {
    const time = this.state()?.lastSyncedAt;
    const base = `同步失敗：${attemptErrorMessage(this.state()?.lastAttempt?.errorCode)}。`;
    return time ? `${base}目前顯示 ${this.formatTime(time.toDate())} 的資料。` : base;
  }

  emptyHint(): string {
    if (this.month() === addMonths(this.today().slice(0, 7), 1)) return '每月最後 7 天會自動同步下個月';
    return this.isAdmin() ? '可按「同步本月」同步這個月份' : '請聯繫管理員同步';
  }

  private actorName(actor: string | undefined): string {
    if (!actor || actor === 'schedule') return '排程';
    return this.usersByUid().get(actor)?.name ?? '管理員';
  }

  private formatTime(date: Date): string {
    const parts = new Intl.DateTimeFormat('zh-TW', {
      timeZone: 'Asia/Taipei', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
    }).formatToParts(date);
    const v = (t: string) => parts.find((p) => p.type === t)?.value ?? '';
    return `${v('month')}/${v('day')} ${v('hour')}:${v('minute')}`;
  }
}


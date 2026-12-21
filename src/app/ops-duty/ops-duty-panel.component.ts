import {
  afterNextRender,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  Injector,
  OnInit,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { MatIconModule } from '@angular/material/icon';
import { RouterLink } from '@angular/router';
import { catchError, firstValueFrom, of } from 'rxjs';

import { DutyMonthlyService } from '../duty/duty-monthly.service';
import { DutyDay, DutySyncState } from '../duty/duty.models';
import {
  ariaName,
  attemptErrorMessage,
  avatarChar,
  DutyPerson,
  infraPerson,
  panelStatus,
  PanelStatus,
  syncErrorMessage,
  taipeiDate,
} from '../duty/duty-view';
import { telegramProfileUrl, User, UserService } from '../services/user.service';
import { ClockService } from '../services/clock.service';

type ViewStatus = 'loading' | 'readError' | PanelStatus;

const TAIPEI_FULL_DATE = new Intl.DateTimeFormat('zh-TW', {
  timeZone: 'Asia/Taipei', dateStyle: 'full',
});

const TAIPEI_SHORT_DATE = new Intl.DateTimeFormat('zh-TW', {
  timeZone: 'Asia/Taipei', month: 'numeric', day: 'numeric', weekday: 'short',
});

function taipeiNoonOf(dateId: string): Date {
  return new Date(`${dateId}T12:00:00+08:00`);
}

interface ShiftView {
  key: 'earlyShift' | 'middleShift' | 'onCall';
  label: string;
  icon: string;
  people: DutyPerson[];
}

@Component({
  selector: 'app-ops-duty-panel',
  standalone: true,
  imports: [MatIconModule, RouterLink],
  templateUrl: './ops-duty-panel.component.html',
  styleUrl: './ops-duty-panel.component.scss',
})
export class OpsDutyPanelComponent implements OnInit {
  private readonly dutyService = inject(DutyMonthlyService);
  private readonly userService = inject(UserService);
  private readonly injector = inject(Injector);
  private readonly clock = inject(ClockService);
  private readonly destroyRef = inject(DestroyRef);

  readonly todayId = signal(taipeiDate());
  readonly day = signal<DutyDay | null>(null);
  readonly syncState = signal<DutySyncState | null>(null);
  readonly loading = signal(true);
  readonly readError = signal(false);
  readonly syncing = signal(false);
  readonly syncError = signal('');
  readonly isAdmin = toSignal(this.userService.isAdmin$.pipe(catchError(() => of(false))), { initialValue: false });
  readonly telegramByUid = signal<Record<string, string>>({});
  /** 桌面側欄（≥1200px）預設展開完整班表；單欄版面（<1200px）預設只顯示收合摘要卡。 */
  readonly expanded = signal(OpsDutyPanelComponent.isWideLayout());

  readonly view = computed<{ status: ViewStatus; failureNotice: boolean }>(() => {
    if (this.loading()) return { status: 'loading', failureNotice: false };
    if (this.readError()) return { status: 'readError', failureNotice: false };
    return panelStatus(this.day(), this.syncState());
  });

  /**
   * 收合摘要的狀態文字；有班表時為空字串，改由各班別完整列出姓名。
   * 姓名屬於需完整辨識的內容，不以「等 N 人」截斷。
   */
  readonly summaryStatus = computed(() => {
    switch (this.view().status) {
      case 'loading': return '正在載入…';
      case 'readError': return '載入失敗，展開重試';
      case 'notSynced': return this.isAdmin() ? '尚未同步，展開後可同步本月' : '尚未同步，請聯繫管理員同步';
      case 'syncFailed': return '同步失敗，展開查看';
      case 'empty': return '今日無班表資料';
      default: return '';
    }
  });

  /** 頁首日期，例如「2026年12月11日 星期五」。 */
  readonly dateLabel = computed(() => TAIPEI_FULL_DATE.format(taipeiNoonOf(this.todayId())));

  /** 收合摘要頁首的精簡日期（台北時區），例如「11/30（週一）」。 */
  readonly shortDate = computed(() => TAIPEI_SHORT_DATE.format(taipeiNoonOf(this.todayId())));

  /** 班別清單（早班、中班、On-call），供收合摘要、展開班表與讀屏標籤共用。 */
  readonly shifts = computed<ShiftView[]>(() => {
    const day = this.day();
    if (!day || this.view().status !== 'roster') return [];
    const people = (names: string[]) => names.map((name) => infraPerson(day, name));
    return [
      { key: 'earlyShift', label: '早班', icon: 'wb_sunny', people: people(day.infraEarly) },
      { key: 'middleShift', label: '中班', icon: 'wb_twilight', people: people(day.infraMiddle) },
      { key: 'onCall', label: 'On-call', icon: 'phone_in_talk', people: people(day.infraOnCall) },
    ];
  });

  /** 讀屏標籤朗讀完整班表（暱稱（姓名）），與畫面上的摘要內容一致。 */
  readonly summaryAriaLabel = computed(() => {
    const status = this.summaryStatus();
    if (status) return `今日值班，${status}`;
    const shifts = this.shifts()
      .map((s) => `${s.label} ${s.people.length ? s.people.map((p) => ariaName(p.label)).join('、') : '無'}`)
      .join('；');
    return `今日值班，${shifts}`;
  });

  readonly lastSyncedLabel = computed(() => {
    const at = this.syncState()?.lastSyncedAt;
    if (!at) return '尚未同步';
    const parts = new Intl.DateTimeFormat('zh-TW', {
      timeZone: 'Asia/Taipei', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
    }).formatToParts(at.toDate());
    const v = (t: string) => parts.find((p) => p.type === t)?.value ?? '';
    return `上次同步 ${v('month')}/${v('day')} ${v('hour')}:${v('minute')}`;
  });

  readonly failureText = computed(() =>
    this.syncError() || `同步失敗：${attemptErrorMessage(this.syncState()?.lastAttempt?.errorCode)}`,
  );

  readonly ariaName = ariaName;
  readonly avatarChar = avatarChar;

  private readonly summaryButton = viewChild<ElementRef<HTMLButtonElement>>('summaryButton');
  private readonly closeButton = viewChild<ElementRef<HTMLButtonElement>>('closeButton');

  ngOnInit(): void {
    this.clock
      .select(taipeiDate)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((today) => {
        this.todayId.set(today);
        void this.refresh();
      });
  }

  async refresh(): Promise<void> {
    const requestedDay = this.todayId();
    const isStale = () => requestedDay !== this.todayId();
    this.loading.set(true);
    this.readError.set(false);
    try {
      const [result, users] = await Promise.all([
        this.dutyService.getDay(requestedDay),
        firstValueFrom(this.userService.list$).catch(() => [] as User[]),
      ]);
      if (isStale()) return;
      this.day.set(result.day);
      this.syncState.set(result.state);
      this.telegramByUid.set(
        Object.fromEntries(
          users
            .filter((user) => user.uid && telegramProfileUrl(user.telegramUsername))
            .map((user) => [user.uid!, user.telegramUsername!]),
        ),
      );
    } catch {
      if (isStale()) return;
      this.day.set(null);
      this.syncState.set(null);
      this.readError.set(true);
    } finally {
      if (!isStale()) this.loading.set(false);
    }
  }

  /** 管理員同步本月；成功後清除該月快取並重讀日文件與月狀態。 */
  async syncMonth(): Promise<void> {
    if (this.syncing()) return;
    this.syncing.set(true);
    this.syncError.set('');
    try {
      await this.dutyService.sync(this.todayId().slice(0, 7));
      await this.refresh();
    } catch (error) {
      this.syncError.set(syncErrorMessage(error));
      await this.refresh();
    } finally {
      this.syncing.set(false);
    }
  }

  /** 摘要列切換展開。桌面展開後摘要列會隱藏，焦點改交給面板的收合鈕，避免掉到 body。 */
  toggle(): void {
    this.expanded.set(!this.expanded());
    afterNextRender(
      () => {
        const summary = this.summaryButton()?.nativeElement;
        if (summary && !summary.offsetParent) {
          this.closeButton()?.nativeElement.focus();
        }
      },
      { injector: this.injector },
    );
  }

  /** 關閉只收合回摘要列，不移除面板；摘要列可再次展開，焦點回到摘要列。 */
  close(): void {
    this.expanded.set(false);
    // 摘要列在收合後才顯示，需等下一次渲染再移交焦點（應用為 zoneless）。
    afterNextRender(() => this.summaryButton()?.nativeElement.focus(), {
      injector: this.injector,
    });
  }

  private static isWideLayout(): boolean {
    return (
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(min-width: 1200px)').matches
    );
  }

  /** Telegram 連到同步快照 UID 對應的現行帳號；無唯一 UID 或無可用帳號時為純文字 chip。 */
  telegramUrl(person: DutyPerson): string | null {
    return person.uid ? telegramProfileUrl(this.telegramByUid()[person.uid]) : null;
  }
}

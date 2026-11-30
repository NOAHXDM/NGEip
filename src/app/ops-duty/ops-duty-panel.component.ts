import {
  afterNextRender,
  Component,
  computed,
  ElementRef,
  inject,
  Injector,
  OnInit,
  signal,
  viewChild,
} from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { firstValueFrom } from 'rxjs';

import {
  normalizeTelegramUsername,
  TELEGRAM_USERNAME_PATTERN,
  telegramProfileUrl,
  UserService,
} from '../services/user.service';
import { DutyRoster, DutyRosterService } from './duty-roster.service';

@Component({
  selector: 'app-ops-duty-panel',
  standalone: true,
  imports: [MatIconModule],
  templateUrl: './ops-duty-panel.component.html',
  styleUrl: './ops-duty-panel.component.scss',
})
export class OpsDutyPanelComponent implements OnInit {
  private readonly rosterService = inject(DutyRosterService);
  private readonly userService = inject(UserService);
  private readonly injector = inject(Injector);

  readonly roster = signal<DutyRoster | null>(null);
  readonly loading = signal(true);
  readonly errorMessage = signal('');
  /** 桌面側欄（≥1200px）預設展開完整班表；單欄版面（<1200px）預設只顯示收合摘要卡。 */
  readonly expanded = signal(OpsDutyPanelComponent.isWideLayout());
  /**
   * 收合摘要的狀態文字；有班表時為空字串，改由各班別完整列出姓名。
   * 姓名屬於需完整辨識的內容，不以「等 N 人」截斷（ui-ux-pro-max：Essential Text Truncation）。
   */
  readonly summaryStatus = computed(() => {
    if (this.loading()) return '正在載入…';
    if (this.errorMessage()) return '載入失敗，展開重試';
    return '';
  });

  /** 收合摘要頁首的精簡日期（台北時區），例如「11/30（週一）」；於元件建立時計算，與班表載入時點一致。 */
  readonly shortDate = new Intl.DateTimeFormat('zh-TW', {
    timeZone: 'Asia/Taipei',
    month: 'numeric',
    day: 'numeric',
    weekday: 'short',
  }).format(new Date());

  /** 班別清單（早班、中班、On-call），供收合摘要、展開班表與讀屏標籤共用。 */
  readonly shifts = computed(() => {
    const data = this.roster();
    if (!data) return [];
    return [
      { key: 'earlyShift', label: '早班', icon: 'wb_sunny', names: data.earlyShift },
      { key: 'middleShift', label: '中班', icon: 'wb_twilight', names: data.middleShift },
      { key: 'onCall', label: 'On-call', icon: 'phone_in_talk', names: data.onCall },
    ];
  });

  /** 讀屏標籤朗讀完整班表，與畫面上的摘要內容一致。 */
  readonly summaryAriaLabel = computed(() => {
    const status = this.summaryStatus();
    if (status) return `今日值班，${status}`;
    const shifts = this.shifts()
      .map((s) => `${s.label} ${s.names.length ? s.names.join('、') : '無'}`)
      .join('；');
    return `今日值班，${shifts}`;
  });

  private readonly summaryButton =
    viewChild<ElementRef<HTMLButtonElement>>('summaryButton');
  private readonly closeButton =
    viewChild<ElementRef<HTMLButtonElement>>('closeButton');
  readonly telegramByName = signal<Record<string, string>>({});

  ngOnInit(): void {
    void this.refresh();
  }

  async refresh(): Promise<void> {
    this.loading.set(true);
    this.errorMessage.set('');
    try {
      const [roster, users] = await Promise.all([
        this.rosterService.loadToday(),
        firstValueFrom(this.userService.list$).catch(() => []),
      ]);
      this.roster.set(roster);
      this.telegramByName.set(
        Object.fromEntries(
          users
            .map((user) => [
              user.name,
              normalizeTelegramUsername(user.telegramUsername),
            ])
            .filter((entry) => TELEGRAM_USERNAME_PATTERN.test(entry[1])),
        ),
      );
    } catch (error) {
      this.roster.set(null);
      this.errorMessage.set(
        error instanceof Error ? error.message : '班表載入失敗，請稍後再試',
      );
    } finally {
      this.loading.set(false);
    }
  }

  /**
   * 摘要列切換展開。桌面展開後摘要列會隱藏，焦點改交給面板的收合鈕，避免掉到 body。
   */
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

  /**
   * 關閉只收合回摘要列，不移除面板；摘要列可再次展開，焦點回到摘要列。
   */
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

  telegramUrl(name: string): string | null {
    return telegramProfileUrl(this.telegramByName()[name]);
  }
}

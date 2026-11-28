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
  /** 桌面側欄（≥1200px）預設展開完整班表；單欄版面（<1200px）預設只顯示摘要列。 */
  readonly expanded = signal(OpsDutyPanelComponent.isWideLayout());
  /**
   * 摘要列固定一行（v10 稿「早班 林子安」）：早班超過兩人時只列前兩位並註明總人數，
   * 完整名單留在讀屏標籤與展開後的班表。
   */
  readonly summaryText = computed(() => {
    if (this.loading()) return '正在載入…';
    if (this.errorMessage()) return '載入失敗，展開重試';
    const early = this.roster()?.earlyShift ?? [];
    if (!early.length) return '早班 無';
    return early.length > 2
      ? `早班 ${early.slice(0, 2).join('、')} 等 ${early.length} 人`
      : `早班 ${early.join('、')}`;
  });

  readonly summaryAriaLabel = computed(() => {
    const early = this.roster()?.earlyShift ?? [];
    return this.loading() || this.errorMessage() || !early.length
      ? `今日值班，${this.summaryText()}`
      : `今日值班，早班 ${early.join('、')}`;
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

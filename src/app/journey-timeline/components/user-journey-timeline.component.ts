import { DatePipe, DecimalPipe } from '@angular/common';
import { Component, DestroyRef, Input, OnChanges, SimpleChanges, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatSnackBar, MatSnackBarModule } from '@angular/material/snack-bar';
import { Observable, defaultIfEmpty, firstValueFrom } from 'rxjs';

import { AttachmentListComponent } from '../../attachments/attachment-list.component';
import { SubsidyType } from '../../services/subsidy.service';
import { UserService } from '../../services/user.service';
import { JourneyDeleteConfirmDialogComponent } from '../dialogs/journey-delete-confirm-dialog.component';
import { JourneyEventDialogComponent } from '../dialogs/journey-event-dialog.component';
import {
  JourneyEventDialogResult,
  JourneyEventPermissions,
  JourneyTimelineItem,
  UserJourneyEvent,
} from '../models/journey-timeline.models';
import { JourneyEventService } from '../services/journey-event.service';
import { JourneyTimelineService, JourneyTimelineSession } from '../services/journey-timeline.service';

@Component({
  selector: 'app-user-journey-timeline',
  standalone: true,
  imports: [
    DatePipe,
    DecimalPipe,
    MatButtonModule,
    MatButtonToggleModule,
    MatDialogModule,
    MatIconModule,
    MatSnackBarModule,
    AttachmentListComponent,
  ],
  templateUrl: './user-journey-timeline.component.html',
  styleUrl: './user-journey-timeline.component.scss',
})
export class UserJourneyTimelineComponent implements OnChanges {
  private static readonly LOCALIZED_MESSAGE = /[\u4e00-\u9fff]/;

  @Input({ required: true }) userId!: string;
  @Input({ required: true }) eventPermissions!: JourneyEventPermissions;
  /** 放在已有標題的容器（如報告展開面板）時設為 false，避免重複標題。 */
  @Input() showHeading = true;

  readonly items = signal<JourneyTimelineItem[]>([]);
  readonly loading = signal(false);
  readonly loadingMore = signal(false);
  readonly hasMore = signal(false);
  readonly error = signal('');
  readonly eventActionPending = signal(false);
  /** 來源篩選只作用於已載入資料，不額外讀取 Firestore。 */
  readonly filter = signal<JourneyTimelineFilter>('all');
  readonly groupedItems = computed(() => groupTimelineByYear(this.items(), this.filter()));
  private session?: JourneyTimelineSession;
  private sessionGeneration = 0;
  private actorUid = '';
  private readonly destroyRef = inject(DestroyRef);
  private readonly timeline = inject(JourneyTimelineService);
  private readonly events = inject(JourneyEventService);
  private readonly users = inject(UserService);
  private readonly dialog = inject(MatDialog);
  private readonly snackBar = inject(MatSnackBar);

  constructor() {
    this.users.currentUser$
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((user) => this.actorUid = user?.uid ?? '');
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['userId'] && this.userId) void this.reload();
  }

  async reload(): Promise<void> {
    const generation = ++this.sessionGeneration;
    const session = this.timeline.createSession(this.userId);
    this.session = session;
    this.items.set([]);
    this.hasMore.set(false);
    this.loadingMore.set(false);
    this.loading.set(true);
    this.error.set('');
    try {
      const page = await this.timeline.loadNext(session);
      if (!this.isCurrentSession(session, generation)) return;
      this.items.set(page.items);
      this.hasMore.set(page.hasMore);
    } catch (error) {
      if (!this.isCurrentSession(session, generation)) return;
      console.error('使用者歷程載入失敗', error);
      this.error.set('歷程資料暫時無法載入，請稍後重試。');
    } finally {
      if (this.isCurrentSession(session, generation)) this.loading.set(false);
    }
  }

  async loadMore(): Promise<void> {
    if (!this.session || this.loadingMore() || !this.hasMore()) return;
    const session = this.session;
    const generation = this.sessionGeneration;
    this.loadingMore.set(true);
    this.error.set('');
    try {
      const page = await this.timeline.loadNext(session);
      if (!this.isCurrentSession(session, generation)) return;
      this.items.update((items) => [...items, ...page.items]);
      this.hasMore.set(page.hasMore);
    } catch (error) {
      if (!this.isCurrentSession(session, generation)) return;
      console.error('更早歷程載入失敗', error);
      this.error.set('更早的歷程暫時無法載入，請重試。');
    } finally {
      if (this.isCurrentSession(session, generation)) this.loadingMore.set(false);
    }
  }

  async openCreate(): Promise<void> {
    if (!this.eventPermissions.canCreate || this.eventActionPending()) return;
    const actorUid = this.requireActorUid();
    if (!actorUid) return;
    this.eventActionPending.set(true);
    try {
      const ref = this.dialog.open(JourneyEventDialogComponent, {
        data: { targetUserId: this.userId, actorUid, permissions: this.eventPermissions },
        width: '720px',
        maxWidth: '95vw',
      });
      const result = await this.afterClosed(ref.afterClosed());
      if (!this.isAlive()) return;
      if (result) await this.createEvent(result, actorUid);
    } finally {
      if (this.isAlive()) this.eventActionPending.set(false);
    }
  }

  async openEdit(event: UserJourneyEvent): Promise<void> {
    if (!this.eventPermissions.canUpdate || this.eventActionPending()) return;
    const actorUid = this.requireActorUid();
    if (!actorUid) return;
    this.eventActionPending.set(true);
    try {
      const ref = this.dialog.open(JourneyEventDialogComponent, {
        data: { targetUserId: this.userId, actorUid, event, permissions: this.eventPermissions },
        width: '720px',
        maxWidth: '95vw',
      });
      const result = await this.afterClosed(ref.afterClosed());
      if (!this.isAlive()) return;
      if (result) await this.updateEvent(event, result, actorUid);
    } finally {
      if (this.isAlive()) this.eventActionPending.set(false);
    }
  }

  async deleteEvent(event: UserJourneyEvent): Promise<void> {
    if (!this.eventPermissions.canDelete || this.eventActionPending()) return;
    const actorUid = this.requireActorUid();
    if (!actorUid) return;
    this.eventActionPending.set(true);
    try {
      const confirmed = await this.afterClosed(this.dialog
        .open(JourneyDeleteConfirmDialogComponent, {
          data: { title: event.title },
          width: '420px',
          maxWidth: '92vw',
        })
        .afterClosed());
      if (!this.isAlive()) return;
      if (!confirmed) return;
      try {
        await this.events.delete(event, actorUid);
        if (!this.isAlive()) return;
        this.snackBar.open('事件已刪除', '關閉', { duration: 3000 });
        await this.reload();
      } catch (error) {
        if (!this.isAlive()) return;
        this.showError(error);
      }
    } finally {
      if (this.isAlive()) this.eventActionPending.set(false);
    }
  }

  statusLabel(status?: string): string {
    return status === 'approved' ? '已核准' : status === 'rejected' ? '已拒絕' : '待審核';
  }

  timelineIcon(item: JourneyTimelineItem): string {
    if (item.source === 'event') return 'event_note';
    switch (item.subsidyType) {
      case SubsidyType.Laptop:
        return 'laptop_mac';
      case SubsidyType.HealthCheck:
        return 'health_and_safety';
      case SubsidyType.Training:
        return 'school';
      case SubsidyType.AITool:
        return 'smart_toy';
      case SubsidyType.Travel:
        return 'flight_takeoff';
      default:
        return 'payments';
    }
  }

  private async createEvent(result: JourneyEventDialogResult, actorUid: string): Promise<void> {
    try {
      await this.events.create(result.input, actorUid, result.files);
      this.snackBar.open('事件已建立', '關閉', { duration: 3000 });
      await this.reload();
    } catch (error) {
      this.showError(error);
    }
  }

  private async updateEvent(event: UserJourneyEvent, result: JourneyEventDialogResult, actorUid: string): Promise<void> {
    try {
      await this.events.update(event, result.input, actorUid, result.files, result.removedAttachmentIds);
      this.snackBar.open('事件已更新', '關閉', { duration: 3000 });
      await this.reload();
    } catch (error) {
      this.showError(error);
    }
  }

  private showError(error: unknown): void {
    this.snackBar.open(this.localizedErrorMessage(error), '關閉', { duration: 5000 });
  }

  /**
   * GitHub issue #27：JourneyEventService 已將所有可預期的失敗轉成繁中訊息，
   * 但非預期錯誤（Firebase SDK、瀏覽器 API）的 message 是英文技術字串，
   * 直接彈到 snackbar 既無法閱讀，也會把 Firestore 規則細節洩漏給使用者。
   * 以是否含中文字元判斷訊息是否已在地化，未在地化者記錄後改用通用提示。
   */
  private localizedErrorMessage(error: unknown): string {
    const message = error instanceof Error ? error.message : '';
    if (UserJourneyTimelineComponent.LOCALIZED_MESSAGE.test(message)) return message;
    console.error('使用者歷程操作失敗', error);
    return '操作失敗，請稍後重試。';
  }

  private requireActorUid(): string | null {
    if (this.actorUid) return this.actorUid;
    this.snackBar.open('登入狀態確認中，請稍後再試。', '關閉', { duration: 3000 });
    return null;
  }

  private afterClosed<T>(closed$: Observable<T | undefined>): Promise<T | undefined> {
    return firstValueFrom(closed$.pipe(
      takeUntilDestroyed(this.destroyRef),
      defaultIfEmpty(undefined)
    ));
  }

  /**
   * GitHub issue #27：目前 reload() 每次都同時換掉 session 物件與遞增 generation，
   * 兩個條件恆等價。刻意保留雙重比對，讓未來若改為重用 session（例如快取回填）
   * 時，generation 仍能單獨識別出已被取代的載入批次。
   */
  private isCurrentSession(session: JourneyTimelineSession, generation: number): boolean {
    return this.isAlive() && this.session === session && this.sessionGeneration === generation;
  }

  private isAlive(): boolean {
    return !this.destroyRef.destroyed;
  }
}

export type JourneyTimelineFilter = 'all' | JourneyTimelineItem['source'];

export interface JourneyTimelineYearGroup {
  year: string;
  items: JourneyTimelineItem[];
}

/** 依來源篩選並以年份分組，保留原本的新到舊順序；年份以 UTC 計算，與畫面日期一致。 */
export function groupTimelineByYear(
  items: readonly JourneyTimelineItem[],
  filter: JourneyTimelineFilter,
): JourneyTimelineYearGroup[] {
  const groups: JourneyTimelineYearGroup[] = [];
  for (const item of items) {
    if (filter !== 'all' && item.source !== filter) continue;
    const year = String(item.occurredAt.toDate().getUTCFullYear());
    const last = groups[groups.length - 1];
    if (last?.year === year) last.items.push(item);
    else groups.push({ year, items: [item] });
  }
  return groups;
}

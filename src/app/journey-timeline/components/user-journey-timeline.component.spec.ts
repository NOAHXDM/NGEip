import { Timestamp } from '@angular/fire/firestore';
import { TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { Subject, of } from 'rxjs';

import { SubsidyType } from '../../services/subsidy.service';
import { UserService } from '../../services/user.service';
import { JourneyEventDialogResult, JourneyTimelineItem, UserJourneyEvent } from '../models/journey-timeline.models';
import { JourneyEventService } from '../services/journey-event.service';
import { JourneyTimelineService } from '../services/journey-timeline.service';
import { UserJourneyTimelineComponent, groupTimelineByYear } from './user-journey-timeline.component';

function item(sourceId: string, millis: number, subsidyType?: SubsidyType): JourneyTimelineItem {
  if (!subsidyType) {
    return {
      source: 'event',
      sourceId,
      occurredAt: Timestamp.fromMillis(millis),
      title: sourceId,
      attachments: [],
      event: journeyEvent(),
    };
  }
  return {
    source: 'subsidy',
    sourceId,
    occurredAt: Timestamp.fromMillis(millis),
    title: sourceId,
    subsidyType,
    attachments: [],
  };
}

function journeyEvent(): UserJourneyEvent {
  return {
    id: 'event-1',
    targetUserId: 'u1',
    eventDate: Timestamp.now(),
    title: '待刪事件',
    content: '內容',
    attachments: [],
    createdBy: 'admin',
    createdAt: Timestamp.now(),
    updatedBy: 'admin',
    updatedAt: Timestamp.now(),
    lastAuditId: 'audit-1',
    deleteAuditId: 'audit-delete',
  };
}

describe('UserJourneyTimelineComponent', () => {
  function createComponent(currentUser$ = of<{ uid?: string } | null>({ uid: 'admin' })) {
    const dialog = jasmine.createSpyObj<MatDialog>('MatDialog', ['open']);
    const events = jasmine.createSpyObj<JourneyEventService>('JourneyEventService', ['create', 'update', 'delete']);
    const timeline = jasmine.createSpyObj<JourneyTimelineService>('JourneyTimelineService', ['createSession', 'loadNext']);
    const snackBar = jasmine.createSpyObj<MatSnackBar>('MatSnackBar', ['open']);
    events.create.and.resolveTo('event-new');
    events.update.and.resolveTo();
    events.delete.and.resolveTo();
    timeline.createSession.and.returnValue({
      userId: 'u1',
      events: { buffer: [], done: true },
      subsidies: { buffer: [], done: true },
    });
    timeline.loadNext.and.resolveTo({ items: [], hasMore: false });
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        { provide: JourneyTimelineService, useValue: timeline },
        { provide: JourneyEventService, useValue: events },
        { provide: UserService, useValue: { currentUser$ } },
        { provide: MatDialog, useValue: dialog },
        { provide: MatSnackBar, useValue: snackBar },
      ],
    });
    return {
      component: TestBed.runInInjectionContext(() => new UserJourneyTimelineComponent()),
      dialog,
      events,
      snackBar,
      timeline,
    };
  }

  it('五種補助類型會對應不同 icon', () => {
    const { component } = createComponent();

    expect(component.timelineIcon(item('laptop', 1, SubsidyType.Laptop))).toBe('laptop_mac');
    expect(component.timelineIcon(item('health', 1, SubsidyType.HealthCheck))).toBe('health_and_safety');
    expect(component.timelineIcon(item('training', 1, SubsidyType.Training))).toBe('school');
    expect(component.timelineIcon(item('ai', 1, SubsidyType.AITool))).toBe('smart_toy');
    expect(component.timelineIcon(item('travel', 1, SubsidyType.Travel))).toBe('flight_takeoff');
  });

  it('事件使用事件 icon，未知補助使用 fallback icon', () => {
    const { component } = createComponent();

    expect(component.timelineIcon(item('event', 1))).toBe('event_note');
    expect(component.timelineIcon({ ...item('unknown', 1), source: 'subsidy', subsidyType: undefined })).toBe('payments');
  });

  it('依年份分組並保留新到舊順序', () => {
    const groups = groupTimelineByYear([
      item('2026-b', Date.UTC(2026, 10, 12), SubsidyType.Training),
      item('2026-a', Date.UTC(2026, 5, 30)),
      item('2023-a', Date.UTC(2023, 4, 1)),
    ], 'all');

    expect(groups.map((group) => group.year)).toEqual(['2026', '2023']);
    expect(groups[0].items.map((entry) => entry.sourceId)).toEqual(['2026-b', '2026-a']);
  });

  it('來源篩選只保留指定來源，篩選後無資料的年份不顯示', () => {
    const entries = [
      item('subsidy', Date.UTC(2026, 10, 12), SubsidyType.Laptop),
      item('event', Date.UTC(2023, 4, 1)),
    ];

    expect(groupTimelineByYear(entries, 'subsidy').map((group) => group.year)).toEqual(['2026']);
    expect(groupTimelineByYear(entries, 'event')[0].items[0].sourceId).toBe('event');
  });

  it('元件的 groupedItems 隨篩選即時更新且不重新讀取', () => {
    const { component } = createComponent();
    component.items.set([
      item('subsidy', Date.UTC(2026, 10, 12), SubsidyType.Laptop),
      item('event', Date.UTC(2026, 5, 30)),
    ]);

    component.filter.set('event');
    expect(component.groupedItems()[0].items.map((entry) => entry.sourceId)).toEqual(['event']);
    component.filter.set('all');
    expect(component.groupedItems()[0].items.length).toBe(2);
  });

  it('刪除事件在 Material Dialog 取消時不會呼叫刪除服務', async () => {
    const { component, dialog, events } = createComponent();
    component.userId = 'u1';
    component.eventPermissions = { canCreate: true, canUpdate: true, canDelete: true };
    dialog.open.and.returnValue({ afterClosed: () => of(false) } as never);

    await component.deleteEvent(journeyEvent());

    expect(dialog.open).toHaveBeenCalled();
    expect(events.delete).not.toHaveBeenCalled();
  });

  it('登入狀態 emit null 時不會因讀取 uid 拋出錯誤，並提示稍後再試', async () => {
    const { component, dialog, snackBar } = createComponent(of(null));
    component.userId = 'u1';
    component.eventPermissions = { canCreate: true, canUpdate: true, canDelete: true };

    await component.openCreate();

    expect(dialog.open).not.toHaveBeenCalled();
    expect(snackBar.open).toHaveBeenCalledOnceWith('登入狀態確認中，請稍後再試。', '關閉', { duration: 3000 });
  });

  it('loadMore 完成時若 session 已被 reload 取代，不會把舊頁資料附加到新清單', async () => {
    const { component, timeline } = createComponent();
    component.userId = 'u1';
    component.eventPermissions = { canCreate: true, canUpdate: true, canDelete: true };
    const firstSession = { userId: 'u1', events: { buffer: [], done: true }, subsidies: { buffer: [], done: true } };
    const secondSession = { userId: 'u1', events: { buffer: [], done: true }, subsidies: { buffer: [], done: true } };
    let resolveOldLoadMore!: (value: { items: JourneyTimelineItem[]; hasMore: boolean }) => void;
    let resolveReload!: (value: { items: JourneyTimelineItem[]; hasMore: boolean }) => void;
    timeline.createSession.and.returnValues(firstSession, secondSession);
    timeline.loadNext.and.returnValues(
      Promise.resolve({ items: [item('initial', 100)], hasMore: true }),
      new Promise((resolve) => { resolveOldLoadMore = resolve; }),
      new Promise((resolve) => { resolveReload = resolve; })
    );

    await component.reload();
    const oldLoadMore = component.loadMore();
    const reload = component.reload();
    resolveReload({ items: [item('fresh', 300)], hasMore: false });
    await reload;
    resolveOldLoadMore({ items: [item('stale-more', 50)], hasMore: false });
    await oldLoadMore;

    expect(component.items().map((value) => value.sourceId)).toEqual(['fresh']);
    expect(component.hasMore()).toBeFalse();
  });

  it('新增事件使用 firstValueFrom 等待 dialog 結果並送出', async () => {
    const closed$ = new Subject<JourneyEventDialogResult | undefined>();
    const { component, dialog, events } = createComponent();
    component.userId = 'u1';
    component.eventPermissions = { canCreate: true, canUpdate: true, canDelete: true };
    dialog.open.and.returnValue({ afterClosed: () => closed$.asObservable() } as never);
    const result: JourneyEventDialogResult = {
      input: {
        targetUserId: 'u1',
        eventDate: new Date('2026-06-23T00:00:00Z'),
        title: '新增事件',
        content: '內容',
      },
      files: [],
      removedAttachmentIds: [],
    };

    const pending = component.openCreate();
    closed$.next(result);
    closed$.complete();
    await pending;

    expect(events.create).toHaveBeenCalledOnceWith(result.input, 'admin', []);
  });

  it('新增事件 dialog 關閉串流未 emit 就完成時不會送出事件', async () => {
    const closed$ = new Subject<JourneyEventDialogResult | undefined>();
    const { component, dialog, events } = createComponent();
    component.userId = 'u1';
    component.eventPermissions = { canCreate: true, canUpdate: true, canDelete: true };
    dialog.open.and.returnValue({ afterClosed: () => closed$.asObservable() } as never);

    const pending = component.openCreate();
    closed$.complete();
    await pending;

    expect(events.create).not.toHaveBeenCalled();
    expect(component.eventActionPending()).toBeFalse();
  });

  it('新增事件進行中會阻擋第二次開啟，避免快速雙擊建立重複事件', async () => {
    const closed$ = new Subject<JourneyEventDialogResult | undefined>();
    const { component, dialog } = createComponent();
    component.userId = 'u1';
    component.eventPermissions = { canCreate: true, canUpdate: true, canDelete: true };
    dialog.open.and.returnValue({ afterClosed: () => closed$.asObservable() } as never);

    const pending = component.openCreate();
    await component.openCreate();

    expect(dialog.open).toHaveBeenCalledTimes(1);
    closed$.next(undefined);
    closed$.complete();
    await pending;
    expect(component.eventActionPending()).toBeFalse();
  });

  it('編輯事件使用 firstValueFrom 等待 dialog 結果並送出', async () => {
    const closed$ = new Subject<JourneyEventDialogResult | undefined>();
    const { component, dialog, events } = createComponent();
    const event = journeyEvent();
    component.userId = 'u1';
    component.eventPermissions = { canCreate: true, canUpdate: true, canDelete: true };
    dialog.open.and.returnValue({ afterClosed: () => closed$.asObservable() } as never);
    const result: JourneyEventDialogResult = {
      input: {
        targetUserId: 'u1',
        eventDate: new Date('2026-06-24T00:00:00Z'),
        title: '更新事件',
        content: '新內容',
      },
      files: [],
      removedAttachmentIds: ['old-file'],
    };

    const pending = component.openEdit(event);
    closed$.next(result);
    closed$.complete();
    await pending;

    expect(events.update).toHaveBeenCalledOnceWith(event, result.input, 'admin', [], ['old-file']);
  });

  it('服務拋出的繁中訊息會原樣顯示在 snackbar', async () => {
    const closed$ = new Subject<JourneyEventDialogResult | undefined>();
    const { component, dialog, events, snackBar } = createComponent();
    const event = journeyEvent();
    component.userId = 'u1';
    component.eventPermissions = { canCreate: true, canUpdate: true, canDelete: true };
    dialog.open.and.returnValue({ afterClosed: () => closed$.asObservable() } as never);
    events.update.and.rejectWith(new Error('事件已被其他人更新，請重新載入後再試。'));

    const pending = component.openEdit(event);
    closed$.next({
      input: {
        targetUserId: 'u1',
        eventDate: new Date('2026-06-24T00:00:00Z'),
        title: '更新事件',
        content: '新內容',
      },
      files: [],
      removedAttachmentIds: [],
    });
    closed$.complete();
    await pending;

    expect(snackBar.open).toHaveBeenCalledWith(
      '事件已被其他人更新，請重新載入後再試。', '關閉', { duration: 5000 });
  });

  it('未在地化的 Firebase 原始錯誤不會外洩，改用通用繁中提示', async () => {
    const closed$ = new Subject<JourneyEventDialogResult | undefined>();
    const { component, dialog, events, snackBar } = createComponent();
    const event = journeyEvent();
    component.userId = 'u1';
    component.eventPermissions = { canCreate: true, canUpdate: true, canDelete: true };
    dialog.open.and.returnValue({ afterClosed: () => closed$.asObservable() } as never);
    events.update.and.rejectWith(
      new Error('FirebaseError: Missing or insufficient permissions.'));
    spyOn(console, 'error');

    const pending = component.openEdit(event);
    closed$.next({
      input: {
        targetUserId: 'u1',
        eventDate: new Date('2026-06-24T00:00:00Z'),
        title: '更新事件',
        content: '新內容',
      },
      files: [],
      removedAttachmentIds: [],
    });
    closed$.complete();
    await pending;

    expect(snackBar.open).toHaveBeenCalledWith('操作失敗，請稍後重試。', '關閉', { duration: 5000 });
    expect(snackBar.open).not.toHaveBeenCalledWith(
      jasmine.stringContaining('insufficient permissions'), jasmine.anything(), jasmine.anything());
  });

  it('刪除事件失敗時非 Error 例外也會顯示通用繁中提示', async () => {
    const closed$ = new Subject<boolean | undefined>();
    const { component, dialog, events, snackBar } = createComponent();
    const event = journeyEvent();
    component.userId = 'u1';
    component.eventPermissions = { canCreate: true, canUpdate: true, canDelete: true };
    dialog.open.and.returnValue({ afterClosed: () => closed$.asObservable() } as never);
    events.delete.and.rejectWith('permission-denied' as never);
    spyOn(console, 'error');

    const pending = component.deleteEvent(event);
    closed$.next(true);
    closed$.complete();
    await pending;

    expect(snackBar.open).toHaveBeenCalledWith('操作失敗，請稍後重試。', '關閉', { duration: 5000 });
  });

  it('編輯事件進行中會阻擋第二次開啟', async () => {
    const closed$ = new Subject<JourneyEventDialogResult | undefined>();
    const { component, dialog } = createComponent();
    const event = journeyEvent();
    component.userId = 'u1';
    component.eventPermissions = { canCreate: true, canUpdate: true, canDelete: true };
    dialog.open.and.returnValue({ afterClosed: () => closed$.asObservable() } as never);

    const pending = component.openEdit(event);
    await component.openEdit(event);

    expect(dialog.open).toHaveBeenCalledTimes(1);
    closed$.next(undefined);
    closed$.complete();
    await pending;
    expect(component.eventActionPending()).toBeFalse();
  });
});

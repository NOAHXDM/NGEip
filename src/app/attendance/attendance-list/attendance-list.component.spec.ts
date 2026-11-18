import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { of } from 'rxjs';

import { AttendanceListComponent } from './attendance-list.component';
import { AttendanceService } from '../../services/attendance.service';
import { ClientPreferencesService } from '../../services/client-preferences.service';
import { SystemConfigService } from '../../services/system-config.service';
import { TimezoneService } from '../../services/timezone.service';
import { UserService } from '../../services/user.service';

const ts = (date: Date) => ({ toDate: () => date, toMillis: () => date.getTime() });

function log(overrides: Record<string, unknown>) {
  return {
    id: 'a1',
    userId: 'u1',
    type: 4,
    status: 'pending',
    hours: 8,
    reason: '家庭事務',
    startDateTime: ts(new Date(2026, 10, 15, 9)),
    endDateTime: ts(new Date(2026, 10, 15, 18)),
    ...overrides,
  };
}

describe('AttendanceListComponent v11 列操作', () => {
  let fixture: ComponentFixture<AttendanceListComponent>;

  async function render(rows: any[], role = 'admin') {
    await TestBed.configureTestingModule({
      imports: [AttendanceListComponent],
      providers: [
        provideNoopAnimations(),
        {
          provide: AttendanceService,
          useValue: {
            getCurrentDay: of(rows),
            typeList: [
              { value: 3, text: '加班' },
              { value: 4, text: '特休' },
            ],
          },
        },
        {
          provide: ClientPreferencesService,
          useValue: { getPreference: () => null, setPreference: () => {} },
        },
        {
          provide: SystemConfigService,
          useValue: { license$: of({ timeFilterRange: false }) },
        },
        {
          provide: TimezoneService,
          useValue: { convertDateByClientTimezone: (t: any) => t.toDate() },
        },
        {
          provide: UserService,
          useValue: {
            list$: of([{ uid: 'u1', name: '陳怡君', role: 'user' }]),
            currentUser$: of({ uid: 'u1', name: '陳怡君', role }),
          },
        },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(AttendanceListComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  function openMenu(): HTMLElement {
    const trigger = fixture.nativeElement.querySelector(
      '.row-menu',
    ) as HTMLButtonElement;
    trigger.click();
    fixture.detectChanges();
    return document.querySelector('.app-row-menu') as HTMLElement;
  }

  function itemLabels(menu: HTMLElement): string[] {
    return Array.from(menu.querySelectorAll('[mat-menu-item]')).map((el) =>
      (el.textContent ?? '').replace(/\s+/g, '').replace(/^[a-z_]+/, ''),
    );
  }

  afterEach(() => {
    document.querySelectorAll('.cdk-overlay-container').forEach((el) => {
      el.innerHTML = '';
    });
  });

  it('狀態 chip 同時呈現圖示與文字', async () => {
    await render([log({})]);
    const chip = fixture.nativeElement.querySelector('.app-status');
    expect(chip.querySelector('mat-icon').textContent.trim()).toBe('schedule');
    expect(chip.textContent).toContain('待審核');
  });

  it('觸發鈕以對象命名「更多操作」', async () => {
    await render([log({})]);
    const trigger = fixture.nativeElement.querySelector('.row-menu');
    expect(trigger.getAttribute('aria-label')).toBe('陳怡君 特休申請的更多操作');
  });

  it('待審申請依「檢視 → 修改 → 分隔線 → 決策」排列，確認項加「…」', async () => {
    await render([log({})]);
    const menu = openMenu();
    expect(menu.querySelector('.menu-context')?.textContent).toContain(
      '陳怡君 · 特休',
    );
    expect(menu.querySelector('.menu-context')?.textContent).toContain('8 小時');
    expect(itemLabels(menu)).toEqual([
      '查看詳情',
      '查看歷史',
      '編輯',
      '核准…',
      '拒絕…',
    ]);
    const children = Array.from(
      menu.querySelectorAll('[mat-menu-item], mat-divider'),
    );
    const dividerIndex = children.findIndex(
      (el) => el.tagName.toLowerCase() === 'mat-divider',
    );
    const editIndex = children.findIndex((el) =>
      el.textContent?.includes('編輯'),
    );
    const approveIndex = children.findIndex((el) =>
      el.textContent?.includes('核准…'),
    );
    expect(dividerIndex).toBeGreaterThan(editIndex);
    expect(dividerIndex).toBeLessThan(approveIndex);
    const reject = Array.from(menu.querySelectorAll('[mat-menu-item]')).find(
      (el) => el.textContent?.includes('拒絕…'),
    );
    expect(reject?.classList).toContain('danger-item');
  });

  it('已結案申請只提供檢視與「轉回待審核…」', async () => {
    await render([log({ status: 'approved' })]);
    expect(itemLabels(openMenu())).toEqual([
      '查看詳情',
      '查看歷史',
      '轉回待審核…',
    ]);
  });
});

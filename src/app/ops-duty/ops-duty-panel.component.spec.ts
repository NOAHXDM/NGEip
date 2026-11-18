import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { DutyRosterService } from './duty-roster.service';
import { UserService } from '../services/user.service';

import { OpsDutyPanelComponent } from './ops-duty-panel.component';

describe('OpsDutyPanelComponent Telegram 聯繫連結', () => {
  let component: OpsDutyPanelComponent;

  beforeEach(() => {
    component = Object.create(OpsDutyPanelComponent.prototype);
    Object.assign(component as object, {
      telegramByName: signal<Record<string, string>>({
        王小明: 'ops_user',
      }),
    });
  });

  it('有 Telegram 使用者名稱時回傳 t.me 連結', () => {
    expect(component.telegramUrl('王小明')).toBe('https://t.me/ops_user');
  });

  it('沒有 Telegram 使用者名稱時維持純文字', () => {
    expect(component.telegramUrl('陳小華')).toBeNull();
  });
});

describe('OpsDutyPanelComponent 收合行為', () => {
  it('關閉只收合為摘要列並在渲染後把焦點還給摘要列，可再展開', () => {
    TestBed.configureTestingModule({
      providers: [
        { provide: DutyRosterService, useValue: { loadToday: () => new Promise(() => {}) } },
        { provide: UserService, useValue: { list$: of([]) } },
      ],
    });
    const fixture = TestBed.createComponent(OpsDutyPanelComponent);
    const component = fixture.componentInstance;
    component.expanded.set(true);
    fixture.detectChanges();
    const summary: HTMLButtonElement = fixture.nativeElement.querySelector('.duty-summary');
    spyOn(summary, 'focus');
    component.close();
    expect(component.expanded()).toBeFalse();
    fixture.detectChanges();
    TestBed.tick();
    expect(summary.focus).toHaveBeenCalled();
    expect(fixture.nativeElement.querySelector('.ops-duty-panel').classList).toContain('collapsed');
    summary.click();
    expect(component.expanded()).toBeTrue();
  });
});

describe('OpsDutyPanelComponent 摘要列單行', () => {
  function create() {
    TestBed.configureTestingModule({
      providers: [
        { provide: DutyRosterService, useValue: { loadToday: () => new Promise(() => {}) } },
        { provide: UserService, useValue: { list$: of([]) } },
      ],
    });
    const fixture = TestBed.createComponent(OpsDutyPanelComponent);
    const component = fixture.componentInstance;
    fixture.detectChanges(); // 先跑 ngOnInit（會把 loading 設為 true）
    component.loading.set(false);
    const setEarly = (earlyShift: string[]) =>
      component.roster.set({
        dateLabel: '', earlyShift, middleShift: ['中班者'], onCall: ['值班者'],
        sheetName: '', sourceUrl: '',
      });
    return { fixture, component, setEarly };
  }

  it('兩人以內直接列出，只含早班', () => {
    const { component, setEarly } = create();
    setEarly(['甲']);
    expect(component.summaryText()).toBe('早班 甲');
    setEarly(['甲', '乙']);
    expect(component.summaryText()).toBe('早班 甲、乙');
    expect(component.summaryText()).not.toContain('中班者');
  });

  it('超過兩人只列前兩位並註明總人數，讀屏標籤保留完整名單', () => {
    const { fixture, component, setEarly } = create();
    setEarly(['甲', '乙', '丙', '丁', '戊']);
    fixture.detectChanges();
    expect(component.summaryText()).toBe('早班 甲、乙 等 5 人');
    const button: HTMLButtonElement = fixture.nativeElement.querySelector('.duty-summary');
    expect(button.getAttribute('aria-label')).toBe('今日值班，早班 甲、乙、丙、丁、戊');
    expect(getComputedStyle(button.querySelector('strong')!).whiteSpace).toBe('nowrap');
  });

  it('沒有早班、載入中與失敗各自有文字', () => {
    const { component, setEarly } = create();
    setEarly([]);
    expect(component.summaryText()).toBe('早班 無');
    component.errorMessage.set('x');
    expect(component.summaryText()).toBe('載入失敗，展開重試');
    component.loading.set(true);
    expect(component.summaryText()).toBe('正在載入…');
  });
});

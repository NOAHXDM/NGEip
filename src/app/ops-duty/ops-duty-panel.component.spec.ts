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

describe('OpsDutyPanelComponent 收合摘要', () => {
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

  it('收合時完整列出三個班別的所有姓名，不以「等 N 人」截斷', () => {
    const { fixture, setEarly } = create();
    setEarly(['甲', '乙', '丙', '丁', '戊']);
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement;
    const rows = Array.from(el.querySelectorAll('.summary-row')).map((r) =>
      r.textContent!.replace(/\s+/g, ''),
    );
    expect(rows).toEqual(['wb_sunny早班5人甲、乙、丙、丁、戊', 'wb_twilight中班1人中班者', 'phone_in_talkOn-call1人值班者']);
    expect(el.querySelector('.summary-row:last-child')!.classList).toContain('summary-oncall');
    expect(el.querySelector('.duty-summary')!.textContent).not.toContain('等');
  });

  it('姓名整組換行、單一姓名不斷字', () => {
    const { fixture, setEarly } = create();
    setEarly(['甲', '乙']);
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement;
    expect(getComputedStyle(el.querySelector('.summary-names')!).flexWrap).toBe('wrap');
    expect(getComputedStyle(el.querySelector('.summary-name')!).whiteSpace).toBe('nowrap');
  });

  it('讀屏標籤朗讀完整班表，空班別讀作「無」', () => {
    const { fixture, component } = create();
    component.roster.set({
      dateLabel: '', earlyShift: ['甲', '乙', '丙'], middleShift: [], onCall: ['丁'],
      sheetName: '', sourceUrl: '',
    });
    fixture.detectChanges();
    const button: HTMLButtonElement = fixture.nativeElement.querySelector('.duty-summary');
    expect(button.getAttribute('aria-label')).toBe('今日值班，早班 甲、乙、丙；中班 無；On-call 丁');
    expect(fixture.nativeElement.querySelector('.summary-empty')?.textContent).toContain('無');
  });

  it('頁首日期以台北時區精簡顯示', () => {
    const { component } = create();
    expect(component.shortDate).toMatch(/^\d{1,2}\/\d{1,2}（週[一二三四五六日]）$/);
  });

  it('載入中與失敗以狀態文字取代名單', () => {
    const { fixture, component, setEarly } = create();
    setEarly(['甲']);
    expect(component.summaryStatus()).toBe('');
    component.errorMessage.set('x');
    expect(component.summaryStatus()).toBe('載入失敗，展開重試');
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.summary-shifts')).toBeNull();
    component.loading.set(true);
    expect(component.summaryStatus()).toBe('正在載入…');
  });

  it('展開後依早班、中班、On-call 順序渲染人員 chip，空班別顯示說明', () => {
    const { fixture, component } = create();
    component.roster.set({
      dateLabel: '2026/11/30', earlyShift: ['甲', '乙'], middleShift: [], onCall: ['丙'],
      sheetName: '2026/11_班表', sourceUrl: 'https://example.com',
    });
    component.expanded.set(true);
    fixture.detectChanges();
    expect(component.shifts().map((s) => s.label)).toEqual(['早班', '中班', 'On-call']);
    const el: HTMLElement = fixture.nativeElement;
    const shifts = el.querySelectorAll('.shift');
    expect(shifts[0].querySelectorAll('.person').length).toBe(2);
    expect(shifts[1].querySelector('.shift-empty')?.textContent).toContain('今日無人排班');
    expect(shifts[2].classList).toContain('shift-oncall');
    expect(shifts[2].querySelector('.shift-count')?.textContent).toContain('1 人');
  });

});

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

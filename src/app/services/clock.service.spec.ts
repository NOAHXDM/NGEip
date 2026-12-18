import { DOCUMENT } from '@angular/common';
import { TestBed } from '@angular/core/testing';

import { CLOCK_TICK_MS, ClockService } from './clock.service';
import { dayOf, isSameRange } from '../utils/date-range';

describe('ClockService', () => {
  let visibility: DocumentVisibilityState;

  beforeEach(() => {
    jasmine.clock().install();
    jasmine.clock().mockDate(new Date(2026, 11, 19, 23, 59, 30));
    visibility = 'visible';
    spyOnProperty(TestBed.inject(DOCUMENT), 'visibilityState').and.callFake(() => visibility);
  });

  afterEach(() => jasmine.clock().uninstall());

  function dispatchVisibilityChange() {
    TestBed.inject(DOCUMENT).dispatchEvent(new Event('visibilitychange'));
  }

  it('訂閱當下同步發出目前時間', () => {
    const seen: Date[] = [];
    const sub = TestBed.inject(ClockService).now$.subscribe((now) => seen.push(now));
    expect(seen).toEqual([new Date(2026, 11, 19, 23, 59, 30)]);
    sub.unsubscribe();
  });

  it('select 只在投影結果改變時發出：跨過午夜才發出新的一天', () => {
    const days: Date[] = [];
    const sub = TestBed.inject(ClockService)
      .select(dayOf, isSameRange)
      .subscribe(({ start }) => days.push(start));

    jasmine.clock().tick(CLOCK_TICK_MS);
    jasmine.clock().tick(CLOCK_TICK_MS);

    expect(days).toEqual([new Date(2026, 11, 19), new Date(2026, 11, 20)]);
    sub.unsubscribe();
  });

  it('分頁切回前景時立即重新檢查，補償休眠造成的計時延遲', () => {
    const days: Date[] = [];
    const sub = TestBed.inject(ClockService)
      .select(dayOf, isSameRange)
      .subscribe(({ start }) => days.push(start));

    jasmine.clock().mockDate(new Date(2026, 11, 20, 8));
    dispatchVisibilityChange();

    expect(days).toEqual([new Date(2026, 11, 19), new Date(2026, 11, 20)]);
    sub.unsubscribe();
  });

  it('分頁進入背景不觸發檢查', () => {
    const seen: Date[] = [];
    const sub = TestBed.inject(ClockService).now$.subscribe((now) => seen.push(now));

    visibility = 'hidden';
    dispatchVisibilityChange();

    expect(seen.length).toBe(1);
    sub.unsubscribe();
  });
});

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

  it('多個訂閱共用同一組計時器與 visibilitychange 監聽；全部退訂後才釋放', () => {
    const doc = TestBed.inject(DOCUMENT);
    const addListener = spyOn(doc, 'addEventListener').and.callThrough();
    const removeListener = spyOn(doc, 'removeEventListener').and.callThrough();
    const clock = TestBed.inject(ClockService);
    const ticks: Date[] = [];

    const first = clock.select(dayOf, isSameRange).subscribe();
    const second = clock.now$.subscribe((now) => ticks.push(now));
    expect(addListener).toHaveBeenCalledTimes(1);

    first.unsubscribe();
    expect(removeListener).not.toHaveBeenCalled();
    jasmine.clock().tick(CLOCK_TICK_MS);
    expect(ticks.length).toBe(2);

    second.unsubscribe();
    expect(removeListener).toHaveBeenCalledTimes(1);
  });

  it('晚加入的訂閱者也會立即取得目前時間', () => {
    const clock = TestBed.inject(ClockService);
    const first = clock.now$.subscribe();
    jasmine.clock().mockDate(new Date(2026, 11, 20, 8));

    const seen: Date[] = [];
    const late = clock.now$.subscribe((now) => seen.push(now));

    expect(seen).toEqual([new Date(2026, 11, 20, 8)]);
    first.unsubscribe();
    late.unsubscribe();
  });
});

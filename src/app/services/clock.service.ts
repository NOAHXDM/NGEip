import { DOCUMENT } from '@angular/common';
import { inject, Injectable, NgZone } from '@angular/core';
import {
  distinctUntilChanged,
  filter,
  fromEvent,
  interval,
  map,
  merge,
  Observable,
  startWith,
} from 'rxjs';

export const CLOCK_TICK_MS = 60_000;

@Injectable({ providedIn: 'root' })
export class ClockService {
  private readonly document = inject(DOCUMENT);
  private readonly zone = inject(NgZone);

  private readonly ticksOutsideAngular$ = new Observable<number>((subscriber) =>
    this.zone.runOutsideAngular(() => interval(CLOCK_TICK_MS).subscribe(subscriber)),
  );

  private readonly becameVisible$ = fromEvent(this.document, 'visibilitychange').pipe(
    filter(() => this.document.visibilityState === 'visible'),
  );

  readonly now$: Observable<Date> = merge(this.ticksOutsideAngular$, this.becameVisible$).pipe(
    startWith(null),
    map(() => new Date()),
  );

  select<T>(
    project: (now: Date) => T,
    isSame: (previous: T, current: T) => boolean = Object.is,
  ): Observable<T> {
    return this.now$.pipe(
      map((now) => project(now)),
      distinctUntilChanged(isSame),
    );
  }
}

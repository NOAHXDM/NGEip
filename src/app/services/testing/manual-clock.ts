import { Provider } from '@angular/core';
import { BehaviorSubject, Observable } from 'rxjs';

import { ClockService } from '../clock.service';

export class ManualClock extends ClockService {
  private readonly current: BehaviorSubject<Date>;
  override readonly now$: Observable<Date>;

  constructor(start: Date) {
    super();
    this.current = new BehaviorSubject(start);
    this.now$ = this.current.asObservable();
  }

  set(now: Date): void {
    this.current.next(now);
  }
}

export function provideManualClock(start: Date): Provider[] {
  return [
    { provide: ManualClock, useFactory: () => new ManualClock(start) },
    { provide: ClockService, useExisting: ManualClock },
  ];
}

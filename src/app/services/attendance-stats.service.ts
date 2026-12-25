import { inject, Injectable, EnvironmentInjector, runInInjectionContext } from '@angular/core';
import {
  doc,
  FieldValue,
  Firestore,
  serverTimestamp,
  setDoc,
  Timestamp,
  docData,
} from '@angular/fire/firestore';
import { format, eachMonthOfInterval, parse, startOfDay, subMonths } from 'date-fns';
import {
  combineLatest,
  concatMap,
  distinctUntilChanged,
  from,
  map,
  Observable,
  of,
} from 'rxjs';

import {
  AttendanceLog,
  AttendanceService,
  AttendanceType,
} from './attendance.service';
import { UserService } from './user.service';
import { SystemConfigService } from './system-config.service';
import { ClockService } from './clock.service';
import { isSameInstant, monthOf } from '../utils/date-range';

@Injectable({
  providedIn: 'root',
})
export class AttendanceStatsService {
  readonly firestore: Firestore = inject(Firestore);
  readonly systemConfigService = inject(SystemConfigService);
  private readonly injector = inject(EnvironmentInjector);
  private readonly clock = inject(ClockService);
  readonly _fn = { doc, docData, setDoc };

  constructor(
    private attendanceService: AttendanceService,
    private userService: UserService
  ) {}

  getAttendanceStatsMonthly(yearMonth: string) {
    return runInInjectionContext(this.injector, () =>
      this._fn.docData(this._fn.doc(this.firestore, 'attendanceStats', yearMonth), {
        idField: 'id',
      }).pipe(
        map((data) =>
          data ? new AttendanceStatsModel(data as AttendanceStats) : null
        ),
        distinctUntilChanged((previous, current) => !previous && !current)
      )
    );
  }

  getAttendanceStatsTemporary() {
    return this.calculateMonthly(
      this.attendanceService.currentMonth$,
      this.clock.select(startOfDay, isSameInstant),
    ).pipe(
      map((data) => new AttendanceStatsModel(data))
    );
  }

  getAttendanceStatsTemporaryForMonth(yearMonth: string) {
    const { start, endExclusive } = this.rangeOfMonth(yearMonth);
    return this.calculateMonthly(
      this.attendanceService.search(start, endExclusive),
      of(endExclusive),
    ).pipe(
      map((data) => new AttendanceStatsModel(data))
    );
  }

  updateAttendanceStatsMonthly(yearMonth: string) {
    const { start, endExclusive } = this.rangeOfMonth(yearMonth);
    return this.calculateMonthly(
      this.attendanceService.searchFromServer(start, endExclusive),
      of(endExclusive),
    ).pipe(
      concatMap((data) => {
        const statDocRef = this._fn.doc(this.firestore, 'attendanceStats', yearMonth);
        return from(this._fn.setDoc(statDocRef, data));
      })
    );
  }

  getAllMonthsFromYear(year: number, today: Date) {
    const startDate = new Date(year, 0, 1);
    const endDate = subMonths(today, 1);
    return eachMonthOfInterval({
      start: startDate,
      end: endDate,
    }).map((date) => format(date, 'yyyy-MM'));
  }

  private rangeOfMonth(yearMonth: string) {
    return monthOf(parse(yearMonth, 'yyyy-MM', new Date()));
  }

  private calculateMonthly(
    attendanceLogs$: Observable<unknown[]>,
    exitWindowReference$: Observable<Date>,
  ) {
    return combineLatest([
      this.userService.list$,
      attendanceLogs$,
      this.systemConfigService.license$,
      exitWindowReference$,
    ]).pipe(
      map(([users, attendances, license, referenceDate]) => {
        const activeUsers = this.userService.filterUsersWithinExitWindow(
          users,
          referenceDate,
          2
        );
        const resolver = new AttendanceLogResolver(
          attendances as any,
          license.overtimePriorityReplacedByLeave
        );
        const data: AttendanceStats = {
          lastUpdated: serverTimestamp(),
          stats: activeUsers.map((user) => {
            return {
              userId: user.uid,
              attendances: this.attendanceService.typeList.map((type) => {
                return {
                  type: type.value,
                  hours: resolver.getAttendanceHoursByType(
                    user.uid!,
                    type.value
                  ),
                  offset: resolver.getOffsetHours(user.uid!, type.value),
                };
              }),
            };
          }),
        };

        return data;
      })
    );
  }
}

interface AttendanceStats {
  id?: string;
  lastUpdated: Timestamp | FieldValue;
  stats: UserAttendanceStats[];
}

interface UserAttendanceStats {
  userId?: string;
  attendances: Attendance[];
}

interface Attendance {
  type: AttendanceType;
  hours: number;
  offset: number;
}

class AttendanceLogResolver {
  private readonly approvedLogsByUser = new Map<string, AttendanceLog[]>();

  constructor(
    logs: AttendanceLog[],
    protected overtimePriorityReplacedByLeave: number[]
  ) {
    for (const log of logs) {
      if (log.status != 'approved') continue;
      const userLogs = this.approvedLogsByUser.get(log.userId);
      if (userLogs) userLogs.push(log);
      else this.approvedLogsByUser.set(log.userId, [log]);
    }
  }

  getAttendanceHoursByType(uid: string, type: AttendanceType) {
    return this.approvedLogsOf(uid)
      .filter((attendance) => attendance.type == type)
      .map((attendance) => attendance.hours)
      .reduce((acc, curr) => acc + curr, 0);
  }

  getOverTimeHoursReplaced(uid: string) {
    return this.approvedLogsOf(uid)
      .filter((attendance) => attendance.type == AttendanceType.Overtime)
      .filter((attendance) =>
        this.overtimePriorityReplacedByLeave.includes(
          attendance.reasonPriority!
        )
      )
      .map((attendance) => attendance.hours)
      .reduce((acc, curr) => acc + curr, 0);
  }

  private approvedLogsOf(uid: string) {
    return this.approvedLogsByUser.get(uid) ?? [];
  }

  getOffsetHours(uid: string, type: AttendanceType) {
    if (
      [AttendanceType.PersonalLeave, AttendanceType.Overtime].includes(type)
    ) {
      const personalLeaveHours = this.getAttendanceHoursByType(
        uid,
        AttendanceType.PersonalLeave
      );
      const overtimeHoursReplaced = this.getOverTimeHoursReplaced(uid);

      switch (type) {
        case AttendanceType.PersonalLeave:
          return personalLeaveHours >= overtimeHoursReplaced
            ? overtimeHoursReplaced
            : personalLeaveHours;
        case AttendanceType.Overtime:
          return overtimeHoursReplaced >= personalLeaveHours
            ? personalLeaveHours
            : overtimeHoursReplaced;
        default:
          return 0;
      }
    }

    return 0;
  }
}

class AttendanceStatsModel {
  lastUpdated: Timestamp | FieldValue;
  stats: UserAttendanceStatsModel[];

  constructor(data: AttendanceStats) {
    this.lastUpdated = data.lastUpdated;
    this.stats = data.stats.map((stat) => new UserAttendanceStatsModel(stat));
  }
}

export class UserAttendanceStatsModel {
  userId: string;
  [key: string]: number | string;

  constructor(data: UserAttendanceStats) {
    this.userId = data.userId!;

    data.attendances.forEach((attendance) => {
      const key = AttendanceType[attendance.type];
      const needOffset = attendance.offset > 0;
      if (needOffset) {
        this[`_${key}`] = attendance.hours;
        this[key] = attendance.hours - attendance.offset;
      } else {
        this[key] = attendance.hours;
      }
    });
  }
}

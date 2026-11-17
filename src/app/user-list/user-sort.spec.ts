import { MatSort } from '@angular/material/sort';
import { MatTableDataSource } from '@angular/material/table';
import { Timestamp } from 'firebase/firestore';
import { User } from '../services/user.service';
import { userSortValue } from './user-list.component';

describe('userSortValue（同仁排序）', () => {
  const ts = (iso: string) => Timestamp.fromDate(new Date(iso));
  const active = { uid: 'a', name: '甲', birthday: ts('1990-04-12'), startDate: ts('2023-05-01'), remainingLeaveHours: 32 } as User;
  const exited = {
    uid: 'b', name: '乙', birthday: ts('1980-01-01'), startDate: ts('2020-07-01'),
    exitDate: ts('2026-06-30'), remainingLeaveHours: 0,
  } as User;
  const noBirthday = { uid: 'c', name: '丙', startDate: ts('2024-01-01'), remainingLeaveHours: 80 } as User;

  it('日期轉為毫秒，數值保持數值', () => {
    expect(userSortValue(active, 'startDate')).toBe(new Date('2023-05-01').getTime());
    expect(userSortValue(active, 'remainingLeaveHours')).toBe(32);
    expect(userSortValue(active, 'name')).toBe('甲');
  });

  it('離職者生日在排序中視為無值，不洩漏被遮蔽的生日順序', () => {
    expect(userSortValue(exited, 'birthday')).toBeNull();
    expect(userSortValue(exited, 'exitDate')).toBe(new Date('2026-06-30').getTime());
  });

  it('依生日排序時，離職者與無生日者同列為無值', () => {
    const source = new MatTableDataSource<User>([active, exited, noBirthday]);
    source.sortingDataAccessor = userSortValue;
    const sorted = (direction: 'asc' | 'desc') =>
      source.sortData([...source.data], { active: 'birthday', direction } as MatSort).map((u) => u.uid);
    expect(sorted('asc').slice(-1)).toEqual(['a']);
    expect(sorted('desc')[0]).toBe('a');
    // 若仍用真實生日，1980 年的離職者會排在 1990 年之前；這裡兩筆無值者維持原順序。
    expect(sorted('asc').slice(0, 2)).toEqual(['b', 'c']);
  });
});

import { AttendanceType } from '../services/attendance.service';
import {
  knownTypes,
  matchesTypeFilter,
  selectedTypeNames,
  typeButtonLabel,
  typeSummary,
  typesExcludeOvertime,
} from './attendance-type-filter';

describe('attendance type filter', () => {
  const { SickLeave, PersonalLeave, Overtime, AnnualLeave } = AttendanceType;
  const options = [
    { value: SickLeave, text: '病假' },
    { value: PersonalLeave, text: '事假' },
    { value: Overtime, text: '加班' },
    { value: AnnualLeave, text: '特休' },
  ];

  it('未選類型時全部通過，多個類型之間為 OR', () => {
    expect(matchesTypeFilter({ type: Overtime }, new Set())).toBeTrue();
    const leaves = new Set([SickLeave, PersonalLeave]);
    expect(matchesTypeFilter({ type: SickLeave }, leaves)).toBeTrue();
    expect(matchesTypeFilter({ type: PersonalLeave }, leaves)).toBeTrue();
    expect(matchesTypeFilter({ type: Overtime }, leaves)).toBeFalse();
  });

  it('還原偏好時捨棄已不存在的類型', () => {
    expect([...knownTypes([SickLeave, 99], options)]).toEqual([SickLeave]);
    expect(knownTypes([99], options).size).toBe(0);
  });

  it('名稱依選項順序排列，與勾選先後無關', () => {
    expect(selectedTypeNames(new Set([PersonalLeave, SickLeave]), options)).toEqual(['病假', '事假']);
  });

  it('按鈕顯示全部、單一名稱或種類數', () => {
    expect(typeButtonLabel([])).toBe('全部');
    expect(typeButtonLabel(['事假'])).toBe('事假');
    expect(typeButtonLabel(['病假', '事假'])).toBe('2 種');
  });

  it('摘要最多列三個名稱，其餘以總數表示', () => {
    expect(typeSummary(['病假', '事假', '加班'])).toBe('病假、事假、加班');
    expect(typeSummary(['病假', '事假', '加班', '特休'])).toBe('病假、事假、加班等 4 種');
  });

  it('只有已選類型且未含加班時，才視為排除加班', () => {
    expect(typesExcludeOvertime(new Set())).toBeFalse();
    expect(typesExcludeOvertime(new Set([SickLeave]))).toBeTrue();
    expect(typesExcludeOvertime(new Set([SickLeave, Overtime]))).toBeFalse();
  });
});

import {
  AttendanceLog,
  AttendanceType,
  SelectOption,
} from '../services/attendance.service';

const MAX_NAMES_IN_SUMMARY = 3;

export function matchesTypeFilter(
  log: Pick<AttendanceLog, 'type'>,
  types: ReadonlySet<number>,
): boolean {
  return types.size === 0 || types.has(Number(log.type));
}

export function knownTypes(
  saved: readonly number[],
  options: readonly SelectOption[],
): Set<number> {
  return new Set(saved.filter((type) => options.some((o) => o.value === type)));
}

export function selectedTypeNames(
  types: ReadonlySet<number>,
  options: readonly SelectOption[],
): string[] {
  return options.filter((o) => types.has(o.value)).map((o) => o.text);
}

export function typeButtonLabel(names: readonly string[]): string {
  if (names.length === 0) return '全部';
  return names.length === 1 ? names[0] : `${names.length} 種`;
}

export function typeSummary(names: readonly string[]): string {
  if (names.length <= MAX_NAMES_IN_SUMMARY) return names.join('、');
  return `${names.slice(0, MAX_NAMES_IN_SUMMARY).join('、')}等 ${names.length} 種`;
}

export function typesExcludeOvertime(types: ReadonlySet<number>): boolean {
  return types.size > 0 && !types.has(AttendanceType.Overtime);
}

/** 出勤狀態 chip 的文字；與補助申請共用同一組語彙（v11 全站一致）。 */
export const ATTENDANCE_STATUS_LABEL: Record<string, string> = {
  pending: '待審核',
  approved: '已核准',
  rejected: '已拒絕',
};

/** 出勤狀態 chip 的圖示；狀態不只靠顏色辨識。 */
export const ATTENDANCE_STATUS_ICON: Record<string, string> = {
  pending: 'schedule',
  approved: 'check',
  rejected: 'close',
};

export function attendanceStatusLabel(status: string): string {
  return ATTENDANCE_STATUS_LABEL[status] ?? status;
}

export function attendanceStatusIcon(status: string): string {
  return ATTENDANCE_STATUS_ICON[status] ?? 'help';
}

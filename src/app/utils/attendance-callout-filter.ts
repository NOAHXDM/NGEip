import { AttendanceLog, AttendanceType } from '../services/attendance.service';

/**
 * 首頁「加班通報」篩選（v13）。
 *
 * 條件值為通報人 UID；`CALLOUT_UNSET` 代表「未填通報人」（歷史加班可能缺少 callout）。
 * 只有加班申請具有通報人，因此條件啟用時非加班申請一律排除。
 * 多個通報人之間為 OR；與申請人條件的 AND 由呼叫端組合。
 */
export const CALLOUT_UNSET = '__unset__';

export function matchesCalloutFilter(
  log: Pick<AttendanceLog, 'type' | 'callout'>,
  callouts: ReadonlySet<string>,
): boolean {
  if (callouts.size === 0) return true;
  if (Number(log.type) !== AttendanceType.Overtime) return false;
  return log.callout ? callouts.has(log.callout) : callouts.has(CALLOUT_UNSET);
}

type NameOf = (uid: string) => string;

/** UserNamePipe 查無時回傳「-」；轉成空字串，讓顯示端改用「未知同仁」。 */
export function knownName(name: string): string {
  return name === '-' ? '' : name;
}

/** 摘要列與 chip 用的名稱：自己顯示「我」、未填顯示「未填通報人」。 */
export function calloutName(uid: string, currentUid: string | undefined, nameOf: NameOf): string {
  if (uid === CALLOUT_UNSET) return '未填通報人';
  if (uid === currentUid) return '我';
  return nameOf(uid) || '未知同仁';
}

/** 觸發器的值：未選「全部」、1 人顯示名稱、2 人以上顯示「N 人」。 */
export function calloutButtonLabel(
  callouts: readonly string[],
  currentUid: string | undefined,
  nameOf: NameOf,
): string {
  if (callouts.length === 0) return '全部';
  if (callouts.length === 1) return calloutName(callouts[0], currentUid, nameOf);
  return `${callouts.length} 人`;
}

export function calloutSummary(
  callouts: readonly string[],
  currentUid: string | undefined,
  nameOf: NameOf,
): string {
  return callouts.map((uid) => calloutName(uid, currentUid, nameOf)).join('、');
}

export interface CalloutOption {
  uid: string;
  name: string;
  /** 已保存為條件、但已超出離職保留期而不在名單內的通報人。 */
  departed?: boolean;
}

/**
 * 選單選項：自己置頂（另行呈現），其餘依名單順序；已保存但不在名單內的通報人
 * 以 departed 附在最後，避免條件無聲消失。
 */
export function calloutOptions(
  users: readonly { uid?: string; name: string }[],
  currentUid: string | undefined,
  saved: readonly string[],
  nameOf: NameOf,
): { me: CalloutOption | null; others: CalloutOption[] } {
  const listed = users.filter((u): u is { uid: string; name: string } => !!u.uid);
  const me = currentUid ? (listed.find((u) => u.uid === currentUid) ?? null) : null;
  const others: CalloutOption[] = listed
    .filter((u) => u.uid !== currentUid)
    .map((u) => ({ uid: u.uid, name: u.name }));
  const known = new Set(listed.map((u) => u.uid));
  for (const uid of saved) {
    if (uid === CALLOUT_UNSET || uid === currentUid || known.has(uid)) continue;
    others.push({ uid, name: nameOf(uid) || '未知同仁', departed: true });
  }
  return { me: me ? { uid: me.uid, name: me.name } : null, others };
}

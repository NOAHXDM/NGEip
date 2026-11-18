import { SubsidyType } from '../services/subsidy.service';

/** 個人資料頁的顯示邏輯（v12），與元件分離以便單元測試。 */

export type NotificationViewState = 'unsupported' | 'enabled' | 'denied' | 'paused' | 'default';

/**
 * 依瀏覽器支援度、授權狀態與此裝置 opt-in 判定通知狀態卡。
 * 與原模板分支一致：不支援 → 已啟用（granted＋optIn）→ 已拒絕 → 已允許但停用 → 尚未啟用。
 */
export function notificationViewState(
  supported: boolean,
  permission: NotificationPermission | 'unsupported',
  optIn: boolean,
): NotificationViewState {
  if (!supported) return 'unsupported';
  if (permission === 'granted' && optIn) return 'enabled';
  if (permission === 'denied') return 'denied';
  if (permission === 'granted') return 'paused';
  return 'default';
}

function normalize(value: unknown): unknown {
  if (value instanceof Date) return value.getTime();
  if (Array.isArray(value)) return [...value].map(normalize).sort();
  if (value === null || value === undefined) return '';
  return value;
}

/** 回傳與最後一次儲存值不同的欄位名稱；日期以時間值比較、陣列不計順序、null／undefined／空字串視為相同。 */
export function changedFields(
  current: Record<string, unknown>,
  saved: Record<string, unknown>,
  keys: readonly string[],
): string[] {
  return keys.filter(
    (key) => JSON.stringify(normalize(current?.[key])) !== JSON.stringify(normalize(saved?.[key])),
  );
}

/** 特休異動顯示正負號：80 → +80、-8 → −8、0 → 0。 */
export function formatLeaveHours(hours: unknown): string {
  const value = Number(hours);
  if (!Number.isFinite(value)) return String(hours ?? '');
  if (value > 0) return `+${value}`;
  if (value < 0) return `−${Math.abs(value)}`;
  return '0';
}


const LIMIT_NAMES: Partial<Record<SubsidyType, string>> = {
  [SubsidyType.Training]: '訓練課程＋AI 工具',
  [SubsidyType.HealthCheck]: '健康檢查',
  [SubsidyType.Laptop]: '個人筆電',
  [SubsidyType.Travel]: '旅遊補助',
  [SubsidyType.AITool]: 'AI 工具',
};

const INELIGIBLE_REASONS: Record<string, string> = {
  'Requires 1 year': '需滿一年',
  'Previous not completed': '前次分期尚未領完',
  'Quota exceeded': '額度已用完',
  'Requires probation (90d)': '需通過試用期（90 天）',
};

/** 服務層的額度名稱為英文識別字；畫面以類型對應繁中名稱，未知類型保留原值。 */
export function limitDisplayName(type: SubsidyType, fallback: string): string {
  return LIMIT_NAMES[type] ?? fallback;
}

export function ineligibleReasonLabel(reason: string): string {
  return INELIGIBLE_REASONS[reason] ?? (reason || '不符合資格');
}

/** 額度規則說明（取代服務層英文 note）。 */
export function limitRuleNote(type: SubsidyType, totalLimit: number, annualLimit: number): string {
  const fmt = (n: number) => `NT$ ${Number(n || 0).toLocaleString('en-US')}`;
  switch (type) {
    case SubsidyType.Training:
      return `與 AI 工具共用每週年 ${fmt(totalLimit)}，無個別上限`;
    case SubsidyType.HealthCheck:
      return `每滿一年累積 ${fmt(annualLimit)}，上限 ${fmt(totalLimit)}`;
    case SubsidyType.Laptop:
      return '分期領取，最多 36 期';
    default:
      return `每週年 ${fmt(totalLimit)}`;
  }
}

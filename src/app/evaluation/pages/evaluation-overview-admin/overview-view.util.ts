/**
 * 評核總覽的純函式：分數選取、排序、標記與明細格式化。
 * 與元件分離以便單元測試。
 */
import {
  AttributeKey,
  EvaluationForm,
  UserAttributeSnapshot,
} from '../../models/evaluation.models';

export type ScoreMode = 'zscore' | 'raw';
export type SortField = 'totalScore' | AttributeKey;
export type SortOrder = 'asc' | 'desc';

/** 有效評核人數低於此值時標示「評核人數不足」 */
export const MIN_VALID_EVALUATORS = 5;

export const ATTRIBUTE_KEYS: AttributeKey[] = ['EXE', 'INS', 'ADP', 'COL', 'STB', 'INN'];

export const ATTRIBUTE_LABELS: Record<AttributeKey, string> = {
  EXE: 'EXE 執行力',
  INS: 'INS 洞察力',
  ADP: 'ADP 應變力',
  COL: 'COL 協作力',
  STB: 'STB 穩定力',
  INN: 'INN 創新力',
};

export const SORT_FIELDS: { value: SortField; label: string }[] = [
  { value: 'totalScore', label: '總分' },
  ...ATTRIBUTE_KEYS.map((key) => ({ value: key as SortField, label: ATTRIBUTE_LABELS[key] })),
];

/** 依檢視模式取得總分；原始分數缺漏時退回校正後分數 */
export function displayTotal(snapshot: UserAttributeSnapshot, mode: ScoreMode): number {
  if (mode === 'raw') return snapshot.rawTotalScore ?? snapshot.totalScore ?? 0;
  return snapshot.totalScore ?? 0;
}

/** 依檢視模式取得單一屬性分數 */
export function displayAttribute(
  snapshot: UserAttributeSnapshot,
  key: AttributeKey,
  mode: ScoreMode,
): number {
  if (mode === 'raw') {
    return snapshot.rawAttributes?.[key] ?? snapshot.attributes?.[key] ?? 0;
  }
  return snapshot.attributes?.[key] ?? 0;
}

function sortValue(snapshot: UserAttributeSnapshot, field: SortField, mode: ScoreMode): number {
  return field === 'totalScore'
    ? displayTotal(snapshot, mode)
    : displayAttribute(snapshot, field, mode);
}

/**
 * 排名視圖排序。未開啟排名時維持姓名排序，讓清單位置穩定可預期。
 * 同分時以姓名排序，避免名次在重新載入後跳動。
 */
export function sortSnapshots<T extends { snapshot: UserAttributeSnapshot; name: string }>(
  rows: readonly T[],
  options: { ranking: boolean; field: SortField; order: SortOrder; mode: ScoreMode },
): T[] {
  const byName = (a: T, b: T) => a.name.localeCompare(b.name, 'zh-Hant');
  const copy = [...rows];
  if (!options.ranking) return copy.sort(byName);
  const direction = options.order === 'desc' ? -1 : 1;
  return copy.sort((a, b) => {
    const diff =
      sortValue(a.snapshot, options.field, options.mode) -
      sortValue(b.snapshot, options.field, options.mode);
    return diff !== 0 ? diff * direction : byName(a, b);
  });
}

/** 表單的異常標記文字；只說明原標記，不代表認定違規 */
export function anomalyLabels(form: Pick<EvaluationForm, 'anomalyFlags'>): string[] {
  const labels: string[] = [];
  if (form.anomalyFlags?.reciprocalHighScore) labels.push('互惠高分對');
  if (form.anomalyFlags?.outlierEvaluator) labels.push('離群評核者');
  return labels;
}

export function hasAnomaly(forms: readonly Pick<EvaluationForm, 'anomalyFlags'>[] | undefined): boolean {
  return !!forms?.some((form) => anomalyLabels(form).length > 0);
}

/** 10 題分數分成 Q1–Q5、Q6–Q10 兩組，以「／」串接；缺題顯示「—」 */
export function scoreGroups(scores: Partial<Record<string, number>> | undefined): [string, string] {
  const pick = (from: number) =>
    Array.from({ length: 5 }, (_, i) => scores?.[`q${from + i}`])
      .map((value) => (typeof value === 'number' ? String(value) : '—'))
      .join('／');
  return [pick(1), pick(6)];
}

/** 屬性長條的寬度百分比（分數 0–10，超出範圍時截斷） */
export function attributeBarPercent(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(100, value * 10));
}

/**
 * 遠距工作推薦關係（v14）的純函式。
 *
 * 推薦關係只存在受推薦者文件的 `remoteWorkRecommender`（誰推薦了他）；
 * 反向的「我推薦的同仁」一律由已載入的同仁清單（`UserService.list$`）依 UID 反查，
 * 不另開 Firestore 查詢或監聽，因此不需新增索引。
 */

/** 同仁資料中與推薦關係有關的最小欄位，方便測試與重用。 */
export interface RecommendationUser {
  uid?: string;
  name: string;
  exitDate?: unknown;
  remoteWorkEligibility?: string | null;
  remoteWorkRecommender?: readonly string[] | null;
}

/** 篩選選單中「未設定推薦人」的保留值；UID 不會是這個字串。 */
export const NO_RECOMMENDER = '__no_recommender__';

/** 離職日有值即視為離職（含未來日期），與 recommenderOptions 一致。 */
export function isResigned(user: Pick<RecommendationUser, 'exitDate'> | null | undefined): boolean {
  return Boolean(user?.exitDate);
}

/** 舊資料可能缺少 `remoteWorkRecommender` 或存成非陣列；一律回傳去重、去空值後的陣列。 */
export function recommendersOf(user: Pick<RecommendationUser, 'remoteWorkRecommender'> | null | undefined): string[] {
  const value = user?.remoteWorkRecommender;
  if (!Array.isArray(value)) return [];
  return [...new Set(value.filter((uid): uid is string => typeof uid === 'string' && uid !== ''))];
}

const collator = new Intl.Collator('zh-Hant');

export function compareByName(a: { name?: string | null }, b: { name?: string | null }): number {
  return collator.compare(a.name ?? '', b.name ?? '');
}

/** 在職者依姓名在前，已離職者依姓名排最後。 */
export function compareActiveFirst(a: RecommendationUser, b: RecommendationUser): number {
  const resigned = Number(isResigned(a)) - Number(isResigned(b));
  return resigned !== 0 ? resigned : compareByName(a, b);
}

/**
 * 「{目標}推薦的同仁」：把 targetUid 列為推薦人的同仁。
 * 排除目標本人（舊資料可能把自己設為推薦人），在職者依姓名、已離職者排最後。
 */
export function endorsedBy<T extends RecommendationUser>(users: readonly T[], targetUid: string | null | undefined): T[] {
  if (!targetUid) return [];
  return users
    .filter((user) => user.uid && user.uid !== targetUid && recommendersOf(user).includes(targetUid))
    .sort(compareActiveFirst);
}

/** 遠距資格排序值：WFH4.5 → WFH2 → N/A（數字越小越前面）；未知值與缺欄位視同 N/A。 */
export function remoteEligibilityRank(value: string | null | undefined): number {
  switch (value) {
    case 'WFH4.5':
      return 0;
    case 'WFH2':
      return 1;
    default:
      return 2;
  }
}

/** 是否具遠距資格（畫面以外框標籤呈現；N/A 與缺值為次要色文字）。 */
export function hasRemoteEligibility(value: string | null | undefined): boolean {
  return remoteEligibilityRank(value) < 2;
}

/**
 * 依遠距資格排序的取值：同資格依姓名。
 * MatTableDataSource 以 `<`／`>` 比較字串，因此把資格序號放在姓名前組成單一字串。
 */
export function remoteEligibilitySortKey(user: RecommendationUser): string {
  return `${remoteEligibilityRank(user.remoteWorkEligibility)}|${user.name ?? ''}`;
}

/**
 * 推薦人篩選：多選之間為 OR；空集合等同「所有推薦人」。
 * NO_RECOMMENDER 對應沒有任何推薦人的同仁，可與具名推薦人同時勾選。
 */
export function matchesRecommenderFilter(user: RecommendationUser, selected: ReadonlySet<string>): boolean {
  if (selected.size === 0) return true;
  const recommenders = recommendersOf(user);
  if (recommenders.length === 0) return selected.has(NO_RECOMMENDER);
  return recommenders.some((uid) => selected.has(uid));
}

export interface RecommenderLabel {
  uid: string;
  name: string;
  self: boolean;
  resigned: boolean;
  /** 畫面文字：「姓名（我）」「姓名（已離職）」。 */
  text: string;
}

/** 找不到對應同仁（例如帳號已刪除）時仍保留一筆，避免推薦關係無聲消失。 */
const UNKNOWN_NAME = '未知同仁';

export function recommenderLabel(
  uid: string,
  usersById: ReadonlyMap<string, RecommendationUser>,
  currentUid: string | null | undefined,
): RecommenderLabel {
  const user = usersById.get(uid);
  const name = user?.name || UNKNOWN_NAME;
  const self = Boolean(currentUid) && uid === currentUid;
  const resigned = isResigned(user);
  const suffix = self ? '（我）' : resigned ? '（已離職）' : '';
  return { uid, name, self, resigned, text: `${name}${suffix}` };
}

/** 同仁的推薦人標籤，保留使用者儲存時的順序。 */
export function recommenderLabels(
  user: RecommendationUser,
  usersById: ReadonlyMap<string, RecommendationUser>,
  currentUid: string | null | undefined,
): RecommenderLabel[] {
  return recommendersOf(user).map((uid) => recommenderLabel(uid, usersById, currentUid));
}

export function indexUsers<T extends RecommendationUser>(users: readonly T[]): Map<string, T> {
  return new Map(users.filter((user) => user.uid).map((user) => [user.uid as string, user]));
}

export interface RecommenderFilterOption {
  uid: string;
  name: string;
  resigned: boolean;
}

export interface RecommenderFilterOptions {
  /** 目前使用者，固定置頂（「我（姓名）」）。 */
  self: RecommenderFilterOption | null;
  /** 目前名單中出現過的在職推薦人，依姓名。 */
  active: RecommenderFilterOption[];
  /** 目前名單中出現過的已離職推薦人，依姓名。 */
  resigned: RecommenderFilterOption[];
}

/** 推薦人篩選選單的項目；只列出實際出現在名單中的推薦人。 */
export function recommenderFilterOptions(
  users: readonly RecommendationUser[],
  currentUid: string | null | undefined,
): RecommenderFilterOptions {
  const byId = indexUsers(users);
  const seen = new Set<string>();
  for (const user of users) recommendersOf(user).forEach((uid) => seen.add(uid));

  const me = currentUid ? byId.get(currentUid) : undefined;
  const self = currentUid ? { uid: currentUid, name: me?.name || UNKNOWN_NAME, resigned: isResigned(me) } : null;

  const others = [...seen]
    .filter((uid) => uid !== currentUid)
    .map((uid) => {
      const user = byId.get(uid);
      return { uid, name: user?.name || UNKNOWN_NAME, resigned: isResigned(user) };
    })
    .sort(compareByName);

  return {
    self,
    active: others.filter((option) => !option.resigned),
    resigned: others.filter((option) => option.resigned),
  };
}

/**
 * 觸發器顯示值：未選「全部」、只選自己「我」、1 人顯示姓名、2 人以上「N 人」。
 * 「未設定推薦人」不是人，不計入人數；與具名推薦人並選時以「、未設定」附加，例如「我、未設定」。
 */
export function recommenderFilterSummary(
  selected: ReadonlySet<string>,
  usersById: ReadonlyMap<string, RecommendationUser>,
  currentUid: string | null | undefined,
): string {
  const named = [...selected].filter((uid) => uid !== NO_RECOMMENDER);
  const includesNone = selected.has(NO_RECOMMENDER);
  if (named.length === 0) return includesNone ? '未設定' : '全部';
  const people =
    named.length > 1
      ? `${named.length} 人`
      : named[0] === currentUid
        ? '我'
        : usersById.get(named[0])?.name || UNKNOWN_NAME;
  return includesNone ? `${people}、未設定` : people;
}

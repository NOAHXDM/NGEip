import {
  endorsedBy,
  hasRemoteEligibility,
  indexUsers,
  matchesRecommenderFilter,
  NO_RECOMMENDER,
  recommenderFilterOptions,
  recommenderFilterSummary,
  recommenderLabels,
  recommendersOf,
  RecommendationUser,
  remoteEligibilityRank,
  remoteEligibilitySortKey,
} from './remote-work-recommendation';

describe('遠距工作推薦關係（v14 純函式）', () => {
  const exited = { seconds: 1, nanoseconds: 0 };
  const users: RecommendationUser[] = [
    { uid: 'me', name: '王小明', remoteWorkEligibility: 'WFH2', remoteWorkRecommender: ['b'] },
    { uid: 'a', name: '陳怡君', remoteWorkEligibility: 'WFH4.5', remoteWorkRecommender: ['me', 'c'] },
    { uid: 'b', name: '林志豪', remoteWorkEligibility: 'N/A', remoteWorkRecommender: [] },
    { uid: 'c', name: '張雅婷', exitDate: exited, remoteWorkRecommender: ['me'] },
    { uid: 'd', name: '李建宏', remoteWorkRecommender: ['me', 'me'] },
    { uid: 'legacy', name: '舊資料' },
  ];

  describe('recommendersOf', () => {
    it('缺欄位、null、非陣列皆視為空陣列', () => {
      expect(recommendersOf({})).toEqual([]);
      expect(recommendersOf({ remoteWorkRecommender: null })).toEqual([]);
      expect(recommendersOf({ remoteWorkRecommender: 'me' as never })).toEqual([]);
      expect(recommendersOf(undefined)).toEqual([]);
    });

    it('去除重複與空字串，保留原順序', () => {
      expect(recommendersOf({ remoteWorkRecommender: ['b', '', 'a', 'b'] })).toEqual(['b', 'a']);
    });
  });

  describe('endorsedBy（反查我推薦的同仁）', () => {
    it('多人時在職者依姓名、已離職者排最後', () => {
      expect(endorsedBy(users, 'me').map((u) => u.uid)).toEqual(['d', 'a', 'c']);
    });

    it('排除把自己設為推薦人的本人', () => {
      const selfRef = [{ uid: 'me', name: '我', remoteWorkRecommender: ['me'] }, ...users];
      expect(endorsedBy(selfRef, 'me').map((u) => u.uid)).not.toContain('me');
    });

    it('沒有人推薦、空 UID 或空清單時回傳空陣列', () => {
      expect(endorsedBy(users, 'legacy')).toEqual([]);
      expect(endorsedBy(users, '')).toEqual([]);
      expect(endorsedBy(users, undefined)).toEqual([]);
      expect(endorsedBy([], 'me')).toEqual([]);
    });

    it('不修改原陣列順序', () => {
      const copy = [...users];
      endorsedBy(users, 'me');
      expect(users).toEqual(copy);
    });
  });

  describe('遠距資格排序', () => {
    it('WFH4.5 → WFH2 → N/A，未知與缺值視同 N/A', () => {
      expect(remoteEligibilityRank('WFH4.5')).toBeLessThan(remoteEligibilityRank('WFH2'));
      expect(remoteEligibilityRank('WFH2')).toBeLessThan(remoteEligibilityRank('N/A'));
      expect(remoteEligibilityRank(undefined)).toBe(remoteEligibilityRank('N/A'));
      expect(remoteEligibilityRank('其他')).toBe(remoteEligibilityRank('N/A'));
      expect(hasRemoteEligibility('WFH2')).toBeTrue();
      expect(hasRemoteEligibility('N/A')).toBeFalse();
    });

    it('同資格依姓名', () => {
      const keys = [
        { name: '乙', remoteWorkEligibility: 'WFH2' },
        { name: '甲', remoteWorkEligibility: 'N/A' },
        { name: '甲', remoteWorkEligibility: 'WFH2' },
        { name: '丙', remoteWorkEligibility: 'WFH4.5' },
      ].map(remoteEligibilitySortKey);
      // MatTableDataSource 以 < / > 比較字串：資格序號優先，其次姓名
      expect([...keys].sort()).toEqual(['0|丙', '1|乙', '1|甲', '2|甲']);
    });
  });

  describe('matchesRecommenderFilter', () => {
    const byUid = (uid: string) => users.find((u) => u.uid === uid)!;

    it('未選任何條件時全部符合', () => {
      expect(users.every((u) => matchesRecommenderFilter(u, new Set()))).toBeTrue();
    });

    it('多選之間為 OR', () => {
      const selected = new Set(['b', 'c']);
      expect(matchesRecommenderFilter(byUid('me'), selected)).toBeTrue();
      expect(matchesRecommenderFilter(byUid('a'), selected)).toBeTrue();
      expect(matchesRecommenderFilter(byUid('d'), selected)).toBeFalse();
    });

    it('「未設定推薦人」對應空陣列與缺欄位的舊資料，可與具名推薦人並選', () => {
      const none = new Set([NO_RECOMMENDER]);
      expect(matchesRecommenderFilter(byUid('b'), none)).toBeTrue();
      expect(matchesRecommenderFilter(byUid('legacy'), none)).toBeTrue();
      expect(matchesRecommenderFilter(byUid('a'), none)).toBeFalse();
      const mixed = new Set([NO_RECOMMENDER, 'me']);
      expect(users.filter((u) => matchesRecommenderFilter(u, mixed)).map((u) => u.uid)).toEqual([
        'a',
        'b',
        'c',
        'd',
        'legacy',
      ]);
    });
  });

  describe('recommenderLabels', () => {
    const byId = indexUsers(users);

    it('標示自己與已離職者，保留儲存順序', () => {
      expect(recommenderLabels(byId.get('a')!, byId, 'me').map((l) => l.text)).toEqual(['王小明（我）', '張雅婷（已離職）']);
    });

    it('找不到同仁時保留一筆「未知同仁」', () => {
      expect(recommenderLabels({ name: 'x', remoteWorkRecommender: ['ghost'] }, byId, 'me')[0].text).toBe('未知同仁');
    });

    it('自己已離職時優先標示（我）', () => {
      const labels = recommenderLabels({ name: 'x', remoteWorkRecommender: ['c'] }, byId, 'c');
      expect(labels[0]).toEqual(jasmine.objectContaining({ self: true, resigned: true, text: '張雅婷（我）' }));
    });
  });

  describe('recommenderFilterOptions', () => {
    it('「我」置頂，其餘只列名單中出現過的推薦人：在職依姓名、已離職另列', () => {
      const options = recommenderFilterOptions(users, 'me');
      expect(options.self).toEqual({ uid: 'me', name: '王小明', resigned: false });
      expect(options.active.map((o) => o.uid)).toEqual(['b']);
      expect(options.resigned.map((o) => o.uid)).toEqual(['c']);
    });

    it('沒有目前使用者時不顯示「我」', () => {
      expect(recommenderFilterOptions(users, null).self).toBeNull();
    });
  });

  describe('recommenderFilterSummary', () => {
    const byId = indexUsers(users);
    it('全部／我／姓名／未設定／N 人', () => {
      expect(recommenderFilterSummary(new Set(), byId, 'me')).toBe('全部');
      expect(recommenderFilterSummary(new Set(['me']), byId, 'me')).toBe('我');
      expect(recommenderFilterSummary(new Set(['b']), byId, 'me')).toBe('林志豪');
      expect(recommenderFilterSummary(new Set([NO_RECOMMENDER]), byId, 'me')).toBe('未設定');
      expect(recommenderFilterSummary(new Set(['b', 'c']), byId, 'me')).toBe('2 人');
    });

    it('「未設定推薦人」不計入人數，與具名推薦人並選時附加「、未設定」', () => {
      expect(recommenderFilterSummary(new Set(['me', NO_RECOMMENDER]), byId, 'me')).toBe('我、未設定');
      expect(recommenderFilterSummary(new Set(['b', NO_RECOMMENDER]), byId, 'me')).toBe('林志豪、未設定');
      expect(recommenderFilterSummary(new Set(['b', 'c', NO_RECOMMENDER]), byId, 'me')).toBe('2 人、未設定');
    });
  });
});

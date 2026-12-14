import type { InfraPerson, ResolvedMember } from "../duty-roster/model";
import { NoticeDay, NoticePerson, RosterDay } from "./model";

interface Candidate extends NoticePerson {
  uid: string;
}

export interface Selection {
  days: NoticeDay[];
  /** 每天無法判斷職能（未對應或未設定職稱）的 on-call 人數加總；同一天同一人只算一次。 */
  unlistedCount: number;
}

const collator = new Intl.Collator("zh-Hant");

export function comparePeople(a: NoticePerson, b: NoticePerson): number {
  return collator.compare(a.main, b.main) || collator.compare(a.sub ?? "", b.sub ?? "");
}

function infraCandidate(person: InfraPerson & { uid: string }): Candidate {
  return person.nickname
    ? { uid: person.uid, main: person.nickname, sub: person.name }
    : { uid: person.uid, main: person.name };
}

function calendarCandidate(member: ResolvedMember & { uid: string }): Candidate {
  const main = member.userNickname || member.nickname;
  return member.name && member.name !== main ? { uid: member.uid, main, sub: member.name } : { uid: member.uid, main };
}

/**
 * 依指定職能挑出每天的 on-call 人員，合成一份不分職能的名單（以 uid 去重、依顯示文字排序）。
 * 人員顯示規則與 015「人員顯示」一致：有暱稱時暱稱為主行、姓名為副行。
 */
export function selectDay(day: RosterDay, jobTitles: ReadonlySet<string>): { day: NoticeDay; unlisted: number } {
  const listed = new Map<string, Candidate>();
  const unlisted = new Set<string>();
  const consider = (uid: string | undefined, jobTitle: string | undefined, unmappedKey: string, candidate: () => Candidate) => {
    if (!uid) { unlisted.add(unmappedKey); return; }
    const title = jobTitle?.trim();
    if (!title) { unlisted.add(`uid:${uid}`); return; }
    if (jobTitles.has(title) && !listed.has(uid)) listed.set(uid, candidate());
  };

  for (const name of day.infraOnCall) {
    const person = day.infraPeople.find(p => p.name === name) ?? { name };
    consider(person.uid, person.jobTitle, `infra:${name}`, () => infraCandidate(person as InfraPerson & { uid: string }));
  }
  for (const event of day.other) {
    for (const member of event.resolved) {
      consider(member.uid, member.jobTitle, `nick:${member.nickname}`, () => calendarCandidate(member as ResolvedMember & { uid: string }));
    }
  }
  const people = [...listed.values()].map(({ main, sub }) => (sub ? { main, sub } : { main })).sort(comparePeople);
  return { day: { date: day.date, isDayOff: day.isDayOff === true, people }, unlisted: unlisted.size };
}

export function selectMonth(days: RosterDay[], jobTitles: readonly string[]): Selection {
  const titles = new Set(jobTitles.map(t => t.trim()).filter(Boolean));
  let unlistedCount = 0;
  const selected = days.map(day => {
    const result = selectDay(day, titles);
    unlistedCount += result.unlisted;
    return result.day;
  });
  return { days: selected, unlistedCount };
}

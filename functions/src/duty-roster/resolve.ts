import { isActiveUser, nicknameKey, storedNickname } from "./nickname";
import { CalendarEntry, InfraPerson, OtherOnCall, ResolvedMember, SheetDay, UserRecord } from "./model";

interface DirectoryPerson {
  uid: string;
  name: string;
  jobTitle?: string;
  nickname?: string;
}

export interface Directory {
  byNickname: Map<string, DirectoryPerson>;
  byName: Map<string, DirectoryPerson>;
  /** 同名的在職同仁姓名：兩人都不對應。 */
  ambiguousNames: Map<string, DirectoryPerson[]>;
  warnings: string[];
}

function textField(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

/** 只取在職者建立暱稱與姓名對照；重複暱稱、同名同仁兩人都不對應並提示。 */
export function buildDirectory(users: readonly UserRecord[]): Directory {
  const warnings: string[] = [];
  const nicknameGroups = new Map<string, DirectoryPerson[]>();
  const nameGroups = new Map<string, DirectoryPerson[]>();

  for (const user of users) {
    if (!isActiveUser(user.exitDate)) continue;
    const name = textField(user.name) ?? "";
    const person: DirectoryPerson = { uid: user.uid, name };
    const jobTitle = textField(user.jobTitle);
    if (jobTitle) person.jobTitle = jobTitle;

    if (user.nickname !== undefined && user.nickname !== null && typeof user.nickname !== "string") {
      warnings.push(`同仁 ${name || user.uid}（${user.uid}）的暱稱不是文字，已略過`);
    }
    const nickname = storedNickname(user.nickname);
    if (nickname) {
      person.nickname = nickname;
      const key = nicknameKey(nickname);
      if (key) {
        const group = nicknameGroups.get(key) ?? [];
        group.push(person);
        nicknameGroups.set(key, group);
      }
    }
    if (name) {
      const group = nameGroups.get(name) ?? [];
      group.push(person);
      nameGroups.set(name, group);
    }
  }

  const byNickname = new Map<string, DirectoryPerson>();
  for (const [key, group] of nicknameGroups) {
    if (group.length === 1) {
      byNickname.set(key, group[0]);
    } else {
      const who = group.map(p => `${p.name}（${p.uid}）`).join("、");
      warnings.push(`暱稱「${group[0].nickname}」同時屬於 ${who}，兩人都不對應，請修正後再同步`);
    }
  }

  const byName = new Map<string, DirectoryPerson>();
  const ambiguousNames = new Map<string, DirectoryPerson[]>();
  for (const [name, group] of nameGroups) {
    if (group.length === 1) byName.set(name, group[0]);
    else ambiguousNames.set(name, group);
  }

  return { byNickname, byName, ambiguousNames, warnings };
}

/** 試算表姓名快照：只含 name／uid／jobTitle／nickname（白名單）。 */
export function resolveInfraPerson(directory: Directory, name: string): InfraPerson {
  const person = directory.byName.get(name.trim());
  if (!person) return { name };
  const snapshot: InfraPerson = { name, uid: person.uid };
  if (person.jobTitle) snapshot.jobTitle = person.jobTitle;
  if (person.nickname) snapshot.nickname = person.nickname;
  return snapshot;
}

/** 日曆暱稱快照：nickname 保留日曆原文；對到時附 uid／name／jobTitle／userNickname。 */
export function resolveMember(directory: Directory, nickname: string): ResolvedMember {
  const key = nicknameKey(nickname);
  const person = key ? directory.byNickname.get(key) : undefined;
  if (!person) return { nickname };
  const snapshot: ResolvedMember = { nickname, uid: person.uid, name: person.name };
  if (person.jobTitle) snapshot.jobTitle = person.jobTitle;
  if (person.nickname) snapshot.userNickname = person.nickname;
  return snapshot;
}

export interface ResolvedDay {
  infraPeople: InfraPerson[];
  other: OtherOnCall[];
}

/** 一天的人員對應；infraPeople 依姓名首次出現順序去重。 */
export function resolveDay(
  directory: Directory,
  sheetDay: SheetDay | undefined,
  entries: readonly CalendarEntry[],
  source: string,
): ResolvedDay {
  const names: string[] = [];
  if (sheetDay) {
    for (const name of [...sheetDay.onCall, ...sheetDay.early, ...sheetDay.middle, ...sheetDay.detail.map(d => d.name)]) {
      if (!names.includes(name)) names.push(name);
    }
  }
  return {
    infraPeople: names.map(name => resolveInfraPerson(directory, name)),
    other: entries.map(entry => ({
      source,
      title: entry.title,
      members: [...entry.members],
      resolved: entry.members.map(member => resolveMember(directory, member)),
      ...(entry.htmlLink ? { htmlLink: entry.htmlLink } : {}),
      sourceEventId: entry.sourceEventId,
    })),
  };
}

/** 同名提示：只列當月試算表實際出現的同名姓名。 */
export function ambiguousNameWarnings(directory: Directory, sheetNames: Iterable<string>): string[] {
  const seen = new Set<string>();
  const warnings: string[] = [];
  for (const raw of sheetNames) {
    const name = raw.trim();
    if (seen.has(name)) continue;
    seen.add(name);
    const group = directory.ambiguousNames.get(name);
    if (group) {
      warnings.push(`試算表姓名「${name}」有 ${group.length} 位在職同仁同名（${group.map(p => p.uid).join("、")}），兩人都不對應`);
    }
  }
  return warnings;
}

/** 未對應的日曆暱稱（依首次出現順序，大小寫變體視為同一個）。 */
export function unmappedNicknames(days: Iterable<OtherOnCall[]>): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const other of days) {
    for (const entry of other) {
      for (const member of entry.resolved) {
        if (member.uid) continue;
        const key = nicknameKey(member.nickname) ?? member.nickname;
        if (seen.has(key)) continue;
        seen.add(key);
        result.push(member.nickname);
      }
    }
  }
  return result;
}

import { daysOfMonth } from "../duty-roster/month";
import { NoticeDay, noticeTitle, shortDate } from "./model";
import { cleanText, fitText, textWidth, wrapText } from "./text";

/** 版面參數以 design.html 的 noticeSvg 為準。 */
export const LAYOUT = {
  width: 1200,
  pad: 36,
  gap: 10,
  maxPeople: 6,
  person: 50,
  cellTop: 50,
  minCell: 120,
  head: 120,
  weekdayHeight: 44,
  footer: 48,
  mainSize: 24,
  subSize: 17,
  titleSize: 44,
  changedSize: 22,
  changedLine: 30,
} as const;
export const COLUMN_WIDTH = (LAYOUT.width - LAYOUT.pad * 2 - LAYOUT.gap * 6) / 7;
const TEXT_MAX = COLUMN_WIDTH - 24;

export type TextTone = "text" | "secondary" | "primary";
export interface TextLine {
  text: string;
  dx: number;
  dy: number;
  size: number;
  bold: boolean;
  tone: TextTone;
}

export interface CellLayout {
  date: string;
  dayOfMonth: number;
  x: number;
  y: number;
  height: number;
  isDayOff: boolean;
  past: boolean;
  changed: boolean;
  lines: TextLine[];
}

export interface NoticeLayout {
  month: string;
  width: number;
  height: number;
  title: string;
  update: boolean;
  /** 標題右側（或另起行）的「異動：…」文字列。 */
  changedLines: { text: string; x: number; y: number; anchor: "start" | "end" }[];
  titleY: number;
  /** 整月名單為空時月曆上方的提示。 */
  emptyNoticeY: number | null;
  weekdayY: number;
  cells: CellLayout[];
  footerY: number;
  syncedLabel: string;
  /** 圖內被截斷或省略人名、需要補完整名單的日期。 */
  overflowDates: string[];
}

export interface LayoutOptions {
  month: string;
  today: string;
  update: boolean;
  changed: string[];
  /** 改在圖內展開完整名單（長名換行）的日期。 */
  expand: ReadonlySet<string>;
  syncedLabel: string;
}

/** 週一為 0。 */
function weekdayIndex(date: string): number {
  return (new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7;
}

function compactPerson(main: string, sub: string | undefined, top: number): { lines: TextLine[]; truncated: boolean } {
  const m = fitText(cleanText(main), LAYOUT.mainSize, TEXT_MAX);
  const lines: TextLine[] = [{ text: m.text, dx: 14, dy: top + 24, size: LAYOUT.mainSize, bold: true, tone: "text" }];
  let truncated = m.truncated;
  if (sub) {
    const s = fitText(cleanText(sub), LAYOUT.subSize, TEXT_MAX);
    lines.push({ text: s.text, dx: 14, dy: top + 44, size: LAYOUT.subSize, bold: false, tone: "secondary" });
    truncated ||= s.truncated;
  }
  return { lines, truncated };
}

/** 展開模式：完整顯示每個人，長名逐字換行；回傳內容與占用高度。 */
function expandedPerson(main: string, sub: string | undefined, top: number): { lines: TextLine[]; height: number } {
  const lines: TextLine[] = [];
  let baseline = top + 24;
  wrapText(cleanText(main), LAYOUT.mainSize, TEXT_MAX).forEach((text, i) => {
    if (i) baseline += 30;
    lines.push({ text, dx: 14, dy: baseline, size: LAYOUT.mainSize, bold: true, tone: "text" });
  });
  if (sub) {
    baseline += 20;
    wrapText(cleanText(sub), LAYOUT.subSize, TEXT_MAX).forEach((text, i) => {
      if (i) baseline += 21;
      lines.push({ text, dx: 14, dy: baseline, size: LAYOUT.subSize, bold: false, tone: "secondary" });
    });
  }
  return { lines, height: Math.max(LAYOUT.person, baseline - top + 6) };
}

function cellContent(day: NoticeDay, expand: boolean): { lines: TextLine[]; height: number; overflow: boolean } {
  const top = LAYOUT.cellTop;
  if (!day.people.length) {
    return { lines: [{ text: "—", dx: 14, dy: top + 24, size: 24, bold: false, tone: "secondary" }], height: LAYOUT.minCell, overflow: false };
  }
  if (expand) {
    const lines: TextLine[] = [];
    let y = top;
    for (const person of day.people) {
      const block = expandedPerson(person.main, person.sub, y);
      lines.push(...block.lines);
      y += block.height;
    }
    return { lines, height: Math.max(LAYOUT.minCell, y + 10), overflow: false };
  }
  const tooMany = day.people.length > LAYOUT.maxPeople;
  const shown = tooMany ? day.people.slice(0, LAYOUT.maxPeople - 1) : day.people;
  const lines: TextLine[] = [];
  let overflow = tooMany;
  shown.forEach((person, k) => {
    const block = compactPerson(person.main, person.sub, top + k * LAYOUT.person);
    lines.push(...block.lines);
    overflow ||= block.truncated;
  });
  if (tooMany) {
    lines.push({
      text: `另 ${day.people.length - shown.length} 位`, dx: 14, dy: top + shown.length * LAYOUT.person + 30,
      size: 22, bold: true, tone: "primary",
    });
  }
  const rows = Math.min(day.people.length, LAYOUT.maxPeople);
  return { lines, height: Math.max(LAYOUT.minCell, top + rows * LAYOUT.person + 10), overflow };
}

/** 以整個 token 換行（日期不會被切成兩半）；分隔符留在行尾。 */
export function wrapTokens(tokens: string[], prefix: string, separator: string, size: number, max: number): string[] {
  const lines: string[] = [];
  let line = prefix;
  tokens.forEach((token, i) => {
    const piece = token + (i < tokens.length - 1 ? separator : "");
    if (line !== prefix && line !== "" && textWidth(line + piece, size) > max) {
      lines.push(line);
      line = "";
    }
    line += piece;
  });
  lines.push(line);
  return lines;
}

/** 「異動：1/5、1/15」放得進標題右側就同列，否則在標題下方另起行（依寬度換行）。 */
function changedLines(title: string, changed: string[], titleY: number) {
  if (!changed.length) return { lines: [], extra: 0 };
  const text = `異動：${changed.map(shortDate).join("、")}`;
  const right = LAYOUT.width - LAYOUT.pad;
  const available = LAYOUT.width - LAYOUT.pad * 2 - textWidth(title, LAYOUT.titleSize) - 32;
  if (textWidth(text, LAYOUT.changedSize) <= available) {
    return { lines: [{ text, x: right, y: titleY, anchor: "end" as const }], extra: 0 };
  }
  const wrapped = wrapTokens(changed.map(shortDate), "異動：", "、", LAYOUT.changedSize, LAYOUT.width - LAYOUT.pad * 2);
  return {
    lines: wrapped.map((line, i) => ({ text: line, x: LAYOUT.pad, y: titleY + 40 + i * LAYOUT.changedLine, anchor: "start" as const })),
    extra: wrapped.length * LAYOUT.changedLine + 10,
  };
}

export function layoutNotice(days: NoticeDay[], options: LayoutOptions): NoticeLayout {
  const byDate = new Map(days.map(day => [day.date, day]));
  const dates = daysOfMonth(options.month);
  const title = noticeTitle(options.month);
  const { pad, gap } = LAYOUT;
  const titleY = pad + 70;
  const changed = changedLines(title, options.update ? options.changed : [], titleY);
  const empty = dates.every(date => !byDate.get(date)?.people.length);
  const emptyExtra = empty ? 40 : 0;
  const head = LAYOUT.head + changed.extra + emptyExtra;
  const weekdayTop = pad + head;

  // 週列：週一開始，1 日之前與月底之後留白。
  const weeks: string[][] = [];
  for (const date of dates) {
    if (!weeks.length || weekdayIndex(date) === 0) weeks.push([]);
    weeks[weeks.length - 1].push(date);
  }

  const changedSet = new Set(options.changed);
  const overflowDates: string[] = [];
  const cells: CellLayout[] = [];
  let y = weekdayTop + LAYOUT.weekdayHeight + gap;
  for (const week of weeks) {
    const contents = week.map(date => {
      const day = byDate.get(date) ?? { date, isDayOff: false, people: [] };
      const content = cellContent(day, options.expand.has(date));
      if (content.overflow) overflowDates.push(date);
      return { date, day, content };
    });
    const height = Math.max(...contents.map(c => c.content.height));
    for (const { date, day, content } of contents) {
      cells.push({
        date,
        dayOfMonth: Number(date.slice(8, 10)),
        x: pad + weekdayIndex(date) * (COLUMN_WIDTH + gap),
        y,
        height,
        isDayOff: day.isDayOff,
        past: date < options.today,
        changed: options.update && changedSet.has(date),
        lines: content.lines,
      });
    }
    y += height + gap;
  }
  const height = y + LAYOUT.footer;
  return {
    month: options.month,
    width: LAYOUT.width,
    height,
    title,
    update: options.update,
    changedLines: changed.lines,
    titleY,
    emptyNoticeY: empty ? weekdayTop - 18 : null,
    weekdayY: weekdayTop,
    cells,
    footerY: height - 20,
    syncedLabel: options.syncedLabel,
    overflowDates,
  };
}

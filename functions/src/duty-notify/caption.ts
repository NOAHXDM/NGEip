import { layoutNotice, LayoutOptions, NoticeLayout } from "./layout";
import { NoticeDay, NoticeError, NoticePerson, noticeTitle, shortDate } from "./model";
import { captionSafe, cleanText } from "./text";

/** Telegram 圖片說明上限 1,024 字元；以 UTF-16 code unit 計算（String.length），對中文與 emoji 較保守。 */
export const CAPTION_LIMIT = 1024;
/** Telegram sendPhoto：寬高合計 10,000、長寬比 20 以內（檔案 10 MB 於繪圖後檢查）。 */
export const PHOTO_DIMENSION_SUM = 10_000;
export const PHOTO_RATIO = 20;

export function displayName(person: NoticePerson): string {
  const main = cleanText(person.main);
  return person.sub ? `${main}（${cleanText(person.sub)}）` : main;
}

export function captionHeader(month: string, update: boolean, changed: string[]): string {
  const lines = [`${update ? "【更新】" : ""}${noticeTitle(month)}`];
  if (update && changed.length) lines.push(`異動：${changed.map(shortDate).join("、")}`);
  return lines.join("\n");
}

export interface ComposeInput extends Omit<LayoutOptions, "expand"> {
  days: NoticeDay[];
}

export interface Composed {
  layout: NoticeLayout;
  caption: string;
  /** 在圖內展開完整名單的日期（供 log 診斷）。 */
  expanded: string[];
}

/**
 * 圖片＋說明文字：圖內被截斷或省略人名的日期，先在說明文字逐日補完整名單；
 * 名單含 @、網址等不能放進說明文字，或合計超過上限時，改在圖內展開該格。
 * 展開後仍超出 Telegram 圖片限制時拋 LAYOUT_LIMIT，不送殘缺名單。
 */
export function composeNotice(input: ComposeInput): Composed {
  const { days, ...options } = input;
  const byDate = new Map(days.map(day => [day.date, day]));
  const header = captionHeader(options.month, options.update, options.changed);
  const base = layoutNotice(days, { ...options, expand: new Set() });

  const expand = new Set<string>();
  const listLines: string[] = [];
  for (const date of base.overflowDates) {
    const names = (byDate.get(date)?.people ?? []).map(displayName);
    if (names.every(captionSafe)) listLines.push(`${shortDate(date)} 完整名單：${names.join("、")}`);
    else expand.add(date);
  }
  let caption = [header, ...listLines].join("\n");
  if (caption.length > CAPTION_LIMIT) {
    caption = header;
    for (const date of base.overflowDates) expand.add(date);
  }
  const layout = expand.size ? layoutNotice(days, { ...options, expand }) : base;
  if (layout.width + layout.height > PHOTO_DIMENSION_SUM || layout.height / layout.width > PHOTO_RATIO || caption.length > CAPTION_LIMIT) {
    throw new NoticeError("LAYOUT_LIMIT");
  }
  return { layout, caption, expanded: [...expand].sort() };
}

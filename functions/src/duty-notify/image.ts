import { COLUMN_WIDTH, LAYOUT, NoticeLayout, TextTone } from "./layout";
import { escapeXml } from "./text";

/** 色彩沿用 design.html（DESIGN.md token 的靜態值）。 */
const COLOR = {
  text: "#172b46", secondary: "#52647b", divider: "#dce5f1", background: "#f3f7fd", primary: "#005cbb",
  error: "#ba1a1a", dayOffBg: "#ffedea", dayOffBorder: "#ffd5cf", changed: "#8a5a00", changedBg: "#fff0cf",
} as const;
export const FONT_FAMILY = "Noto Sans TC";
const WEEKDAYS = ["週一", "週二", "週三", "週四", "週五", "週六", "週日"];
const TONE: Record<TextTone, string> = { text: COLOR.text, secondary: COLOR.secondary, primary: COLOR.primary };

/** 版面 → SVG。所有文字一律 XML escape；不畫職能名稱、色條或圖例。 */
export function renderSvg(layout: NoticeLayout): string {
  const { width: W, height: H } = layout;
  const { pad, gap, weekdayHeight } = LAYOUT;
  const parts: string[] = [];
  const text = (x: number, y: number, value: string, attrs: string) =>
    `<text x="${round(x)}" y="${round(y)}" ${attrs}>${escapeXml(value)}</text>`;

  parts.push(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family="${FONT_FAMILY}">`);
  parts.push(`<rect width="${W}" height="${H}" fill="#ffffff"/>`);
  if (layout.update) parts.push(text(pad, pad + 22, "【更新】", `font-size="20" font-weight="700" fill="${COLOR.changed}"`));
  parts.push(text(pad, layout.titleY, layout.title, `font-size="${LAYOUT.titleSize}" font-weight="700" fill="${COLOR.text}"`));
  for (const line of layout.changedLines) {
    parts.push(text(line.x, line.y, line.text,
      `font-size="${LAYOUT.changedSize}" font-weight="700" fill="${COLOR.changed}"${line.anchor === "end" ? ' text-anchor="end"' : ""}`));
  }
  if (layout.emptyNoticeY !== null) {
    parts.push(text(W / 2, layout.emptyNoticeY, "目前班表未列出 on-call 人員", `font-size="22" font-weight="700" fill="${COLOR.secondary}" text-anchor="middle"`));
  }
  parts.push(`<rect x="${pad}" y="${layout.weekdayY}" width="${W - pad * 2}" height="${weekdayHeight}" rx="12" fill="${COLOR.background}"/>`);
  WEEKDAYS.forEach((label, i) => {
    parts.push(text(pad + i * (COLUMN_WIDTH + gap) + COLUMN_WIDTH / 2, layout.weekdayY + 30, label,
      `font-size="20" font-weight="600" text-anchor="middle" fill="${i >= 5 ? COLOR.error : COLOR.text}"`));
  });

  for (const cell of layout.cells) {
    const fill = cell.isDayOff ? COLOR.dayOffBg : "#ffffff";
    const stroke = cell.changed ? COLOR.changed : cell.isDayOff ? COLOR.dayOffBorder : COLOR.divider;
    parts.push(`<g${cell.past ? ' opacity="0.35"' : ""} data-date="${cell.date}">`);
    parts.push(`<rect x="${round(cell.x)}" y="${cell.y}" width="${round(COLUMN_WIDTH)}" height="${cell.height}" rx="16" fill="${fill}" stroke="${stroke}" stroke-width="${cell.changed ? 4 : 1.5}"/>`);
    parts.push(text(cell.x + 14, cell.y + 34, String(cell.dayOfMonth), `font-size="26" font-weight="700" fill="${cell.isDayOff ? COLOR.error : COLOR.text}"`));
    if (cell.changed) {
      parts.push(`<rect x="${round(cell.x + COLUMN_WIDTH - 66)}" y="${cell.y + 12}" width="54" height="28" rx="14" fill="${COLOR.changedBg}"/>`);
      parts.push(text(cell.x + COLUMN_WIDTH - 39, cell.y + 32, "異動", `font-size="16" font-weight="700" fill="${COLOR.changed}" text-anchor="middle"`));
    }
    for (const line of cell.lines) {
      parts.push(text(cell.x + line.dx, cell.y + line.dy, line.text,
        `font-size="${line.size}"${line.bold ? ' font-weight="700"' : ""} fill="${TONE[line.tone]}"`));
    }
    parts.push("</g>");
  }
  parts.push(text(pad, layout.footerY, `同步於 ${layout.syncedLabel}`, `font-size="18" fill="${COLOR.secondary}"`));
  parts.push("</svg>");
  return parts.join("\n");
}

function round(value: number): number {
  return Math.round(value * 100) / 100;
}

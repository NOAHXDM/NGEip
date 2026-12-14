/**
 * 文字清理與寬度估算（繪圖與說明文字共用）。
 *
 * 寬度以保守表估算：CJK 等全形字 1em；半形依字形粗分 0.3／0.6／0.7／0.92em，
 * 寧可多估而截斷，也不讓文字超出格子。
 */

// C0／C1 控制字元、行分隔與 bidi 控制字元：一律換成空白，避免換行注入、XML 非法字元或顯示順序被反轉。
// 以碼位範圍表示，避免原始碼內出現不可見字元。
const CONTROL_RANGES: [number, number][] = [
  [0x0000, 0x001f], [0x007f, 0x009f], [0x200e, 0x200f], [0x2028, 0x2029], [0x202a, 0x202e], [0x2066, 0x2069], [0xfffe, 0xffff],
];

export function isControlChar(ch: string): boolean {
  const code = ch.codePointAt(0)!;
  return CONTROL_RANGES.some(([from, to]) => code >= from && code <= to);
}

export function cleanText(value: string): string {
  let out = "";
  for (const ch of value) out += isControlChar(ch) ? " " : ch;
  return out.replace(/\s+/g, " ").trim();
}

/** 說明文字不可出現的內容：@ 提及與可能被 Telegram 自動連結的網址或網域。 */
const CAPTION_UNSAFE = /[@＠]|[a-z][a-z0-9+.-]*:\/\/|www\.|t\.me|telegram\.(?:me|dog)|[a-z0-9-]\s*[.。．]\s*[a-z]{2,}/i;

export function captionSafe(value: string): boolean {
  return !CAPTION_UNSAFE.test(value);
}

const NARROW = new Set("iIl.,:;'!|`".split(""));
const WIDE = new Set("MWmw@%".split(""));

export function charWidth(ch: string, size: number): number {
  const code = ch.codePointAt(0)!;
  if (code > 0xff) return size;
  if (NARROW.has(ch)) return size * 0.3;
  if (WIDE.has(ch)) return size * 0.92;
  if (/[A-Z0-9#&]/.test(ch)) return size * 0.7;
  return size * 0.6;
}

export function textWidth(value: string, size: number): number {
  let width = 0;
  for (const ch of value) width += charWidth(ch, size);
  return width;
}

/** 單行截斷：放不下時保留前段並加「…」。 */
export function fitText(value: string, size: number, max: number): { text: string; truncated: boolean } {
  if (textWidth(value, size) <= max) return { text: value, truncated: false };
  let out = "";
  for (const ch of value) {
    if (textWidth(out + ch + "…", size) > max) break;
    out += ch;
  }
  return { text: `${out}…`, truncated: true };
}

/** 依寬度逐字換行（展開完整名單時使用），每行至少一個字。 */
export function wrapText(value: string, size: number, max: number): string[] {
  const lines: string[] = [];
  let line = "";
  for (const ch of value) {
    if (line && textWidth(line + ch, size) > max) {
      lines.push(line);
      line = ch === " " ? "" : ch;
    } else line += ch;
  }
  if (line || !lines.length) lines.push(line);
  return lines;
}

export function escapeXml(value: string): string {
  return value.replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

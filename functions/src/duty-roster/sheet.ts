import { serialToDate } from "./month";
import { DutyError, SheetDay } from "./model";

/** 標頭列 C、D 欄為 `oncall`；G 欄起為人名。 */
const ONCALL_COLUMNS = [2, 3];
const MEMBER_START = 6;

function text(cell: unknown): string {
  if (cell === null || cell === undefined) return "";
  return String(cell).trim();
}

export interface ParsedSheet {
  days: Map<string, SheetDay>;
  members: string[];
  warnings: string[];
}

/**
 * 解析 Sheets `values.get`（UNFORMATTED_VALUE／SERIAL_NUMBER）回傳的 `values`。
 * - A 欄非數字或不在該月的列（含彙總列）略過。
 * - 同一日期重複時只採用第一列並提示。
 * - 找不到 `oncall` 標頭視為格式錯誤（整月失敗）。
 */
export function parseRosterValues(values: unknown, month: string): ParsedSheet {
  if (!Array.isArray(values)) throw new DutyError("failed-precondition", "SHEET_FORMAT_INVALID");
  const rows = values.map(row => (Array.isArray(row) ? row : []));
  const header = rows.find(row => text(row[2]).toLowerCase() === "oncall");
  if (!header) throw new DutyError("failed-precondition", "SHEET_FORMAT_INVALID");

  const members = header.slice(MEMBER_START).map(text);
  const days = new Map<string, SheetDay>();
  const warnings: string[] = [];

  for (const row of rows) {
    const date = serialToDate(row[0]);
    if (!date || !date.startsWith(`${month}-`)) continue;
    if (days.has(date)) {
      warnings.push(`試算表 ${date} 有重複列，只採用第一列`);
      continue;
    }
    const day: SheetDay = { early: [], middle: [], onCall: [], detail: [] };
    members.forEach((name, index) => {
      const code = text(row[MEMBER_START + index]);
      if (!name || !code) return;
      if (code === "早") day.early.push(name);
      else if (code === "中") day.middle.push(name);
      day.detail.push({ name, code });
    });
    day.onCall = ONCALL_COLUMNS.map(column => text(row[column])).filter(Boolean);
    days.set(date, day);
  }

  return { days, members: members.filter(Boolean), warnings };
}

import ExcelJS from "exceljs";
import { localDate } from "./calendar";
import { TelegramClient as SharedTelegramClient, TelegramError } from "../shared/telegram";
import { Artifact, ReportError, ReportRow, requireValue } from "./model";

const XLSX_MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

export async function buildArtifact(rows: ReportRow[], start: string, end: string): Promise<Artifact> {
  const display = (date: string) => `${localDate(Date.parse(date))} 17:30`;
  const caption = `[每週報表] ${display(start)} ～ ${display(end)}\n本期共 ${rows.length} 筆`;
  const filename = `${localDate(Date.parse(start)).replaceAll("-", "")}~${localDate(Date.parse(end)).replaceAll("-", "")}每周報表.xlsx`;
  if (!rows.length) return { caption, filename };
  const workbook = new ExcelJS.Workbook();
  workbook.created = new Date(end);
  workbook.modified = new Date(end);
  const sheet = workbook.addWorksheet("Sheet");
  sheet.getColumn(1).width = 91;
  for (const row of rows) {
    requireValue(row.summary.length <= 32767, "SUMMARY_TOO_LONG", 502);
    // 明確字串值，包含以 =、+、-、@ 開頭的標題都不會變成公式。
    sheet.addRow([row.summary]);
  }
  const bytes = Buffer.from(await workbook.xlsx.writeBuffer());
  requireValue(bytes.length < 49_000_000, "REPORT_TOO_LARGE", 502);
  return { caption, filename, bytes };
}

/**
 * JSM 週報的投遞介面：沿用共用 Telegram 用戶端，錯誤對應回週報既有代碼
 * （拒收為確定未送出，逾時與 5xx 為結果不明，需人工確認）。
 */
export class TelegramClient {
  private readonly client: SharedTelegramClient;
  constructor(token: string, chatId: string, fetcher: typeof fetch = fetch) {
    try {
      this.client = new SharedTelegramClient(token, chatId, fetcher);
    } catch {
      throw new ReportError("TELEGRAM_CONFIG", 503);
    }
  }
  async send(artifact: Artifact): Promise<number> {
    try {
      return artifact.bytes
        ? await this.client.sendDocument(artifact.bytes, artifact.filename, XLSX_MIME, artifact.caption)
        : await this.client.sendMessage(artifact.caption);
    } catch (error) {
      if (error instanceof TelegramError && error.code === "TELEGRAM_REJECTED") throw new ReportError("TELEGRAM_REJECTED", 502);
      throw new ReportError("DELIVERY_UNKNOWN", 502);
    }
  }
}

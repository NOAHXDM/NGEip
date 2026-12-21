/**
 * Telegram Bot API 用戶端（JSM 每週報表與 016 值班通知共用）。
 *
 * 錯誤只保留穩定代碼：例外原文、請求 URL（內含 bot token）與回應內容都不外傳，
 * 呼叫端只能拿 `TelegramError.code` 記錄或對應自己的錯誤模型。
 */
export type TelegramErrorCode = "TELEGRAM_CONFIG" | "TELEGRAM_REJECTED" | "TELEGRAM_TIMEOUT" | "TELEGRAM_SERVER";

export class TelegramError extends Error {
  constructor(public readonly code: TelegramErrorCode) {
    super(code);
  }
}

export const TELEGRAM_TIMEOUT_MS = 45_000;

export class TelegramClient {
  constructor(
    private readonly token: string,
    private readonly chatId: string,
    private readonly fetcher: typeof fetch = fetch,
    private readonly timeoutMs = TELEGRAM_TIMEOUT_MS,
  ) {
    if (!/^\d+:[A-Za-z0-9_-]+$/.test(token) || !/^-?\d+$/.test(chatId)) throw new TelegramError("TELEGRAM_CONFIG");
  }

  sendMessage(text: string): Promise<number> {
    const form = this.form();
    form.set("text", text);
    return this.post("sendMessage", form);
  }

  sendDocument(bytes: Uint8Array, filename: string, mimeType: string, caption: string): Promise<number> {
    const form = this.form();
    form.set("caption", caption);
    form.set("document", new Blob([new Uint8Array(bytes)], { type: mimeType }), filename);
    return this.post("sendDocument", form);
  }

  /** 純文字 caption（不帶 parse_mode）。 */
  sendPhoto(png: Uint8Array, caption: string, filename = "photo.png"): Promise<number> {
    const form = this.form();
    form.set("caption", caption);
    form.set("photo", new Blob([new Uint8Array(png)], { type: "image/png" }), filename);
    return this.post("sendPhoto", form);
  }

  private form(): FormData {
    const form = new FormData();
    form.set("chat_id", this.chatId);
    return form;
  }

  private async post(method: string, form: FormData): Promise<number> {
    try {
      const response = await this.fetcher(`https://api.telegram.org/bot${this.token}/${method}`, {
        method: "POST", body: form, redirect: "error", signal: AbortSignal.timeout(this.timeoutMs),
      });
      // 讀 body 時逾時要往外拋（記 TELEGRAM_TIMEOUT）；只有內容無法解析才當作無法判讀。
      const body = await response.json().catch((error: unknown) => {
        if (isTimeout(error)) throw error;
        return null;
      }) as { ok?: boolean; result?: { message_id?: number } } | null;
      // Telegram 明確拒絕（4xx 且 ok:false）才視為確定未送出；5xx 或無法判讀一律結果不明。
      if (!response.ok && response.status >= 400 && response.status < 500 && body?.ok === false) {
        throw new TelegramError("TELEGRAM_REJECTED");
      }
      if (!response.ok || body?.ok !== true || !Number.isSafeInteger(body.result?.message_id)) {
        throw new TelegramError("TELEGRAM_SERVER");
      }
      return body.result!.message_id!;
    } catch (error) {
      if (error instanceof TelegramError) throw error;
      if (isTimeout(error)) throw new TelegramError("TELEGRAM_TIMEOUT");
      throw new TelegramError("TELEGRAM_SERVER");
    }
  }
}

function isTimeout(error: unknown): boolean {
  return error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError");
}

import { defineSecret } from "firebase-functions/params";

/**
 * JSM 每週報表與 016 值班通知共用同一個 bot 與群組。
 * 輪替 token 或更換群組會同時影響兩個功能（見 docs/runbooks/duty-oncall-telegram.md）。
 */
export const telegramToken = defineSecret("JSM_WEEKLY_TELEGRAM_TOKEN");
export const telegramChatId = defineSecret("JSM_WEEKLY_TELEGRAM_CHAT_ID");

import { logger } from "firebase-functions";
import { defineBoolean, defineList } from "firebase-functions/params";
import { onSchedule } from "firebase-functions/v2/scheduler";

import { adminFirestore } from "../admin-app";
import { DUTY_RUNTIME_SERVICE_ACCOUNT, syncDependencies } from "../duty-roster/http";
import { SCHEDULE_ACTOR } from "../duty-roster/model";
import { runMonthlySync, SyncLogger } from "../duty-roster/service";
import { TelegramClient } from "../shared/telegram";
import { telegramChatId, telegramToken } from "../shared/telegram-params";
import { rasterize } from "./rasterize";
import { NotifyDependencies, runDailyNotice } from "./service";
import { FirestoreNotifyStore } from "./store";

const enabled = defineBoolean("DUTY_NOTIFY_ENABLED", {
  default: false,
  description: "016 下月 On-call 班表 Telegram 通知；false 時只寫 log，不同步、不發送、不寫 dutyNotifyState。",
});
const jobTitles = defineList("DUTY_NOTIFY_JOB_TITLES", {
  default: ["Quality Assurance", "Project Manager"],
  description: "放進通知的職能（職稱 trim 後完全比對）；只用來挑人，不出現在通知內容。",
});

function dependencies(): NotifyDependencies {
  const sync = syncDependencies();
  return {
    sync: (month, mode) => runMonthlySync(sync, month, SCHEDULE_ACTOR, mode),
    store: new FirestoreNotifyStore(adminFirestore()),
    rasterize: svg => rasterize(svg),
    telegram: () => new TelegramClient(telegramToken.value(), telegramChatId.value()),
    jobTitles: jobTitles.value(),
    now: Date.now,
    log: logger,
  };
}

/** 排程 adapter：捕捉所有錯誤後正常結束，不觸發排程重試；任何失敗都等隔天 09:00。 */
export function createNotifyHandler(
  getDeps: () => NotifyDependencies = dependencies,
  isEnabled: () => boolean = () => enabled.value(),
  log: SyncLogger = logger,
) {
  return async () => {
    try {
      if (!isEnabled()) {
        log.info("值班通知未啟用（DUTY_NOTIFY_ENABLED=false），略過", { component: "duty-notify" });
        return;
      }
      const outcomes = await runDailyNotice(getDeps());
      log.info("值班通知每日檢查結果", { component: "duty-notify", outcomes });
    } catch (error) {
      log.error("值班通知每日檢查失敗", {
        component: "duty-notify", errorCode: "NOTICE_FAILED", errorName: error instanceof Error ? error.name : typeof error,
      });
    }
  };
}

export const notifyDutyOnCallDaily = onSchedule({
  schedule: "0 9 * * *",
  timeZone: "Asia/Taipei",
  region: "asia-east1",
  serviceAccount: DUTY_RUNTIME_SERVICE_ACCOUNT,
  secrets: [telegramToken, telegramChatId],
  // 月底兩個月份：各同步約 120 秒＋繪圖發送約 60 秒，另留餘裕。
  timeoutSeconds: 540,
  // resvg 繪圖與兩套 CJK 字型。
  memory: "1GiB",
  // 不設 retryCount：任何失敗都等隔天 09:00。
}, createNotifyHandler());

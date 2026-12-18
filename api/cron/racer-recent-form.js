/**
 * 直近30走の2連対率ランキングの元の表（racer_recent_form）を毎朝数え直す Vercel Cron。
 * 案・SQL・手順: docs/design/racer-recent-form/db-draft.md。実装: scripts/lib/racerRecentFormJob.js
 * 外部サイトへの通信は無い（DB の中の集計。ADR-0066 改訂1）。
 *
 * モード（scrape_job_state.mode の job='racer_recent_form'）:
 *   off（または行なし）  何もしない（最初の起動で off の行ができる。live にするのはオーナー）
 *   shadow              数えるだけ（書かない）
 *   live                書く
 *
 * cron式（vercel.json に人が足す。この PR では足さない）はUTC。JST換算:
 *   `20 21 * * *`  06:20 JST（racer_st_ranking の 06:10 の後。前日の結果が race_facts に入った後）
 *   `50 21 * * *`  06:50 JST（補足。06:20 が失敗・途中で打ち切りだった場合のみ処理する）
 *
 * maxDuration は、レジストリ（racer_recent_form.maxDurationSec）と同じ値をリテラルで書く。
 */
import { createScrapeCronHandler } from "../../scripts/lib/scrapeJobs/cronWrapper.js";
import { runRacerRecentFormJob } from "../../scripts/lib/racerRecentFormJob.js";

export const config = {
  maxDuration: 300,
};

export default createScrapeCronHandler({
  job: "racer_recent_form",
  run: async (ctx) =>
    runRacerRecentFormJob({
      client: ctx.client,
      today: ctx.targetDate,
      dryRun: ctx.mode !== "live",
      shouldStop: ctx.shouldStop,
    }),
});

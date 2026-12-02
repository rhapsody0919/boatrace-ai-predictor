/**
 * 全国の人気×枠番ごとの着順の数（popularity_finish_distribution、BOA-1745）を毎晩数え直す Vercel Cron。
 * 案・SQL・手順: docs/design/popularity-finish/db-draft.md。実装: scripts/lib/popularityFinishDistributionJob.js
 * 外部サイトへの通信は無い（DB の中の集計。ADR-0066 改訂1）。使い方の線は ADR-0115。
 *
 * モード（scrape_job_state.mode の job='popularity_finish_distribution'）:
 *   off（または行なし）  何もしない（最初の起動で off の行ができる。shadow・live にするのはオーナー）
 *   shadow              数えるだけ（書かない）
 *   live                書く
 *
 * cron式（vercel.json に人が足す）はUTC。JST換算:
 *   `30 22 * * *`  07:30 JST（前日の結果の取り直しの後）
 *   `30 3 * * *`   12:30 JST（補足。07:30 が失敗・途中で打ち切りだった場合のみ処理する）
 *
 * maxDuration は、レジストリ（popularity_finish_distribution.maxDurationSec）と同じ値をリテラルで書く。
 */
import { createScrapeCronHandler } from "../../scripts/lib/scrapeJobs/cronWrapper.js";
import { runPopularityFinishDistributionJob } from "../../scripts/lib/popularityFinishDistributionJob.js";

export const config = {
  maxDuration: 300,
};

export default createScrapeCronHandler({
  job: "popularity_finish_distribution",
  run: async (ctx) =>
    runPopularityFinishDistributionJob({
      client: ctx.client,
      today: ctx.targetDate,
      now: ctx.now(),
      dryRun: ctx.mode !== "live",
      shouldStop: ctx.shouldStop,
    }),
});

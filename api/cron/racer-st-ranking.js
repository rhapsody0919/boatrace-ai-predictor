/**
 * スタートの速さランキングの元の表（racer_st_ranking）を毎朝数え直す Vercel Cron。
 * 案・SQL・手順: docs/design/racer-st-ranking/db-draft.md。実装: scripts/lib/racerStRankingJob.js
 * 外部サイトへの通信は無い（DB の中の集計。ADR-0066 改訂1）。
 *
 * モード（scrape_job_state.mode の job='racer_st_ranking'）:
 *   off（または行なし）  何もしない（最初の起動で off の行ができる。live にするのはオーナー）
 *   shadow              数えるだけ（書かない）
 *   live                書く
 *
 * cron式（vercel.json に人が足す）はUTC。JST換算:
 *   `10 21 * * *`  06:10 JST（前日の結果が race_facts に入った後）
 *   `40 21 * * *`  06:40 JST（補足。06:10 が失敗・途中で打ち切りだった場合のみ処理する）
 *
 * maxDuration は、レジストリ（racer_st_ranking.maxDurationSec）と同じ値をリテラルで書く。
 */
import { createScrapeCronHandler } from "../../scripts/lib/scrapeJobs/cronWrapper.js";
import { adjustLatestFWithFlying } from "../../scripts/lib/racerFlyingAdjust.js";
import { collectLatestF, runRacerStRankingJob } from "../../scripts/lib/racerStRankingJob.js";

export const config = {
  maxDuration: 300,
};

export default createScrapeCronHandler({
  job: "racer_st_ranking",
  run: async (ctx) =>
    runRacerStRankingJob({
      client: ctx.client,
      today: ctx.targetDate,
      dryRun: ctx.mode !== "live",
      shouldStop: ctx.shouldStop,
      fetchLatestF: collectLatestF,
      adjustLatestF: adjustLatestFWithFlying,
    }),
});

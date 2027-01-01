/**
 * 「人気と実際の勝ち数」の日ごとの数（マイグレーション 246）を作る Vercel Cron。実装: scripts/lib/racerPopularityRecordJob.js
 * モード（scrape_job_state の job='racer_popularity_record'）: off か行なしは何もしない・shadow は数えるだけ・live は書く。
 * cron 式（vercel.json、UTC）: `20 23 * * *` = 08:20 JST、`40 3 * * *` = 12:40 JST（朝の回で残った日の続き）
 * maxDuration はレジストリの maxDurationSec と同じ値をリテラルで書く。
 */
import { createScrapeCronHandler } from "../../scripts/lib/scrapeJobs/cronWrapper.js";
import { runRacerPopularityRecordJob } from "../../scripts/lib/racerPopularityRecordJob.js";

export const config = {
  maxDuration: 300,
};

export default createScrapeCronHandler({
  job: "racer_popularity_record",
  run: async (ctx) =>
    runRacerPopularityRecordJob({
      client: ctx.client,
      today: ctx.targetDate,
      now: ctx.now(),
      dryRun: ctx.mode !== "live",
      shouldStop: ctx.shouldStop,
    }),
});

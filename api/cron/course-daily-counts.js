/**
 * 日ごとの数の表2つ（course_daily_counts・waku_nari_daily_counts、マイグレーション 233）を毎晩数え直す Vercel Cron。
 * 案・SQL・手順: docs/design/waku-national-window/db-draft.md §4。実装: scripts/lib/courseDailyCountsJob.js
 * 外部サイトへの通信は無い（DB の中の集計。ADR-0066 改訂1）。窓は [JST の今日−14, 今日) の14日。
 *
 * モード（scrape_job_state.mode の job='course_daily_counts'）:
 *   off（または行なし）  何もしない（最初の起動で off の行ができる。live にするのはオーナー）
 *   shadow              RPC を呼ばない（数えると同時に書く RPC なので、書かずに数える道が無い）。配線の確かめに1回だけ通す
 *   live                数えて書く
 *
 * cron式（vercel.json の1行 `0,30 13 * * *`）はUTC。JST換算:
 *   13:00 UTC  22:00 JST（Kファイルの同期 07:00・補足 12:00 の進入が入った後。db-draft.md §4）
 *   13:30 UTC  22:30 JST（補足。22:00 が失敗した場合のみ処理する）
 *
 * maxDuration は、レジストリ（course_daily_counts.maxDurationSec）と同じ値をリテラルで書く。
 */
import { createScrapeCronHandler } from "../../scripts/lib/scrapeJobs/cronWrapper.js";
import { runCourseDailyCountsJob } from "../../scripts/lib/courseDailyCountsJob.js";

export const config = {
  maxDuration: 300,
};

export default createScrapeCronHandler({
  job: "course_daily_counts",
  run: async (ctx) =>
    runCourseDailyCountsJob({
      client: ctx.client,
      today: ctx.targetDate,
      dryRun: ctx.mode !== "live",
    }),
});

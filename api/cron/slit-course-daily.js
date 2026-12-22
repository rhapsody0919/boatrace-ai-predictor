/**
 * スリット隊形×コースの1日ごとの件数（slit_course_daily・slit_course_days、マイグレーション 226）を毎晩数え直す Vercel Cron。
 * 案・SQL・手順: docs/design/wt-all-venues-board/db-draft.md §3。実装: scripts/lib/slitCourseDailyJob.js
 * 外部サイトへの通信は無い（DB の読み書きだけ。ADR-0066 改訂1）。窓は [JST の昨日−6, 昨日] の7日。
 * 日ごとの表を書いた後に、画面が読む12通りの答え（slit_course_board_cache、244）を作り直す（scripts/lib/slitCourseBoardRefresh.js）。
 *
 * モード（scrape_job_state.mode の job='slit_course_daily'）:
 *   off（または行なし）  何もしない（最初の起動で off の行ができる。shadow・live にするのはオーナー）
 *   shadow              数えるだけ（書かない。report の ms・件数と、12通りの作り直しの ms〔report.board.ms〕を見る）
 *   live                書く
 *
 * cron式（vercel.json に人が足す）はUTC。JST換算:
 *   `50 22 * * *`  07:50 JST（kfile_sync 07:00 の結果が race_facts_main の30分ごとの回に載った後）
 *   `50 3 * * *`   12:50 JST（補足。07:50 が失敗・途中・結果の届き待ちだった場合のみ処理する）
 *
 * maxDuration は、レジストリ（slit_course_daily.maxDurationSec）と同じ値をリテラルで書く。
 */
import { createScrapeCronHandler } from "../../scripts/lib/scrapeJobs/cronWrapper.js";
import { runSlitCourseNightly } from "../../scripts/lib/slitCourseBoardRefresh.js";

export const config = {
  maxDuration: 300,
};

export default createScrapeCronHandler({
  job: "slit_course_daily",
  run: async (ctx) =>
    runSlitCourseNightly({
      client: ctx.client,
      today: ctx.targetDate,
      now: ctx.now(),
      dryRun: ctx.mode !== "live",
      shouldStop: ctx.shouldStop,
    }),
});

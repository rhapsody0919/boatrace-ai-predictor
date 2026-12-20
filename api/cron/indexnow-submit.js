/**
 * 更新した URL を IndexNow（Bing など）へ知らせる（scripts/lib/indexNow.js）。cron（vercel.json、オーナーが足す）は
 * UTC `30 21 * * *` = JST 06:30（05:45 の定時の本番反映の後。sitemap の lastmod が今日の URL だけ送る）。
 * モード（scrape_job_state.mode の job='indexnow_submit'）が off（または行なし）なら何もしない。shadow は送らず件数だけ、live で送る。
 *
 * maxDuration は、レジストリ（indexnow_submit.maxDurationSec）と同じ値をリテラルで書く。
 */
import { createScrapeCronHandler } from "../../scripts/lib/scrapeJobs/cronWrapper.js";
import { createIndexNowRun } from "../../scripts/lib/indexNow.js";

export const config = {
  maxDuration: 60,
};

export default createScrapeCronHandler({
  job: "indexnow_submit",
  run: createIndexNowRun(),
  modeGated: true,
});

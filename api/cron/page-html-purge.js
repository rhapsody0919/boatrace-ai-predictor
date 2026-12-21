/**
 * /api/page-html の CDN の HTML を、入力が変わったときだけ札で捨てる（scripts/lib/pageHtmlPurge.js、docs/design/raw-html-body/design.md §12.2）。
 * cron（vercel.json、**オーナーが足す**。この PR は足さない）は UTC `*\/5 * * * *` = 5分ごと（JST も同じ）。
 * モード（scrape_job_state.mode の job='page_html_purge'）が off（または行なし）なら何もしない。shadow は捨てず、捨てるはずだったかだけを返す。live で捨てる。
 *
 * maxDuration は、レジストリ（page_html_purge.maxDurationSec）と同じ値をリテラルで書く。
 */
import { createScrapeCronHandler } from "../../scripts/lib/scrapeJobs/cronWrapper.js";
import { createPageHtmlPurgeRun } from "../../scripts/lib/pageHtmlPurge.js";

export const config = {
  maxDuration: 60,
};

export default createScrapeCronHandler({
  job: "page_html_purge",
  run: createPageHtmlPurgeRun(),
  modeGated: true,
});

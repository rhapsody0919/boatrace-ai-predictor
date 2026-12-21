/**
 * 5号艇・6号艇アラートの朝のジョブ（outer-alert-morning.yml、docs/design/outer-boats-alert/ops-draft.md §4）の起動。
 * cron（vercel.json、H3 で足す）は UTC: `40 22 * * *`・`10 23 * * *` = JST 07:40・08:10。
 * 起動の本体は scripts/lib/analogyDispatch.js。モード（scrape_job_state.mode の job='outer_alert_dispatch'）が
 * off（または行なし）なら何もしない。shadow は起動せず、起動するはずだったかだけを返す。live で起動する。
 * GitHub のトークンは Vercel の環境変数 GITHUB_ACTIONS_DISPATCH_TOKEN（学習の起動と同じ）。
 *
 * maxDuration は、レジストリ（outer_alert_dispatch.maxDurationSec）と同じ値をリテラルで書く。
 */
import { createScrapeCronHandler } from "../../scripts/lib/scrapeJobs/cronWrapper.js";
import { createAnalogyDispatchRun } from "../../scripts/lib/analogyDispatch.js";

export const config = {
  maxDuration: 60,
};

export default createScrapeCronHandler({
  job: "outer_alert_dispatch",
  run: createAnalogyDispatchRun("outer_alert_morning"),
  modeGated: true,
});

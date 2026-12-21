/**
 * AI予想（5・6号艇アラート）の締切前の再予想（ADR-0117）の Vercel Cron。中身は scripts/lib/outerAlertLive.js。
 * 外部サイトへは通信しない（DB と Storage だけ）。
 *
 * モード（scrape_job_state.mode の job='outer_alert_live'。DB の更新のみで切り替える）:
 *   off（または行なし）  何もしない
 *   shadow              木の評価まで（outer_alert_live へ書かない）
 *   live                書く（画面はまだ読まない。前向きの判定の後に切り替える）
 *
 * cron式（vercel.json）は UTC。`*\/2 21-23,0-14 * * *` ＝ JST 6:00〜23:58 の2分ごと（analogy-exhibition と同じ帯）。
 * maxDuration は、レジストリ（outer_alert_live.maxDurationSec）と同じ値をリテラルで書く。
 */
import { createScrapeCronHandler } from "../../scripts/lib/scrapeJobs/cronWrapper.js";
import { runOuterAlertLive } from "../../scripts/lib/outerAlertLive.js";

export const config = {
  maxDuration: 120,
};

export default createScrapeCronHandler({
  job: "outer_alert_live",
  run: runOuterAlertLive,
});

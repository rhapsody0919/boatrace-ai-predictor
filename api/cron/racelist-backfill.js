/**
 * 公式の出走表（boatrace.jp の racelist）の取り直し（段4、本体の期 2025-12-03〜2026-09-30 の欠け）の Vercel Cron。
 * 設計: docs/design/past-data-backfill/weather-racelist-backfill.md。実装: scripts/lib/racelistBackfill/job.js
 *
 * モード（scrape_job_state.mode の job='racelist_backfill'）:
 *   off（または行なし）  何もしない（最初の起動で off の行ができる。shadow・live にするのはオーナー）
 *   shadow              V0（過去のページが当時の値か）。どのデータの表にも書かない。終われば何もしない
 *   live                race_entries の欠けた列（支部・F数・L数。体重は V0 に落ちたので書かない）と、race_conditions の札・距離の NULL だけを埋める。
 *                       次のときはジョブ自身が off にする: 始めに V0 に通っていない列（落ちた・合否なし）が書く列にある（札・距離は1つでも）／403／取り直しが続けて24件／取得の異常の起動が3回続く
 *
 * cron式（vercel.json に人が足す）はUTC。JST換算:
 *   `*\/5 16-17 * * *`  5分ごと、JST 01:00〜02:55（ジョブの中で 01:00〜03:00 だけ動く）
 *
 * maxDuration は、レジストリ（racelist_backfill.maxDurationSec）と同じ値をリテラルで書く。
 */
import { createScrapeCronHandler } from "../../scripts/lib/scrapeJobs/cronWrapper.js";
import { RACELIST_BACKFILL_JOB, runRacelistBackfill } from "../../scripts/lib/racelistBackfill/job.js";

export const config = {
  maxDuration: 300,
};

export default createScrapeCronHandler({
  job: RACELIST_BACKFILL_JOB,
  run: (ctx) => runRacelistBackfill(ctx),
});

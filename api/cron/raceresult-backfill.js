/**
 * 公式の結果のページ（boatrace.jp の raceresult）の気象の取り直し（段2a、本体の期の前半 2025-12-03〜2026-09-18）の Vercel Cron。
 * 設計: docs/design/past-data-backfill/weather-racelist-backfill.md。実装: scripts/lib/raceresultBackfill/job.js
 *
 * モード（scrape_job_state.mode の job='raceresult_backfill'）:
 *   off（または行なし）  何もしない（最初の起動で off の行ができる。shadow・live にするのはオーナー）
 *   shadow              V0（過去のページが当時の値か）。どのデータの表にも書かない。終われば何もしない
 *   live                race_result_weather に気象を書く（表が無いうちは何もしない）。403・取り直しが続けて24件・取得の異常の起動が3回続くと、ジョブ自身が off にする
 *
 * cron式（vercel.json に人が足す）はUTC。JST換算:
 *   `*\/5 18-19 * * *`  5分ごと、JST 03:00〜04:55（ジョブの中で 03:00〜04:50 だけ動く）
 *
 * maxDuration は、レジストリ（raceresult_backfill.maxDurationSec）と同じ値をリテラルで書く。
 */
import { createScrapeCronHandler } from "../../scripts/lib/scrapeJobs/cronWrapper.js";
import { RACERESULT_BACKFILL_JOB, runRaceresultBackfill } from "../../scripts/lib/raceresultBackfill/job.js";

export const config = {
  maxDuration: 300,
};

export default createScrapeCronHandler({
  job: RACERESULT_BACKFILL_JOB,
  run: (ctx) => runRaceresultBackfill(ctx),
});

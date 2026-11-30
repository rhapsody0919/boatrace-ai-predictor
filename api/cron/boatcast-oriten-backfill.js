/**
 * BOATCAST のオリジナル展示（bc_oriten）の過去分（段1、2024-03-11〜前日）の Vercel Cron。
 * 設計: docs/design/past-data-backfill/oriten-backfill.md。実装: scripts/lib/boatcast/oritenBackfillJob.js
 *
 * モード（scrape_job_state.mode の job='boatcast_oriten_backfill'）:
 *   off（または行なし）  何もしない（最初の起動で off の行ができる。shadow・live にするのはオーナー）
 *   shadow              V0（過去のファイルが当時の値か・kb の期間の抜き取り）。どのデータの表にも書かない。終われば何もしない
 *   live                取り込む。カナリア・1日まるごと空が2日・取得の異常の起動が3回続くと、ジョブ自身が off にする
 *
 * cron式（vercel.json に人が足す）はUTC。JST換算:
 *   `*\/15 14-20 * * *`  15分ごと、JST 23:00〜05:45（ジョブの中で 23:00〜05:30 だけ動く）
 *
 * maxDuration は、レジストリ（boatcast_oriten_backfill.maxDurationSec）と同じ値をリテラルで書く。
 */
import { createScrapeCronHandler } from "../../scripts/lib/scrapeJobs/cronWrapper.js";
import { ORITEN_BACKFILL_JOB, runOritenBackfill } from "../../scripts/lib/boatcast/oritenBackfillJob.js";

export const config = {
  maxDuration: 300,
};

export default createScrapeCronHandler({
  job: ORITEN_BACKFILL_JOB,
  run: (ctx) => runOritenBackfill(ctx),
});

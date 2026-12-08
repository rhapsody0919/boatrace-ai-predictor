/**
 * 公式の直前情報（boatrace.jp の beforeinfo）の過去分（段3、2019-04-01〜2025-12-02）の Vercel Cron。
 * 設計: docs/design/past-data-backfill/beforeinfo-backfill.md。実装: scripts/lib/beforeinfoBackfill/job.js
 *
 * モード（scrape_job_state.mode の job='beforeinfo_backfill'）:
 *   off（または行なし）  何もしない（最初の起動で off の行ができる。shadow・live にするのはオーナー）
 *   shadow              V0（過去のページが当時の値か）。どのデータの表にも書かない。終われば何もしない
 *   live                取り込む。403・スタート展示の無い日がまるごと2日・取得の異常（5xx・時間切れ）の起動が3回続くと、ジョブ自身が off にする
 *
 * cron式（vercel.json に人が足す）はUTC。JST換算:
 *   `*\/5 13-19 * * *`  5分ごと、JST 22:00〜04:55（ジョブの中で 22:00〜04:50 だけ動く。racer_profiles の朝は 03:00 まで。案B）
 *
 * maxDuration は、レジストリ（beforeinfo_backfill.maxDurationSec）と同じ値をリテラルで書く。
 */
import { createScrapeCronHandler } from "../../scripts/lib/scrapeJobs/cronWrapper.js";
import { BEFOREINFO_BACKFILL_JOB, runBeforeinfoBackfill } from "../../scripts/lib/beforeinfoBackfill/job.js";

export const config = {
  maxDuration: 300,
};

export default createScrapeCronHandler({
  job: BEFOREINFO_BACKFILL_JOB,
  run: (ctx) => runBeforeinfoBackfill(ctx),
});

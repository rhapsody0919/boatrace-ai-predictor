/**
 * 気象庁の潮位表（推算）の Vercel Cron。今年と翌年の「地点×年」を、取り込み済みでなければ取り込む。実装: scripts/lib/tideTableJob.js
 * 設計: docs/design/data-gaps/db-draft.md §2・§5（オーナーの決定 2026-12-04「干満のある全ての会場で作る」）
 *
 * cron式（vercel.json、人が足す。この PR では足さない）はUTC:
 *   UTC 20:30 ＝ JST 05:30（指定時刻）
 *   UTC 21:10 ＝ JST 06:10（補足。05:30 が incomplete で終わった日だけ処理する）
 * 05:30 にする理由: 開催時間帯と、他の日次ジョブ（04:00 の節・06:00 の fan・07:00 の K）を避けるため。
 *
 * モード（scrape_job_state.mode の job='tide_table'）: off（または行なし）は何もしない。shadow は取得・解析のみ。live は書く。
 * 表 tide_station_daily（マイグレーションは窓口、適用はオーナーの db-apply）が本番に入るまで live にしない。
 *
 * maxDuration は、レジストリ（tide_table.maxDurationSec）と同じ値をリテラルで書く。
 */
import { createScrapeCronHandler } from "../../scripts/lib/scrapeJobs/cronWrapper.js";
import { runTideTableJob } from "../../scripts/lib/tideTableJob.js";

export const config = {
  maxDuration: 120,
};

export default createScrapeCronHandler({
  job: "tide_table",
  run: (ctx) => runTideTableJob(ctx),
});

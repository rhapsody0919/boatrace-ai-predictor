/**
 * 締切2分前と1分前の3連単オッズの Vercel Cron（オーナー 2027-01-01）。
 *
 * 予定表（scrape_slots）の `odds_near` スロット（締切の3分前・2分前が期限）を共通ラッパで消化する。ハンドラーが
 * 締切の120秒前・60秒前まで待ってから取り、race_odds_near へ保存する（scripts/lib/scrapeJobs/nearOddsHandlers.js）。
 *
 * モード（scrape_job_state.mode の job='odds_near'）: off（または行なし）は何もしない。shadow は取得・解析のみ。
 * live で書き込む。
 *
 * cron式（vercel.json）はUTC。`* 22-23,0-14 * * *` = 毎分、JST 07:00〜23:59（待ちは起動の次の分の頭まで）。
 * レジストリの登録と vercel.json の cron の行がそろうまで起動しない。登録の無い間に呼ばれても、認証の後は
 * 「未登録のジョブ」の 500 を返すだけで、DB にも取得先にも触れない。
 *
 * maxDuration はレジストリに書く maxDurationSec と同じ値をリテラルで書く（Vercel がビルド時に静的に読む）。
 */
import { createScrapeCronHandler } from "../../scripts/lib/scrapeJobs/cronWrapper.js";
import { createNearOddsSlotHandler } from "../../scripts/lib/scrapeJobs/nearOddsHandlers.js";

export const config = {
  maxDuration: 150,
};

export default createScrapeCronHandler({
  job: "odds_near",
  handleSlot: createNearOddsSlotHandler(),
});

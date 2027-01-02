/**
 * ボット向け HTML（ADR 0089 第2段、BOA-848）: /today（本日のデータ一覧）の部分集合。GET /api/bot-page/today
 *
 * 材料は morning_digest_days・morning_digest_rows（人の画面と同じ2表・同じ anon キー）と、当日の races の今の締切・中止（時間切れ3秒）。選手の一覧は出さない。
 * ランタイムは Node、リージョンは syd1（vercel.json の functions）。中身は api/_lib/botToday.js
 */
import { createTodayBotHandler } from "../_lib/botToday.js";
import { readDayRaces } from "../_lib/pageHtmlData.js";

export const config = {
  maxDuration: 15,
};

export default createTodayBotHandler({ readDayRaces });

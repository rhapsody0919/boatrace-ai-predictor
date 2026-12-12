/**
 * 5号艇・6号艇アラートの新人全体の月の平均（outer_alert_daily.rookie_day・rookie_monthly_avg）を、過去24か月の race_facts から積み直す過去分の CLI
 * （plan「過去分は同じ処理を CLI で」。朝のジョブ generate-rookie-daily.js は前日の1日分しか作らない）。
 *
 * - 書くのは既にある行（--from〜--to）の rookie_day・rookie_monthly_avg の2列だけ。boats・alerts・calib は触らない
 * - 予測の無い過去の日の行は作らない: boats は NOT NULL で、作ると画面の「直近30日」（summarizeRecent）が予測の無い日を
 *   普段の率に混ぜ、日数・始まりの日もずれる。月の平均は朝のジョブが前の行から引き継ぐ（carryMonthlyAvg）ので、行が無くても消えない
 * - 数え方は朝のジョブと同じ関数（rookieDayOf・windowAvgOf）。最初の走の日は RPC を1回だけ引く（has_result の最初の走は日に依らない）
 * - 変わらない行は書かない（unchangedRows の diffRows）。再実行しても同じ値になる
 *   node scripts/maintenance/backfill-outer-alert-rookie-avg.js [--from=YYYY-MM-DD] [--to=YYYY-MM-DD]
 *   （既定: from は表の最も古い行、to は昨日）
 */
import { fileURLToPath } from "node:url";
import { supabase, fetchAll } from "../lib/supabaseClient.js";
import { addDaysToDateString, getYesterdayDateJST } from "../lib/dateUtils.js";
import { diffRows } from "../lib/unchangedRows.js";
import { historyOf, rookieDayOf, rookieIds, windowAvgOf } from "../daily/generate-rookie-daily.js";

const MONTHS = 24;

/** 積み直しの読み始めの日（from の行の24か月の窓の月初。朝のジョブの windowAvgOf と同じ切り） */
export const factsFromOf = (from) => `${addDaysToDateString(from, -MONTHS * 31).slice(0, 7)}-01`;

/**
 * 書く行を決める（純関数）
 * @param {{ facts: object[], first: Map<number,string>, existing: object[] }} input facts は race_facts（race_id・has_result・finish_order・racer_ids）、
 *   existing は書き直す範囲の outer_alert_daily の行（race_date・rookie_day・rookie_monthly_avg）
 */
export function planBackfill({ facts, first, existing }) {
  const byDay = new Map();
  for (const f of facts) {
    const d = f.race_id.slice(0, 10);
    byDay.set(d, [...(byDay.get(d) ?? []), f]);
  }
  const dayRows = [...byDay].map(([d, fs]) => ({ race_date: d, rookie_day: rookieDayOf(fs, first, d) }));
  const rookieDayOn = new Map(dayRows.map((r) => [r.race_date, r.rookie_day]));
  const incoming = existing.map(({ race_date: d }) => {
    if (!rookieDayOn.has(d)) throw new Error(`${d} の race_facts が0件（行はあるのに数える走が無い）`);
    return { race_date: d, rookie_day: rookieDayOn.get(d), rookie_monthly_avg: windowAvgOf(dayRows, d) };
  });
  return diffRows(existing, incoming, { keyColumns: ["race_date"], writeMissing: false });
}

const argOf = (name) => process.argv.slice(2).find((a) => a.startsWith(`--${name}=`))?.split("=")[1];

async function main() {
  if (!supabase) throw new Error("Supabase の環境変数が無い");
  const to = argOf("to") || getYesterdayDateJST();
  const oldest = await supabase.from("outer_alert_daily").select("race_date").order("race_date").limit(1);
  if (oldest.error) throw new Error(`outer_alert_daily の最も古い行: ${oldest.error.message}`);
  const from = argOf("from") || oldest.data[0]?.race_date;
  if (!from) throw new Error("outer_alert_daily に行が無い（朝のジョブが一度も書いていない）");
  const existing = await fetchAll("outer_alert_daily", "race_date,rookie_day,rookie_monthly_avg", (q) => q.gte("race_date", from).lte("race_date", to).order("race_date"));
  if (existing.length === 0) throw new Error(`${from}〜${to} の outer_alert_daily が0行`);
  const hi = addDaysToDateString(to, 1);
  const facts = await fetchAll("race_facts", "race_id,has_result,finish_order,racer_ids", (q) => q.gte("race_id", factsFromOf(from)).lt("race_id", hi).order("race_id"));
  if (facts.length === 0) throw new Error(`${factsFromOf(from)}〜${to} の race_facts が0件`);
  const ids = rookieIds(facts);
  console.log(`race_facts ${facts.length} 件・新人 ${ids.length} 人の最初の走を引く（RPC ${Math.ceil(ids.length / 10)} 回）`);
  const { first } = await historyOf(ids, hi);
  const { toWrite, stats } = planBackfill({ facts, first, existing });
  for (const row of toWrite) {
    const { data, error } = await supabase.from("outer_alert_daily")
      .update({ rookie_day: row.rookie_day, rookie_monthly_avg: row.rookie_monthly_avg }).eq("race_date", row.race_date).select("race_date");
    if (error) throw new Error(`${row.race_date} の書き込み: ${error.message}`);
    if (data?.length !== 1) throw new Error(`${row.race_date} の書き込みが ${data?.length ?? 0} 行（1行のはず）`);
  }
  console.log(`${from}〜${to}: 行 ${stats.total}・書いた ${toWrite.length}・変わらない ${stats.unchanged} → outer_alert_daily（rookie_day・rookie_monthly_avg）`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((e) => {
    console.error(`❌ ${e.message}`);
    process.exit(1);
  });
}

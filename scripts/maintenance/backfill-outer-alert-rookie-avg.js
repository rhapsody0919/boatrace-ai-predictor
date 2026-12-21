/**
 * 5号艇・6号艇アラートの新人全体の月の平均（outer_alert_daily.rookie_day・rookie_monthly_avg）を、過去24か月の race_facts から積み直す過去分の CLI
 * （plan「過去分は同じ処理を CLI で」。朝のジョブ generate-rookie-daily.js は前日の1日分しか作らない）。
 *
 * - 書くのは既にある行（--from〜--to）の rookie_day・rookie_monthly_avg の2列だけ。boats・alerts・calib は触らない
 * - 予測の無い過去の日の行は作らない: boats は NOT NULL で、作ると画面の「直近30日」（summarizeRecent）が予測の無い日を
 *   普段の率に混ぜ、日数・始まりの日もずれる。月の平均は朝のジョブが前の行から引き継ぐ（carryMonthlyAvg）ので、行が無くても消えない
 * - 数え方は朝のジョブと同じ関数（rookieDayOf・windowAvgOf）。最初の走の日は RPC を1回だけ引く（has_result の最初の走は日に依らない）
 * - 変わらない行は書かない（unchangedRows の diffRows）。再実行しても同じ値になる。全部の値を作ってから書く（RPC の失敗では何も書かない）
 * - 朝のジョブ（07:40・08:10 JST）と重ねない（07:00〜08:30 を避ける）。重なると朝のジョブが埋める前の行から引き継ぎ、埋めた分が以後の行から消える
 * - 行の抜け・過去の日の回し直しで引き継ぎの鎖が切れたとき（朝のジョブが ⚠ で出す）の直しもこの CLI
 *   node scripts/maintenance/backfill-outer-alert-rookie-avg.js [--from=YYYY-MM-DD] [--to=YYYY-MM-DD] [--apply]
 *   （既定: from は表の最も古い行、to は最も新しい行。--apply が無ければ書かずに数だけ出す）
 */
import { fileURLToPath } from "node:url";
import { supabase, fetchAll } from "../lib/supabaseClient.js";
import { addDaysToDateString } from "../lib/dateUtils.js";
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
  const plan = diffRows(existing, incoming, { keyColumns: ["race_date"], writeMissing: false });
  // 朝のジョブと同じ関数なので、rookie_day が変わる行は期待0（0でなければ数え方が分かれたか、結果が後から訂正された）
  const dayChanged = incoming.filter((r, i) => JSON.stringify(r.rookie_day) !== JSON.stringify(existing[i].rookie_day)).map((r) => r.race_date);
  return { ...plan, dayChanged };
}

const argOf = (name) => process.argv.slice(2).find((a) => a.startsWith(`--${name}=`))?.split("=")[1];

/** 書き直す行の範囲（既定は表の最も古い行〜最も新しい行） */
async function rangeOf() {
  const [oldest, newest] = await Promise.all([true, false].map((ascending) => supabase.from("outer_alert_daily").select("race_date").order("race_date", { ascending }).limit(1)));
  for (const r of [oldest, newest]) if (r.error) throw new Error(`outer_alert_daily の端の行: ${r.error.message}`);
  const last = newest.data[0]?.race_date;
  const from = argOf("from") || oldest.data[0]?.race_date;
  const to = argOf("to") || last;
  if (!from || !to) throw new Error("outer_alert_daily に行が無い（朝のジョブが一度も書いていない）");
  if (to < last) console.warn(`⚠️ ${to} より後の行（〜${last}）は直さない。引き継ぎが古いまま残る`);
  return { from, to };
}

/** 2列だけを1行ずつ update する（upsert は NOT NULL の boats 等を欠いた挿入になるので使わない） */
async function writeRows(rows) {
  for (const row of rows) {
    const { data, error } = await supabase.from("outer_alert_daily")
      .update({ rookie_day: row.rookie_day, rookie_monthly_avg: row.rookie_monthly_avg }).eq("race_date", row.race_date).select("race_date");
    if (error) throw new Error(`${row.race_date} の書き込み: ${error.message}`);
    if (data?.length !== 1) throw new Error(`${row.race_date} の書き込みが ${data?.length ?? 0} 行（1行のはず）`);
  }
}

async function main() {
  if (!supabase) throw new Error("Supabase の環境変数が無い");
  const { from, to } = await rangeOf();
  const existing = await fetchAll("outer_alert_daily", "race_date,rookie_day,rookie_monthly_avg", (q) => q.gte("race_date", from).lte("race_date", to).order("race_date"));
  if (existing.length === 0) throw new Error(`${from}〜${to} の outer_alert_daily が0行`);
  const hi = addDaysToDateString(to, 1);
  const facts = await fetchAll("race_facts", "race_id,has_result,finish_order,racer_ids", (q) => q.gte("race_id", factsFromOf(from)).lt("race_id", hi).order("race_id"));
  if (facts.length === 0) throw new Error(`${factsFromOf(from)}〜${to} の race_facts が0件`);
  const ids = rookieIds(facts);
  console.log(`race_facts ${facts.length} 件・新人 ${ids.length} 人の最初の走を引く（RPC ${Math.ceil(ids.length / 10)} 回）`);
  const { first } = await historyOf(ids, hi);
  const { toWrite, stats, dayChanged } = planBackfill({ facts, first, existing });
  if (dayChanged.length) console.warn(`⚠️ rookie_day が変わる行 ${dayChanged.length}（期待0）: ${dayChanged.join(", ")}`);
  const apply = process.argv.includes("--apply");
  if (apply) await writeRows(toWrite);
  console.log(`${from}〜${to}: 行 ${stats.total}・${apply ? "書いた" : "書く（--apply が無いので書いていない）"} ${toWrite.length}・変わらない ${stats.unchanged} → outer_alert_daily（rookie_day・rookie_monthly_avg）`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((e) => {
    console.error(`❌ ${e.message}`);
    process.exit(1);
  });
}

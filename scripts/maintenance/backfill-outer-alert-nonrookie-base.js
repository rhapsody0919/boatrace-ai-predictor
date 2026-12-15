/**
 * 5号艇・6号艇アラートの前日の要約（outer_alert_daily）の過去の行を、今の朝のジョブ generate-rookie-daily.js の数え方で数え直す CLI。
 * boats に新人を除いた普段の率の母数（all_nonrookie_n・all_nonrookie_top3）を足し、calib を今の calibOf（top3 は6艇すべて p_top3）で作り直す。
 *
 * - 書くのは既にある行（--from〜--to）の boats の2つのキーと calib だけ。boats の他のキー・alerts・rookie_* は変えない。行は作らない
 * - 数え方は朝のジョブと同じ withNonrookieBase（新人の線は isRookieOn）と summarizeDay の calib。最初の走の日は RPC を1回だけ引く（has_result の最初の走は日に依らない）
 * - 変わらない行は書かない（unchangedRows の diffRows）。再実行しても同じ値になる。全部の値を作ってから書く
 * - 数えるレースの数（all_n）が今の行と違う日は ⚠ で出す（期待0。結果が後から訂正されたか、数え方が分かれた）
 * - 朝のジョブ（07:40・08:10 JST）と重ねない（07:00〜08:30 を避ける）。同じ行の boats を読んで書き戻すので、重なると片方の書き込みが消える
 *   node scripts/maintenance/backfill-outer-alert-nonrookie-base.js [--from=YYYY-MM-DD] [--to=YYYY-MM-DD] [--apply]
 *   （既定: from は表の最も古い行、to は最も新しい行。--apply が無ければ書かずに数だけ出す）
 */
import { fileURLToPath } from "node:url";
import { supabase, fetchAll } from "../lib/supabaseClient.js";
import { addDaysToDateString } from "../lib/dateUtils.js";
import { diffRows } from "../lib/unchangedRows.js";
import { historyOf, isExcluded, rookieIds, summarizeDay, withNonrookieBase } from "../daily/generate-rookie-daily.js";

/**
 * 書く行を決める（純関数）
 * @param {{ facts: object[], predictions: object[], first: Map<number,string>, existing: object[] }} input facts は race_facts（race_id・has_result・finish_order・refund_boats・racer_ids）、
 *   predictions は outer_alert_predictions（race_id・p_win・p_top2・p_top3・p_top3_rookie）、existing は範囲の outer_alert_daily の行（race_date・boats・calib）
 */
export function planNonrookieBackfill({ facts, predictions = [], first, existing }) {
  const byDay = new Map();
  for (const f of facts) {
    const d = f.race_id.slice(0, 10);
    byDay.set(d, [...(byDay.get(d) ?? []), f]);
  }
  const incoming = existing.map(({ race_date: d, boats }) => {
    if (!byDay.has(d)) throw new Error(`${d} の race_facts が0件（行はあるのに数えるレースが無い）`);
    const calib = summarizeDay({ facts: byDay.get(d), predictions: predictions.filter((p) => p.race_id.startsWith(d)) }).calib;
    return { race_date: d, boats: withNonrookieBase(boats, byDay.get(d), first, d), calib };
  });
  const plan = diffRows(existing, incoming, { keyColumns: ["race_date"], writeMissing: false });
  const nChanged = existing.filter(({ race_date: d, boats }) => {
    const counted = byDay.get(d).filter((f) => !isExcluded(f)).length;
    return Object.values(boats).some((b) => b.all_n !== counted);
  }).map((r) => r.race_date);
  return { ...plan, nChanged };
}

const argOf = (name) => process.argv.slice(2).find((a) => a.startsWith(`--${name}=`))?.split("=")[1];

/** 書き直す行の範囲（既定は表の最も古い行〜最も新しい行） */
async function rangeOf() {
  const [oldest, newest] = await Promise.all([true, false].map((ascending) => supabase.from("outer_alert_daily").select("race_date").order("race_date", { ascending }).limit(1)));
  for (const r of [oldest, newest]) if (r.error) throw new Error(`outer_alert_daily の端の行: ${r.error.message}`);
  const from = argOf("from") || oldest.data[0]?.race_date;
  const to = argOf("to") || newest.data[0]?.race_date;
  if (!from || !to) throw new Error("outer_alert_daily に行が無い（朝のジョブが一度も書いていない）");
  return { from, to };
}

/** boats・calib だけを1行ずつ update する（upsert は NOT NULL の alerts 等を欠いた挿入になるので使わない） */
async function writeRows(rows) {
  for (const row of rows) {
    const { data, error } = await supabase.from("outer_alert_daily").update({ boats: row.boats, calib: row.calib }).eq("race_date", row.race_date).select("race_date");
    if (error) throw new Error(`${row.race_date} の書き込み: ${error.message}`);
    if (data?.length !== 1) throw new Error(`${row.race_date} の書き込みが ${data?.length ?? 0} 行（1行のはず）`);
  }
}

async function main() {
  if (!supabase) throw new Error("Supabase の環境変数が無い");
  const { from, to } = await rangeOf();
  const existing = await fetchAll("outer_alert_daily", "race_date,boats,calib", (q) => q.gte("race_date", from).lte("race_date", to).order("race_date"));
  if (existing.length === 0) throw new Error(`${from}〜${to} の outer_alert_daily が0行`);
  const hi = addDaysToDateString(to, 1);
  const facts = await fetchAll("race_facts", "race_id,has_result,finish_order,refund_boats,racer_ids", (q) => q.gte("race_id", from).lt("race_id", hi).order("race_id"));
  if (facts.length === 0) throw new Error(`${from}〜${to} の race_facts が0件`);
  const predictions = await fetchAll("outer_alert_predictions", "race_id,p_win,p_top2,p_top3,p_top3_rookie", (q) => q.gte("race_id", from).lt("race_id", hi).order("race_id"));
  const { first } = await historyOf(rookieIds(facts), hi);
  const { toWrite, stats, nChanged } = planNonrookieBackfill({ facts, predictions, first, existing });
  if (nChanged.length) console.warn(`⚠️ 数えるレースの数が今の行と違う日 ${nChanged.length}（期待0）: ${nChanged.join(", ")}`);
  const apply = process.argv.includes("--apply");
  if (apply) await writeRows(toWrite);
  console.log(`${from}〜${to}: 行 ${stats.total}・${apply ? "書いた" : "書く（--apply が無いので書いていない）"} ${toWrite.length}・変わらない ${stats.unchanged} → outer_alert_daily（boats の all_nonrookie_*・calib）`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((e) => {
    console.error(`❌ ${e.message}`);
    process.exit(1);
  });
}

/**
 * AI予想タブの朝の見込みの当たりの日ごとの件数（outer_alert_daily.picks、docs/design/ai-prediction-page/db-draft.md）を、過去の行へ数えて書く CLI。
 *
 * - 書くのは既にある行（--from〜--to）の picks の列だけ。boats・calib・alerts・rookie_* は読まず、書かない（読んで書き戻さないので、朝のジョブと重なっても他の列は消えない）。行は作らない
 * - 数え方は朝のジョブと同じ picksOf（定義は src/pure/aiTabPicks.js）。予想の行が1つも無い日（予想の表を作る前の日）は書かない（NULL のまま。画面は飛ばす）
 * - 変わらない行は書かない（unchangedRows の diffRows）。再実行しても同じ値になる。全部の値を作ってから書き、1行の update の結果が1行でなければ止める
 * - p_trifecta が欠けた行は数えずに止める（黙って0にしない）。picks の列が無い DB（マイグレーション前）では、読みの時点で止まる
 * - 朝のジョブ（07:40・08:10 JST）と重ねない（07:00〜08:30 を避ける）
 *   node scripts/maintenance/backfill-outer-alert-picks.js [--from=YYYY-MM-DD] [--to=YYYY-MM-DD] [--apply]
 *   （既定: from は表の最も古い行、to は最も新しい行。--apply が無ければ書かずに数だけ出す）
 */
import { fileURLToPath } from "node:url";
import { supabase, fetchAll } from "../lib/supabaseClient.js";
import { addDaysToDateString } from "../lib/dateUtils.js";
import { diffRows } from "../lib/unchangedRows.js";
import { picksOf } from "../daily/generate-rookie-daily.js";

/**
 * 書く行を決める（純関数）
 * @param {{ facts: object[], predictions: object[], existing: {race_date: string, picks: object|null}[] }} input
 *   facts は race_facts（race_id・has_result・finish_order・refund_boats）、predictions は outer_alert_predictions（race_id・p_win・p_top2・p_top3・p_trifecta）、
 *   existing は範囲の outer_alert_daily の行（race_date・picks）
 */
export function planPicksBackfill({ facts, predictions, existing }) {
  const on = (rows, d) => rows.filter((r) => r.race_id.startsWith(d));
  const incoming = existing
    .filter(({ race_date: d }) => on(predictions, d).length > 0)
    .map(({ race_date: d }) => {
      if (on(facts, d).length === 0) throw new Error(`${d} の race_facts が0件（予想はあるのに数えるレースが無い）`);
      return { race_date: d, picks: picksOf({ facts: on(facts, d), predictions: on(predictions, d) }) };
    });
  const skipped = existing.filter(({ race_date: d }) => on(predictions, d).length === 0).map((r) => r.race_date);
  return { ...diffRows(existing.filter((r) => !skipped.includes(r.race_date)), incoming, { keyColumns: ["race_date"], writeMissing: false }), skipped };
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

/** picks だけを1行ずつ update する（upsert は NOT NULL の alerts 等を欠いた挿入になるので使わない） */
async function writeRows(rows) {
  for (const row of rows) {
    const { data, error } = await supabase.from("outer_alert_daily").update({ picks: row.picks }).eq("race_date", row.race_date).select("race_date");
    if (error) throw new Error(`${row.race_date} の書き込み: ${error.message}`);
    if (data?.length !== 1) throw new Error(`${row.race_date} の書き込みが ${data?.length ?? 0} 行（1行のはず）`);
  }
}

async function main() {
  if (!supabase) throw new Error("Supabase の環境変数が無い");
  const { from, to } = await rangeOf();
  const existing = await fetchAll("outer_alert_daily", "race_date,picks", (q) => q.gte("race_date", from).lte("race_date", to).order("race_date"));
  if (existing.length === 0) throw new Error(`${from}〜${to} の outer_alert_daily が0行`);
  const hi = addDaysToDateString(to, 1);
  const facts = await fetchAll("race_facts", "race_id,has_result,finish_order,refund_boats", (q) => q.gte("race_id", from).lt("race_id", hi).order("race_id"));
  if (facts.length === 0) throw new Error(`${from}〜${to} の race_facts が0件`);
  const predictions = await fetchAll("outer_alert_predictions", "race_id,p_win,p_top2,p_top3,p_trifecta,model_version", (q) => q.gte("race_id", from).lt("race_id", hi).order("race_id"));
  const { toWrite, stats, skipped } = planPicksBackfill({ facts, predictions, existing });
  if (skipped.length) console.log(`予想の行が無い日 ${skipped.length}（書かない）: ${skipped.join(", ")}`);
  const apply = process.argv.includes("--apply");
  if (apply) await writeRows(toWrite);
  console.log(`${from}〜${to}: 行 ${stats.total}・${apply ? "書いた" : "書く（--apply が無いので書いていない）"} ${toWrite.length}・変わらない ${stats.unchanged} → outer_alert_daily.picks`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((e) => {
    console.error(`❌ ${e.message}`);
    process.exit(1);
  });
}

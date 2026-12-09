/**
 * 新人の節目（rookie_milestones）の過去分を、race_facts の全部（2019-04-01〜前日）から埋める CLI（plan §4、spec FR-2）。
 * 朝のジョブは前日の分だけを足すので、先にこれで過去の節目を入れておく（入れないと、過去に勝った新人の勝ちを「初勝利」と出す）。
 *
 * - 数え方は scripts/lib/rookieMilestones.js（朝のジョブと同じ関数）
 * - 書き方は ON CONFLICT DO NOTHING（既にある節目は変えない。再実行しても二重にならない）
 * - 既定は書かずに数だけ出す。書くのは --apply（本番の service_role。オーナーが回す）
 *   node scripts/maintenance/backfill-rookie-milestones.js [--before=YYYY-MM-DD] [--apply]
 */
import { supabase, fetchAll } from "../lib/supabaseClient.js";
import { getTodayDateJST } from "../lib/dateUtils.js";
import { scanMilestones } from "../lib/rookieMilestones.js";

async function main() {
  if (!supabase) throw new Error("Supabase の環境変数が無い");
  const arg = (k) => process.argv.find((a) => a.startsWith(`--${k}=`))?.split("=")[1];
  const before = arg("before") ?? getTodayDateJST();
  const apply = process.argv.includes("--apply");
  const races = await fetchAll("race_facts", "race_id,race_date,has_result,is_final,racer_ids,finish_order",
    (q) => q.lt("race_id", before).eq("has_result", true).order("race_id"));
  if (races.length === 0) throw new Error("race_facts が0件");
  const found = scanMilestones(races);
  const byKind = Object.groupBy(found, (m) => m.kind);
  console.log(`${races[0].race_id}〜${races.at(-1).race_id} の ${races.length}R から節目 ${found.length} 件（${Object.entries(byKind).map(([k, v]) => `${k} ${v.length}`).join("・")}）`);
  if (!apply) {
    console.log("書かない（--apply で書く）");
    return;
  }
  let inserted = 0;
  for (let i = 0; i < found.length; i += 500) {
    const { data, error } = await supabase.from("rookie_milestones")
      .upsert(found.slice(i, i + 500), { onConflict: "racer_id,kind", ignoreDuplicates: true }).select("racer_id");
    if (error) throw new Error(`rookie_milestones の書き込み: ${error.message}`);
    inserted += data.length;
  }
  console.log(`新しく入った ${inserted} 件（残りは既にある行）`);
}

main().catch((e) => {
  console.error(`❌ ${e.message}`);
  process.exit(1);
});

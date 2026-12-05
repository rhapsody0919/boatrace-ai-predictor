/**
 * 会場ページの特徴の節「万舟率は？」の数（会場の特徴のレーン、オーナー承認 2026-12-06「万舟率も作る」）。本番 DB は読み取りだけ（SELECT のみ）。
 *
 * 数えるもの: 会場ごとと全国の、3連単の配当が1万円以上だったレースの数と割合（万舟率）
 * 期間: 会場の要約（venue-techniques.json の windows_detail.12m）と同じ12か月の窓。同じ節の進入コース別・決まり手と期間をそろえる
 * レース: 会場の要約と同じ除外（scripts/lib/venueSummaryFacts.js の venueSummaryRacesFromFacts に1行ずつ通す。
 *   不成立・結果なし・1着なし・決まり手なしを除く）。そのうち 3連単の配当（race_facts.payout_3tan）があるレースを母数にする
 *   （配当が無いレース＝不成立に近い返還等は、万舟かどうかを言えないので母数から外し、外した数を残す）
 * 万舟: payout_3tan ≥ 10,000（100円あたりの払戻。src/utils/venuePayoutStats.js の本日の万舟率と同じ線）
 *
 * 使い方（月1回、会場の要約の数え直しの後に。手順は docs/reference/venue-summary-stats.md「画面の数字の更新」に足す予定）:
 *   node --env-file=.env.local scripts/analysis/venue-summary-stats/count-venue-manshu.mjs
 * 出力: data/analysis/venue-summary-stats/venue-manshu.json
 */
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
export const TECHNIQUES_PATH = "data/analysis/venue-summary-stats/venue-techniques.json";
export const OUTPUT_PATH = "data/analysis/venue-summary-stats/venue-manshu.json";
export const MANSHU_MIN_PAYOUT = 10000;

/**
 * race_facts の行 → 全国と会場ごとの { races, payoutRaces, manshu }。純関数（DB に触れない）
 * @param {object[]} raceRows race_facts（race_id・era・race_date・venue_code・has_result・race_status・technique・finish_order・payout_3tan）
 * @param {(row: object) => boolean} included 会場の要約と同じ除外を通るか
 */
export function tallyManshu(raceRows, included) {
  const empty = () => ({ races: 0, payoutRaces: 0, manshu: 0 });
  const national = empty();
  const venues = Object.fromEntries(Array.from({ length: 24 }, (_, i) => [String(i + 1).padStart(2, "0"), empty()]));
  for (const r of raceRows) {
    if (!included(r)) continue;
    const v = venues[String(r.venue_code).padStart(2, "0")];
    if (!v) throw new Error(`会場コードが 1〜24 の外: ${r.race_id}`);
    for (const t of [national, v]) {
      t.races += 1;
      if (r.payout_3tan == null) continue;
      t.payoutRaces += 1;
      if (r.payout_3tan >= MANSHU_MIN_PAYOUT) t.manshu += 1;
    }
  }
  return { national, venues };
}

async function main() {
  const { supabase, fetchAll } = await import("../../lib/supabaseClient.js");
  const { venueSummaryRacesFromFacts, fetchVenueSummaryRacesFromFacts } = await import("../../lib/venueSummaryFacts.js");
  if (!supabase) throw new Error("Supabase の環境変数が無い");
  const techniques = JSON.parse(fs.readFileSync(path.join(ROOT, TECHNIQUES_PATH), "utf8"));
  const w = techniques.windows_detail?.["12m"];
  if (!w?.from || !w?.to) throw new Error(`${TECHNIQUES_PATH} に12か月の窓が無い`);
  // facts が窓を埋めているかの確かめは会場の要約と同じ関数に任せ、レース数を照らす
  const { races } = await fetchVenueSummaryRacesFromFacts(supabase, w.from, w.to);
  const raceRows = await fetchAll(
    "race_facts",
    "race_id,era,race_date,venue_code,has_result,race_status,technique,finish_order,payout_3tan",
    (q) => q.gte("race_date", w.from).lte("race_date", w.to).order("race_id"),
    { client: supabase },
  );
  const included = (r) => venueSummaryRacesFromFacts([r], []).races.length === 1;
  const tally = tallyManshu(raceRows, included);
  if (tally.national.races !== races.length)
    throw new Error(`会場の要約とレース数が合わない（要約 ${races.length}・万舟 ${tally.national.races}）`);
  if (tally.national.races !== w.all.races)
    throw new Error(`${TECHNIQUES_PATH} の12か月のレース数（${w.all.races}）と合わない（${tally.national.races}）。先に会場の要約を数え直す`);
  const out = {
    definition: { manshu: `payout_3tan >= ${MANSHU_MIN_PAYOUT}`, denominator: "payoutRaces（会場の要約と同じ除外のうち3連単の配当があるレース）" },
    window: { from: w.from, to: w.to },
    techniquesSha256: techniques.content_sha256,
    generatedAt: new Date().toISOString(),
    ...tally,
  };
  out.content_sha256 = crypto.createHash("sha256").update(JSON.stringify(tally)).digest("hex");
  fs.writeFileSync(path.join(ROOT, OUTPUT_PATH), JSON.stringify(out, null, 2) + "\n");
  const pct = (t) => ((t.manshu / t.payoutRaces) * 100).toFixed(1);
  console.log(`${OUTPUT_PATH}: ${w.from}〜${w.to} 全国 ${tally.national.manshu}/${tally.national.payoutRaces}（${pct(tally.national)}%、配当なし ${tally.national.races - tally.national.payoutRaces}）`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();

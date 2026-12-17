/**
 * calculate-venue-grade-stats.js - 会場×グレード×艇番の横断統計を集計する（BOA-263）
 *
 * 全24会場×全グレード（一般戦/G3/G2/G1/SG）の横断集計はrace_results全件（4万行超）の
 * スキャンが必要で、既存の選手単体スキャン（1選手あたり平均129走）の200〜330倍の規模に
 * なる。このリポジトリの既存規約（winning_technique_stats・accuracy_cache等）では
 * 「全会場横断」集計は必ず日次バッチで事前集計しキャッシュテーブルに保存する方式を
 * 取っているため、本スクリプトもその方式に倣う（venue_grade_boat_statsテーブル、
 * docs/db-migration/059_venue_grade_boat_stats.sql）。
 *
 * race_gradeは2025-12-03〜2026-02-03の約2ヶ月間NULLになっている欠損期間があるため
 * （2026-02-04以降はNULLゼロ、実データで確認済み）、その期間は集計対象から除外する。
 *
 * グレードは公式の大会の格（race_facts.official_grade、223）で分ける（オーナー決定 2026-12-03、
 * docs/design/race-facts-refund-boats/db-draft.md）。races.race_grade は同じ日に2つの大会がある節（レディース CC・QC シリーズ）を
 * 1つの格にまとめているので、レディース CC のレースは G2、QC シリーズのレースは G3 に分け直す。
 * facts の行がまだ無いか、official_grade を書く前の版（rule_version < 5）のレースは races.race_grade で数える（今までと同じ値。
 * facts が埋まった翌日の集計で直る）。その件数はログに出す
 */
import { supabase } from "../lib/supabaseClient.js";
import { toTechniqueKey } from "../lib/winningTechniques.js";
import { isNoRaceResult, placedRanks } from "../lib/raceOutcomeFilters.js";
import { upsertChangedRows } from "../lib/unchangedRows.js";
import { isDirectRun } from "../lib/isDirectRun.js";
import { VENUE_GRADE_STATS_SINCE } from "../../src/constants/venueGradeStats.js";

// race_gradeが安定して記録されるようになった日付（それ以前はNULLの欠損期間）。画面の「集計の始まり」と同じ定数を読む
const CLEAN_DATA_SINCE = VENUE_GRADE_STATS_SINCE;
const GRADE_KEYS = ["SG", "G1", "G2", "G3", "ippan"];
// race_facts の official_grade を書き始めた書き手の版（223、raceFactsKb.js の race 5）
const OFFICIAL_GRADE_SINCE_VERSION = 5;
const isDryRun = process.argv.includes("--dry-run");

// 注: scripts/lib/supabaseClient.jsに共有のfetchAll(table, select, buildQuery)が
// 既にあるが、そちらはページ取得エラー時に`console.error`してループをbreakし、
// 取得済み分だけで処理を続行する（エラーを握りつぶして部分データを返す）。本関数は
// 意図的にエラーをthrowして即座に失敗させる（getAllRacersLiteの2026-09-08の
// コードレビューで確立された「[]や部分データをエラー時に返すとwithCacheが正常値として
// キャッシュしてしまう」教訓に合わせるため）。共有ヘルパー側のエラー処理変更は
// 50箇所以上の既存呼び出し元に影響するため本チケットのスコープ外とし、ここでは
// 挙動が異なることを承知の上でローカル実装を保持する
async function fetchAll(query) {
  const PAGE = 1000;
  let all = [];
  let from = 0;
  while (true) {
    const { data, error } = await query(from, from + PAGE - 1);
    if (error) throw new Error(error.message);
    all = all.concat(data);
    if (data.length < PAGE) break;
    from += PAGE;
  }
  return all;
}

function getBucket(stats, venueCode, grade, boatNumber) {
  const key = `${venueCode}-${grade}-${boatNumber}`;
  if (!stats.has(key)) {
    stats.set(key, {
      venue_code: venueCode,
      race_grade: grade,
      boat_number: boatNumber,
      race_count: 0,
      wins: 0,
      top2: 0,
      top3: 0,
      technique: {},
      payout_count: 0,
      manshu_count: 0,
      payout_trio_sum: 0,
    });
  }
  return stats.get(key);
}

// 艇番別集計（1〜6）。全レースは6艇が出走する前提で、毎レース各艇番のrace_countに
// +1する（RacerPerformanceStats.jsx等の既存のcourseRaceCounts集計と同じ考え方）
function tallyBoats(stats, venueCode, grade, placed, techKey) {
  const { rank1, rank2, rank3 } = placed;
  for (let boat = 1; boat <= 6; boat++) {
    const b = getBucket(stats, venueCode, grade, boat);
    b.race_count += 1;
    if (rank1 === boat) {
      b.wins += 1;
      if (techKey) b.technique[techKey] = (b.technique[techKey] || 0) + 1;
    }
    if (rank1 === boat || rank2 === boat) b.top2 += 1;
    if (rank1 === boat || rank2 === boat || rank3 === boat) b.top3 += 1;
  }
}

// レース全体集計（boat_number=0）: 決まり手構成比・万舟率・平均配当
function tallyWide(stats, venueCode, grade, techKey, payout_trio) {
  const wide = getBucket(stats, venueCode, grade, 0);
  wide.race_count += 1;
  if (techKey) wide.technique[techKey] = (wide.technique[techKey] || 0) + 1;
  // payout_trioが実際の3連単（DB列名の歴史的な逆転、payout_trifectaは実際の3連複）。
  // is_cancelled/is_no_raceでない有効なレースでもスクレイピング取得失敗等で
  // payout_trioがNULLになりうるため（scrape-results.js参照）、万舟率・平均配当の
  // 分母はrace_countではなく専用のpayout_countを使う（getTodaysVenueRankingの
  // payoutCountと同じ考え方）
  if (payout_trio !== null && payout_trio !== undefined) {
    wide.payout_count += 1;
    wide.payout_trio_sum += payout_trio;
    if (payout_trio >= 10000) wide.manshu_count += 1;
  }
}

/**
 * 1レースの集計の格。facts の行（official_grade を書いた版）があれば公式の大会の格、無ければ races.race_grade。
 * fromFacts は facts の格を使ったか（ログの件数）
 */
export function venueGradeOf(race, fact) {
  if (fact && fact.rule_version >= OFFICIAL_GRADE_SINCE_VERSION) {
    return { grade: fact.official_grade ?? null, fromFacts: true };
  }
  return { grade: race.race_grade ?? null, fromFacts: false };
}

// 1レースをセルへ数える。対象外なら理由（"noGrade"・"unusable"）を返し、数えたら null
function tallyRace(stats, r, grade) {
  if (!grade || !GRADE_KEYS.includes(grade)) {
    return "noGrade";
  }
  const result = Array.isArray(r.race_results)
    ? r.race_results[0]
    : r.race_results;
  if (
    !result ||
    result.is_cancelled ||
    isNoRaceResult(result) ||
    result.rank1 === null
  ) {
    return "unusable";
  }

  const venueCode = r.venue_code;
  const { winning_technique, payout_trio } = result;
  // 完走3艇未満のレースは、返還艇が表の行順で2着・3着に入っている。2連対・3連対に数えない（BOA-579）
  const placed = placedRanks(result);
  // 決まり手の異常値（"逃げ抜き"等、6分類に含まれない値）はtoTechniqueKeyがnullを
  // 返すため自然に除外される（実データで1件確認済み、BOA-263調査時点）
  const techKey = toTechniqueKey(winning_technique);

  tallyBoats(stats, venueCode, grade, placed, techKey);
  tallyWide(stats, venueCode, grade, techKey, payout_trio);
  return null;
}

function toRows(stats) {
  return [...stats.values()].map((v) => ({
    venue_code: v.venue_code,
    race_grade: v.race_grade,
    boat_number: v.boat_number,
    race_count: v.race_count,
    wins: v.wins,
    top2: v.top2,
    top3: v.top3,
    technique_breakdown: v.technique,
    payout_count: v.payout_count,
    manshu_count: v.manshu_count,
    payout_trio_sum: v.payout_trio_sum,
  }));
}

// 鳴門（venue_code=14）の艇番別勝率をサンプル表示（ブラッシュアップ時の
// モック値: 一般戦1号艇67.4%→G1 63.0%→SG 83.3%、3号艇は逆にG1で上昇、と
// 比較する）
function printNarutoSample(rows) {
  const naruto = rows.filter((r) => r.venue_code === 14 && r.boat_number <= 3);
  console.log("鳴門（venue_code=14）の1〜3号艇サンプル:");
  naruto
    .sort(
      (a, b) =>
        a.boat_number - b.boat_number ||
        a.race_grade.localeCompare(b.race_grade),
    )
    .forEach((r) => {
      const winRate =
        r.race_count > 0 ? ((r.wins / r.race_count) * 100).toFixed(1) : "-";
      const top2Rate =
        r.race_count > 0 ? ((r.top2 / r.race_count) * 100).toFixed(1) : "-";
      console.log(
        `  ${r.boat_number}号艇 ${r.race_grade}: n=${r.race_count} 勝率=${winRate}% 連対率=${top2Rate}%`,
      );
    });
}

export async function calculateVenueGradeStats() {
  console.log(
    `🔬 会場×グレード×艇番統計を集計中（${CLEAN_DATA_SINCE} 〜、race_gradeがNULLの欠損期間は除外）`,
  );

  const races = await fetchAll((from, to) =>
    supabase
      .from("races")
      .select(
        "race_id, venue_code, race_grade, race_results(rank1, rank2, rank3, winning_technique, payout_trio, is_cancelled, race_status, refund_boats)",
      )
      .gte("race_date", CLEAN_DATA_SINCE)
      .order("race_id")
      .range(from, to),
  );

  // 公式の大会の格（race_facts は races と外部キーで結ばれていないので別に読み、race_id で引く）
  const facts = await fetchAll((from, to) =>
    supabase
      .from("race_facts")
      .select("race_id, official_grade, rule_version")
      .eq("era", "main")
      .gte("race_date", CLEAN_DATA_SINCE)
      .order("race_id")
      .range(from, to),
  );
  const factByRace = new Map(facts.map((f) => [f.race_id, f]));

  const stats = new Map();
  let skippedNoGrade = 0;
  let skippedUnusable = 0;
  let gradeFromRaces = 0;

  races.forEach((r) => {
    const { grade, fromFacts } = venueGradeOf(r, factByRace.get(r.race_id));
    if (!fromFacts) gradeFromRaces++;
    const skipped = tallyRace(stats, r, grade);
    if (skipped === "noGrade") skippedNoGrade++;
    else if (skipped === "unusable") skippedUnusable++;
  });

  console.log(
    `  公式の大会の格が facts に無く races.race_grade で数えたレース: ${gradeFromRaces}件`,
  );
  console.log(
    `  対象レース: ${races.length}件（race_grade欠損によるスキップ: ${skippedNoGrade}件、中止/不成立等によるスキップ: ${skippedUnusable}件）`,
  );

  const rows = toRows(stats);

  console.log(`  集計セル数: ${rows.length}`);

  if (isDryRun) {
    console.log("🔍 --dry-run: DB書き込みはスキップします");
    printNarutoSample(rows);
  }

  // 値の変わったセルだけを書く（日次で全セルを書き直さない）。updated_at は変わったセルにだけ付ける。
  // 書き込みエラーは例外にして、ジョブを失敗させる（以前はログだけ出して成功で終わっていた。BOA-694）
  const { error, written } = await upsertChangedRows(
    supabase,
    "venue_grade_boat_stats",
    rows,
    {
      onConflict: "venue_code,race_grade,boat_number",
      keyColumns: ["venue_code", "race_grade", "boat_number"],
      chunkColumn: "venue_code",
      chunkSize: 24,
      label: "venue_grade_boat_stats",
      stampUpdatedAt: true,
      dryRun: isDryRun, // --dry-run は書き込まず、変わるセルの件数だけを出す
    },
  );
  if (error) throw error;
  if (isDryRun) return;
  console.log(`  書き込み: ${written}セル`);
  console.log("✅ venue_grade_boat_stats集計完了");
}

// 直接起動のときだけ集計を回す（import されただけなら DB の読み書き・process.exit は走らない。verify が偽の DB で呼ぶため）
if (isDirectRun(import.meta.url)) {
  calculateVenueGradeStats().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}

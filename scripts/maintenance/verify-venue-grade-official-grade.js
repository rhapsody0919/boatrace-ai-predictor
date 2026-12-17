#!/usr/bin/env node
/**
 * 会場×グレードの集計（calculate-venue-grade-stats.js）が、公式の大会の格（race_facts.official_grade）でセルを分けることを守る（オーナー決定 2026-12-03）。
 * 同じ日に2つの大会がある節（常滑のレディース CC）は races.race_grade が全部 SG でも、facts の G2 のレースは G2 のセルへ数える。
 * facts の行が無いか、official_grade を書く前の版（rule_version < 5）のレースは races.race_grade で数える。偽の DB で回し、本番には繋がない。
 */
import { fakeDb, loadVenueGradeStats, chainsOf, methodsOf, quietly } from "./verifyData/aggregate-racer-stats-fake-db.js";

let failures = 0;
const check = (label, ok, detail = "") => {
  console.log(`${ok ? "✅" : "❌"} ${label}${ok ? "" : `\n   ${detail}`}`);
  if (!ok) failures += 1;
};

const result = (rank1) => ({
  rank1,
  rank2: rank1 === 1 ? 2 : 1,
  rank3: 3,
  winning_technique: rank1 === 1 ? "逃げ" : "まくり",
  payout_trio: 1000,
  is_cancelled: false,
  race_status: "completed",
  refund_boats: [],
});
// 常滑（08）の CC の日。races の格は全部 SG
const race = (no, rank1) => {
  const race_id = `2026-11-25-08-${String(no).padStart(2, "0")}`;
  return { race_id, race_date: "2026-11-25", venue_code: 8, race_grade: "SG", race_results: [result(rank1)] };
};
const fact = (no, official_grade, rule_version = 5) => ({
  race_id: `2026-11-25-08-${String(no).padStart(2, "0")}`,
  race_date: "2026-11-25",
  era: "main",
  official_grade,
  rule_version,
});

const { calculateVenueGradeStats, venueGradeOf } = await loadVenueGradeStats();

check(
  "venueGradeOf: 版5以上の facts は official_grade、版4以下・行なしは races.race_grade",
  JSON.stringify([
    venueGradeOf({ race_grade: "SG" }, { official_grade: "G2", rule_version: 5 }),
    venueGradeOf({ race_grade: "SG" }, { official_grade: "G2", rule_version: 4 }),
    venueGradeOf({ race_grade: "G1" }, undefined),
    venueGradeOf({ race_grade: "SG" }, { official_grade: null, rule_version: 5 }),
  ]) ===
    JSON.stringify([
      { grade: "G2", fromFacts: true },
      { grade: "SG", fromFacts: false },
      { grade: "G1", fromFacts: false },
      { grade: null, fromFacts: true },
    ]),
);

const db = fakeDb({
  tables: {
    races: [race(1, 1), race(2, 1), race(3, 4), race(4, 1), race(5, 2)],
    // 1・2 はレディース CC（G2）、3 は CC（SG）、4 は古い版（G2 でも races の SG）、5 は facts なし（races の SG）
    race_facts: [fact(1, "G2"), fact(2, "G2"), fact(3, "SG"), fact(4, "G2", 4)],
    venue_grade_boat_stats: [],
  },
});
await quietly(() => calculateVenueGradeStats());
const rows = db.writes.filter((w) => w.table === "venue_grade_boat_stats").flatMap((w) => w.rows);
const cell = (grade, boat) => rows.find((r) => r.race_grade === grade && r.boat_number === boat);
check(
  "常滑の CC の日: facts の G2 の2レースは G2 のセル、ほかの3レースは SG のセル（レース全体の行と1号艇の1着）",
  cell("G2", 0)?.race_count === 2 &&
    cell("G2", 1)?.wins === 2 &&
    cell("SG", 0)?.race_count === 3 &&
    cell("SG", 1)?.wins === 1 &&
    cell("SG", 4)?.wins === 1 &&
    cell("SG", 2)?.wins === 1,
  JSON.stringify(rows.filter((r) => r.boat_number <= 1)),
);
const factChains = chainsOf(db, "race_facts");
check(
  "race_facts は本体（era=main）の窓を range のページで読む（1000行で切らない）",
  factChains.length === 1 &&
    factChains[0].some((q) => q.method === "eq" && q.args[0] === "era" && q.args[1] === "main") &&
    methodsOf(factChains[0]).has("range") &&
    methodsOf(factChains[0]).has("gte"),
  JSON.stringify(factChains),
);

if (failures > 0) {
  console.error(`\n${failures}件の検証が失敗しました`);
  process.exit(1);
}
console.log("\nALL OK");

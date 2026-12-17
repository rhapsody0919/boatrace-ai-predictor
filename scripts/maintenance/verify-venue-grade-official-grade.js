#!/usr/bin/env node
/**
 * 会場×グレードの集計（calculate-venue-grade-stats.js）で1レースを数える格が、公式の大会の格（race_facts.official_grade）であることを守る（オーナー決定 2026-12-03）。
 * 同じ日に2つの大会がある節（常滑のレディース CC）は races.race_grade が SG でも、facts（版5以上）の G2 なら G2 で数える。
 * facts の行が無いか、official_grade を書く前の版（rule_version < 5）は races.race_grade。純関数 scripts/lib/venueGradeOf.js を呼ぶ。
 */
import { venueGradeOf, OFFICIAL_GRADE_SINCE_VERSION } from "../lib/venueGradeOf.js";

let failures = 0;
const check = (label, actual, expected) => {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  console.log(`${ok ? "✅" : "❌"} ${label}${ok ? "" : `\n   期待 ${JSON.stringify(expected)}\n   実際 ${JSON.stringify(actual)}`}`);
  if (!ok) failures += 1;
};

const sg = { race_grade: "SG" };
check("版の線は 5（223 の official_grade を書いた書き手の版）", OFFICIAL_GRADE_SINCE_VERSION, 5);
check("レディース CC（facts 版5の G2、races は SG）は G2", venueGradeOf(sg, { official_grade: "G2", rule_version: 5 }), { grade: "G2", fromFacts: true });
check("QC シリーズ（facts 版6の G3、races は G1）は G3", venueGradeOf({ race_grade: "G1" }, { official_grade: "G3", rule_version: 6 }), { grade: "G3", fromFacts: true });
check("CC 本体（facts の SG）は SG", venueGradeOf(sg, { official_grade: "SG", rule_version: 5 }), { grade: "SG", fromFacts: true });
check("書く前の版（4）は races の格", venueGradeOf(sg, { official_grade: "G2", rule_version: 4 }), { grade: "SG", fromFacts: false });
check("facts の行なしは races の格", venueGradeOf({ race_grade: "ippan" }, undefined), { grade: "ippan", fromFacts: false });
check("facts の official_grade が NULL（races も NULL のとき）は NULL（集計で外す）", venueGradeOf({ race_grade: null }, { official_grade: null, rule_version: 5 }), { grade: null, fromFacts: true });
check("races の格も無く facts も無いときは NULL", venueGradeOf({}, undefined), { grade: null, fromFacts: false });

if (failures > 0) {
  console.error(`\n${failures}件の検証が失敗しました`);
  process.exit(1);
}
console.log("\nALL OK");

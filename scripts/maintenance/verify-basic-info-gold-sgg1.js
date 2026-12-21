#!/usr/bin/env node
/**
 * 基本情報で級を SG/G1 に絞った自社集計の8つ（全国・当地 × 1着率・2連対率・3連対率・平均ST）には金の目印を付けず、一般・全レース・公式の値の金は今のままにする（オーナー 2026-12-14、根拠: 本番の走の前後半で SG/G1 の8つは下端が線の2ptを下回った）。
 * buildBarScale（src/components/race/basic-info/barValues.js）の bestBoats を呼んで見る。DB・ネット不要
 */
import { buildBarScale } from "../../src/components/race/basic-info/barValues.js";

const errors = [];
const six = (xs) => xs.map((value, i) => ({ boat: i + 1, value, n: 30, isSmallSample: false, loading: false }));
const METRICS = ["winRate", "top2Rate", "top3Rate", "avgSt"];
const SAMPLE = { winRate: [10, 20, 30, 5, 15, 25], top2Rate: [30, 40, 50, 20, 35, 45], top3Rate: [50, 60, 70, 40, 55, 65], avgSt: [0.18, 0.15, 0.12, 0.2, 0.16, 0.14] };
const WANT = { winRate: "3", top2Rate: "3", top3Rate: "3", avgSt: "3" };
const best = (metric, own, grade) => [...buildBarScale(six(SAMPLE[metric]), metric, own, grade).bestBoats].join();

for (const metric of METRICS) {
  // 級が SG/G1（自社集計。期間が公式でも級で絞れば自社集計になる）: 金なし
  if (best(metric, true, "sgg1") !== "") errors.push(`${metric}・SG/G1 に金が付いた: ${best(metric, true, "sgg1")}`);
  // 一般・全レース（自社集計）・公式の値: 金は今のまま
  for (const [own, grade] of [[true, "ippan"], [true, "all"], [false, "all"]]) {
    const got = best(metric, own, grade);
    if (got !== WANT[metric]) errors.push(`${metric}・own=${own}・${grade} の金が変わった: ${got}（期待 ${WANT[metric]}）`);
  }
}
// 級を渡さない呼び出しは今までと同じ（金あり）
if (best("winRate", true, undefined) !== "3") errors.push("級なしの呼び出しの金が変わった");

if (errors.length > 0) {
  console.error(`❌ 基本情報の SG/G1 の金:\n${errors.join("\n")}`);
  process.exit(1);
}
console.log("✅ 基本情報の SG/G1 の自社8指標に金を付けず、一般・全レース・公式の金は今のまま");

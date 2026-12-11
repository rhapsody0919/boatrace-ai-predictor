#!/usr/bin/env node
/**
 * 枠別情報の決まり手傾向（直近90日）の全国の線の材料が、会場の棒と同じ単位（1着の数）・同じ90日で数えた割合になることの検査。DB 接続は不要。
 *
 * 守ること（M2、オーナー承認 2026-12-11「決まり手傾向: 全国の縦の線と「全国 ◯%」を、全部の行に付けてよい」）:
 *   - 書き込みのバッチ（scripts/lib/venueTechniquePeriod.js の buildPeriodRecords）は 90日の行を、レースのある全会場に作る
 *   - 全国の表の計算（src/pure/allVenuesBoard.js の buildTechniqueBoard）に 90日の行を渡すと、全国の割合は「全会場の1着の決まり手の数 ÷ 1着の数」
 *   - 同じレースから、会場の棒の計算（RaceWakuInfoTabData.jsx の aggregateTechniqueDistribution、枠番ごとの1着の数を足す）で出した割合と、
 *     全国の表の会場の割合が一致する（＝母数の単位が同じ）
 *   - 90日の窓の外（91日前）のレースは、全国にも会場にも入らない
 */
import { buildPeriodRecords, periodRange } from "../lib/venueTechniquePeriod.js";
import { buildTechniqueBoard } from "../../src/pure/allVenuesBoard.js";
import { OFFICIAL_TECHNIQUE_ORDER } from "../../src/utils/techniqueColors.js";
import { register } from "node:module";

let failed = 0;
const check = (label, ok, detail = "") => {
  console.log(`${ok ? "OK  " : "FAIL"} ${label}${ok || !detail ? "" : `: ${detail}`}`);
  if (!ok) failed += 1;
};

const TODAY = "2026-12-11";
const { from, to } = periodRange(TODAY, 90);
const OLD = "2026-01-01"; // 90日の外、365日の中

// 会場1・2・3 の1着（枠番と決まり手）。会場1は窓の外の1走を含む
const races = [];
const add = (venue, date, boat, technique, times = 1) => {
  for (let i = 0; i < times; i += 1) races.push({ date, venue_code: venue, boat, technique });
};
add(1, to, 1, "逃げ", 12);
add(1, to, 2, "差し", 3);
add(1, to, 3, "まくり", 4);
add(1, from, 4, "まくり差し", 2);
add(1, OLD, 5, "まくり", 50); // 窓の外
add(2, to, 1, "逃げ", 20);
add(2, to, 2, "差し", 5);
add(2, to, 5, "抜き", 1);
add(3, to, 1, "逃げ", 7);
add(3, to, 4, "まくり", 3);

const byVenue = buildPeriodRecords(races, TODAY);
const rows90 = Object.values(byVenue).flat().filter((r) => r.period_days === 90);
check(
  "バッチは 90日の行を、レースのある全会場（1・2・3）に作る",
  [1, 2, 3].every((v) => rows90.some((r) => r.venue_code === v)),
);

const board = buildTechniqueBoard(rows90, OFFICIAL_TECHNIQUE_ORDER);
const inWindow = races.filter((r) => r.date >= from && r.date <= to);
check("全国の母数は窓の中の1着の数（窓の外の会場1の50走を数えない）", board.national.n === inWindow.length, `${board.national.n} ≠ ${inWindow.length}`);
for (const technique of OFFICIAL_TECHNIQUE_ORDER) {
  const expected = (inWindow.filter((r) => r.technique === technique).length / inWindow.length) * 100;
  const got = board.national.rates[technique];
  check(`全国の ${technique} の割合は 1着の数で割った値`, Math.abs(got - expected) < 1e-9, `${got} ≠ ${expected}`);
}

// 会場の棒の計算に、同じ窓のレースを winning_technique_stats の形（枠番ごと）で渡す
// .jsx を Node で読むため、verify の描画の部品（scripts/lib/renderJsx.js）の module hooks を登録する
register(new URL("../lib/renderJsx.js", import.meta.url));
const { aggregateTechniqueDistribution } = await import(
  new URL("../../src/components/race/RaceWakuInfoTabData.jsx", import.meta.url).href
);
for (const venue of [1, 2, 3]) {
  const byBoat = {};
  for (const r of inWindow.filter((x) => x.venue_code === venue)) {
    const entry = (byBoat[r.boat] ??= { techniques: [] });
    const t = entry.techniques.find((x) => x.technique === r.technique);
    if (t) t.count += 1;
    else entry.techniques.push({ technique: r.technique, count: 1 });
  }
  const card = aggregateTechniqueDistribution(byBoat);
  const cells = board.venues.find((v) => v.venueCode === venue).cells;
  const same = card.every(({ technique, percentage }) => {
    const cell = cells.find((c) => c.technique === technique);
    return cell && Math.abs(cell.rate - percentage) < 1e-9;
  });
  check(`会場${venue}: 会場の棒の割合と全国の表の会場の割合が一致する（同じ1着の数が母数）`, same);
}

if (failed) {
  console.error(`\n${failed} 件の検査が失敗`);
  process.exit(1);
}
console.log("\n決まり手傾向の全国の線の材料: すべて OK");

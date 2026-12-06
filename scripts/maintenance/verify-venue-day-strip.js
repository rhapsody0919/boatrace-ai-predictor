// 「この日の水面傾向」の 1R〜12R の帯（venueDayStrip）が、風の向きの種類を windSectorOf（main）の向きで決め、無風を見分け、波を 10cm で頭打ちにし、直前情報や結果の無いレースを空にし、「1号艇の1着」を決まり手によらず確定レースの母数で数えることを守る
import assert from "node:assert/strict";
import { boat1WinsOf, venueDayStrip, windKindOf, winnersOf, WAVE_BAR_CAP_CM } from "../../src/pure/venueDayStrip.js";
import { windSectorOf } from "../../src/pure/windSector.js";

// 1. 向きの種類は windSectorOf（main、2m で引く）の向きと同じ。DB の風向は矢印の番号で、「東」＝右向き＝追い風（会場によらない）
const DIRS = ["北", "北北東", "北東", "東北東", "東", "東南東", "南東", "南南東", "南", "南南西", "南西", "西南西", "西", "西北西", "北西", "北北西"];
const KIND = { tail: "tail", tail_strong: "tail", head: "head", head_strong: "head", calm_cross: "cross" };
for (const venue of [1, 12, 24]) {
  for (const d of DIRS) {
    const sector = windSectorOf({ era: "main", venueCode: venue, direction: d, speed: 2, hasCondition: true });
    for (const speed of [1, 3, 6]) assert.equal(windKindOf(venue, d, speed), KIND[sector], `${venue} ${d} ${speed}m`);
  }
}
assert.equal(windKindOf(24, "東", 1), "tail", "1m でも向きは出す");
assert.equal(windKindOf(24, "西", 4), "head");
assert.equal(windKindOf(24, "北", 3), "cross");
assert.equal(windKindOf(24, "無風", 0), "calm");
assert.equal(windKindOf(24, "東", 0), "calm", "風速0は無風");
assert.equal(windKindOf(24, null, 3), null);
assert.equal(windKindOf(24, "不明", 3), null);

// 2. 帯: レース番号の昇順、重複は1つ。直前情報の無いレースは風・波が null、結果の無いレースは1着が null
const strip = venueDayStrip({
  venueCode: "24",
  raceNumbers: [3, 1, 2, 2, 12],
  conditions: [
    { raceNumber: 1, windDirection: "東", windSpeed: 2, waveHeight: 1 },
    { raceNumber: 2, windDirection: "西", windSpeed: 4, waveHeight: 14 },
    { raceNumber: 3, windDirection: "無風", windSpeed: 0, waveHeight: 0 },
  ],
  winners: new Map([[1, 1], [2, 4]]),
});
assert.deepEqual(strip.map((c) => c.raceNumber), [1, 2, 3, 12]);
assert.deepEqual(strip[0], { raceNumber: 1, wind: { kind: "tail", speed: 2 }, wave: { cm: 1, barHeight: 0.1 }, winner: 1 });
assert.deepEqual(strip[1], { raceNumber: 2, wind: { kind: "head", speed: 4 }, wave: { cm: 14, barHeight: 1 }, winner: 4 });
assert.deepEqual(strip[2], { raceNumber: 3, wind: { kind: "calm", speed: 0 }, wave: { cm: 0, barHeight: 0 }, winner: null });
assert.deepEqual(strip[3], { raceNumber: 12, wind: null, wave: null, winner: null });
assert.equal(WAVE_BAR_CAP_CM, 10);

// 3. winners は Map でも普通のオブジェクトでもよい。空の入力は空の帯
assert.equal(venueDayStrip({ venueCode: 1, raceNumbers: [5], conditions: [], winners: { 5: 3 } })[0].winner, 3);
assert.deepEqual(venueDayStrip({ venueCode: 1, raceNumbers: [], conditions: null, winners: null }), []);
// 風向が分からず風速だけあるレースは、種類 null・風速だけ
assert.deepEqual(venueDayStrip({ venueCode: 1, raceNumbers: [4], conditions: [{ raceNumber: 4, windDirection: null, windSpeed: 3, waveHeight: null }] })[0].wind, { kind: null, speed: 3 });

// 4. 「1号艇の1着」は byRace の rank1===1 の数、母数は byRace の数（＝raceCount）。決まり手を見ない（逃げ以外の1着も数える）
const byRace = {
  "2026-12-06-24-01": { rank1: 1, winningTechnique: "逃げ" },
  "2026-12-06-24-02": { rank1: 1, winningTechnique: "抜き" },
  "2026-12-06-24-03": { rank1: 3, winningTechnique: "まくり" },
  "2026-12-06-24-11": { rank1: 1, winningTechnique: "恵まれ" },
};
assert.deepEqual(boat1WinsOf(byRace), { wins: 3, races: 4 });
assert.deepEqual(boat1WinsOf({}), { wins: 0, races: 0 });
assert.deepEqual(boat1WinsOf(null), { wins: 0, races: 0 });
assert.deepEqual([...winnersOf(byRace)], [[1, 1], [2, 1], [3, 3], [11, 1]]);
assert.deepEqual([...winnersOf({ "2026-12-06-24-05": { rank1: null } })], []);

console.log("verify-venue-day-strip: OK");

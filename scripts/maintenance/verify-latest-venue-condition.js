// 会場×日の直前情報から「今」を選ぶ latestVenueCondition が、観測の時刻の新しい行（同じ時刻・時刻なしはレース番号の大きい行）を選び、値の無い行を飛ばし、風の区分を windSectorOf（main）で付け、最終レースを見分けることを守る
import assert from "node:assert/strict";
import { latestVenueCondition } from "../../src/pure/latestVenueCondition.js";
import { windSectorOf } from "../../src/pure/windSector.js";

const row = (raceNumber, observedAt, extra = {}) => ({
  raceNumber,
  observedAt,
  windDirection: "東",
  windSpeed: 3,
  waveHeight: 2,
  ...extra,
});

// 1. 観測の時刻が新しい行を選ぶ（レース番号の順でなく時刻の順）
const a = latestVenueCondition(
  [row(8, "2026-12-06T08:40:00Z"), row(9, "2026-12-06T08:58:00Z", { windSpeed: 4, waveHeight: 3 }), row(7, "2026-12-06T08:20:00Z")],
  24,
);
assert.equal(a.raceNumber, 9);
assert.equal(a.observedAt, "2026-12-06T08:58:00Z");
assert.deepEqual([a.windSpeed, a.waveHeight, a.windDirection], [4, 3, "東"]);

// 2. 同じ時刻（公式が同じ観測を続けて載せる）はレース番号の大きい行。時刻の無い行は時刻のある行より古い
assert.equal(latestVenueCondition([row(10, "2026-12-06T09:00:00Z"), row(11, "2026-12-06T09:00:00Z")], 1).raceNumber, 11);
assert.equal(latestVenueCondition([row(12, null), row(3, "2026-12-06T02:00:00Z")], 1).raceNumber, 3);
assert.equal(latestVenueCondition([row(4, null), row(6, null), row(5, undefined)], 1).raceNumber, 6);
assert.equal(latestVenueCondition([row(4, "壊れた時刻"), row(2, null)], 1).raceNumber, 4);

// 3. 風速も波高も無い行（直前情報の前のレース）は飛ばす。片方あれば使う
assert.equal(latestVenueCondition([row(5, "2026-12-06T05:00:00Z"), row(6, "2026-12-06T06:00:00Z", { windSpeed: null, waveHeight: null })], 1).raceNumber, 5);
const waveOnly = latestVenueCondition([row(6, "2026-12-06T06:00:00Z", { windSpeed: null, windDirection: null })], 1);
assert.deepEqual([waveOnly.raceNumber, waveOnly.windSpeed, waveOnly.waveHeight, waveOnly.sector], [6, null, 2, null]);

// 4. 1件も無ければ null（直前情報の前・開催の無い日）
assert.equal(latestVenueCondition([], 1), null);
assert.equal(latestVenueCondition(null, 1), null);
assert.equal(latestVenueCondition([row(1, null, { windSpeed: null, waveHeight: null })], 1), null);

// 5. 風の区分は windSectorOf（main）と同じ。「東」は矢印が右＝追い風（会場によらない）
for (const [dir, speed] of [["東", 3], ["東", 5], ["西", 2], ["西", 6], ["北", 4], ["無風", 0], ["東", 1]]) {
  for (const venue of [1, 24, "18"]) {
    const got = latestVenueCondition([row(3, null, { windDirection: dir, windSpeed: speed })], venue).sector;
    assert.equal(got, windSectorOf({ era: "main", venueCode: Number(venue), direction: dir, speed, hasCondition: true }), `${venue} ${dir} ${speed}m`);
  }
}
assert.equal(latestVenueCondition([row(3, null, { windDirection: "東", windSpeed: 5 })], 24).sector, "tail_strong");
assert.equal(latestVenueCondition([row(3, null, { windDirection: "西", windSpeed: 2 })], 24).sector, "head");

// 6. 最終レース（既定は12、渡せば別の番号）の行なら isLastRace
assert.equal(latestVenueCondition([row(12, null)], 1).isLastRace, true);
assert.equal(latestVenueCondition([row(11, null)], 1).isLastRace, false);
assert.equal(latestVenueCondition([row(11, null)], 1, 11).isLastRace, true);

console.log("verify-latest-venue-condition: OK");

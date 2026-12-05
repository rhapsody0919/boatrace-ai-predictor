// 会場ページの波の表の元（weather-in-escape の waveVenues・wavePooled）を、buildDisplay が分析の全レースの波から 0〜9cm の3区分だけ写し、既存のキーを変えず、風と波の区分の境目が事前登録どおりであることを守る（値そのものは data-accuracy-verifier が数え直した）
import assert from "node:assert/strict";
import {
  buildDisplay,
  tailwindAngle,
  tailwindComponentBin,
  windBin,
  VENUE_PAGE_WAVE_BINS,
  WAVE_BINS,
  WIND_BINS,
} from "../analysis/analyze-weather-in-escape.js";

// 1. buildDisplay は全レースの波（waveAll）を写し、10cm以上を落とし、弱い・横風だけの wave は名前を変えずに残す
const bin = (n, inWinRate, diffVsVenue) => ({ n, inWinRate, diffVsVenue, techniques: {} });
const pooled = { n: 10, diffVsVenue: -1, ci: [-2, 0], adjustedDiff: -1, venueSign: { eligible: 1, sameSign: 1 } };
const out = {
  period: { from: "2020-02-01", maxDate: "2026-09-30" },
  rows: 1,
  inputHash: "x",
  overallInWinRate: 50,
  ciLevel: 0.975,
  wind: { pooled: {}, venues: {} },
  waveWithinCalm: { pooled: { w6_9: pooled } },
  waveAll: {
    pooled: { w6_9: { ...pooled, n: 99 } },
    venues: { 7: { all: { n: 100, inWinRate: 55 }, bins: { w0_2: bin(80, 56, 1), w6_9: bin(15, 50, -5), w10: bin(5, 40, -15) } } },
  },
};
const display = buildDisplay(out);
assert.deepEqual(display.waveVenues, { 7: { n: 100, rate: 55, bins: { w0_2: { n: 80, rate: 56, diff: 1 }, w6_9: { n: 15, rate: 50, diff: -5 } } } });
assert.deepEqual(display.wavePooled, { w6_9: { n: 99, diff: -1, ci: [-2, 0] } });
assert.deepEqual(display.wave, { w6_9: { n: 10, diff: -1 } });
// 画面が読むキーの並び（既存の10個＋足した2個）。既存のキーを消したり名を変えたりしない
assert.deepEqual(Object.keys(display), ["source", "period", "rows", "inputHash", "overallInWinRate", "ciLevel", "pooled", "techniques", "wave", "wavePooled", "waveVenues", "venues"]);
assert.deepEqual(VENUE_PAGE_WAVE_BINS, ["w0_2", "w3_5", "w6_9"]);

// 2. buildDisplay の残り: 全会場の集約・決まり手の合計・会場の風の区分を、分析の全結果から写す
const full = {
  ...out,
  wind: {
    pooled: { tail_strong: { n: 5, diffVsVenue: -4, ci: [-5, -3], adjustedDiff: -3.8, venueSign: { eligible: 2, sameSign: 2 } } },
    venues: {
      1: { all: { n: 50, inWinRate: 52 }, bins: { tail_strong: { n: 3, inWinRate: 40, diffVsVenue: -12, techniques: { 逃げ: 2, 差し: 1 } } } },
      2: { all: { n: 40, inWinRate: 44 }, bins: { tail_strong: { n: 2, inWinRate: 50, diffVsVenue: 6, techniques: { 逃げ: 1, まくり: 1 } } } },
    },
  },
};
const d2 = buildDisplay(full);
assert.equal(d2.source, "scripts/analysis/analyze-weather-in-escape.js");
assert.deepEqual(d2.period, { from: "2020-02-01", to: "2026-09-30" });
assert.deepEqual([d2.rows, d2.inputHash, d2.overallInWinRate, d2.ciLevel], [1, "x", 50, 0.975]);
assert.deepEqual(d2.pooled.tail_strong, { n: 5, diff: -4, ci: [-5, -3], adjustedDiff: -3.8, venueSign: { eligible: 2, sameSign: 2 } });
assert.deepEqual(d2.techniques.tail_strong, { 逃げ: 3, 差し: 1, まくり: 1, まくり差し: 0, 抜き: 0, 恵まれ: 0 });
assert.deepEqual(Object.keys(d2.techniques), WIND_BINS.map((b) => b.key));
assert.deepEqual(d2.venues[1], { n: 50, rate: 52, bins: { tail_strong: { n: 3, rate: 40, diff: -12 } } });

// 3. 波の区分の境目（0〜2・3〜5・6〜9・10以上）
const waveKey = (w) => WAVE_BINS.find((b) => b.test(w))?.key;
assert.deepEqual([0, 2, 3, 5, 6, 9, 10, 40].map(waveKey), ["w0_2", "w0_2", "w3_5", "w3_5", "w6_9", "w6_9", "w10", "w10"]);

// 4. 風の区分（事前登録 3.1・3.2）。大村（offset 10）の南西は追い風の真ん中、北東は向かい風の真ん中
assert.equal(tailwindAngle(24, "南西"), 0);
assert.equal(tailwindAngle(24, "北東"), 180);
assert.equal(tailwindAngle(24, "南"), -45);
assert.equal(tailwindAngle(24, "西"), 45);
assert.equal(tailwindAngle(24, "東"), -135);
assert.equal(tailwindAngle(24, "不明"), null);
assert.equal(tailwindAngle(99, "北"), null);
assert.deepEqual(
  [["南西", 3], ["南西", 4], ["北東", 2], ["北東", 4], ["北西", 5], ["北東", 1], ["無風", 5], ["北東", null], ["不明", 3]].map(([d, s]) => windBin(24, d, s)),
  ["tail", "tail_strong", "head", "head_strong", "calm_cross", "calm_cross", "calm_cross", null, null],
);
assert.deepEqual(
  [["南西", 4], ["南西", 2], ["北東", 4], ["北東", 2], ["北西", 7], ["南", 3], ["南", 2], ["無風", 3], ["南西", 0], ["南西", null], ["不明", 3]].map(([d, s]) => tailwindComponentBin(24, d, s)),
  ["tail_strong", "tail", "head_strong", "head", "calm_cross", "tail", "calm_cross", "calm_cross", "calm_cross", null, null],
);

console.log("verify-weather-wave-venues: OK");

// 会場ページの波の表の元（public/data/weather-in-escape.json の waveVenues・wavePooled）が、風の表と同じ会場の平均を物差しにし、0〜9cm の3区分だけを持ち、buildDisplay が分析の全レースの波から写すことを守る
import assert from "node:assert/strict";
import fs from "node:fs";
import {
  buildDisplay,
  tailwindAngle,
  tailwindComponentBin,
  windBin,
  VENUE_PAGE_WAVE_BINS,
  WAVE_BINS,
  WIND_BINS,
} from "../analysis/analyze-weather-in-escape.js";

const data = JSON.parse(fs.readFileSync(new URL("../../public/data/weather-in-escape.json", import.meta.url), "utf8"));

// 1. 24会場すべてで、波の表の会場の平均（n・率）は風の表の会場の平均と同じ（波高・風の欠けが0件なので同じ母数）
assert.equal(Object.keys(data.waveVenues).length, 24);
for (let code = 1; code <= 24; code += 1) {
  const wave = data.waveVenues[String(code)];
  const wind = data.venues[String(code)];
  assert.equal(wave.n, wind.n, `会場 ${code} の n`);
  assert.equal(wave.rate, wind.rate, `会場 ${code} の率`);
  // 2. 区分は 0〜2・3〜5・6〜9cm だけ（10cm以上は出さない）。区分の n の合計は会場の n を超えない
  const keys = Object.keys(wave.bins);
  assert.ok(keys.every((k) => VENUE_PAGE_WAVE_BINS.includes(k)), `会場 ${code} の区分 ${keys}`);
  const sum = keys.reduce((s, k) => s + wave.bins[k].n, 0);
  assert.ok(sum <= wave.n, `会場 ${code} の区分の合計 ${sum} ≤ ${wave.n}`);
  // 3. 差は会場の平均との差（丸める前の値から出すので、丸めた率どうしの差と 0.1pt までずれうる）
  for (const k of keys) {
    const b = wave.bins[k];
    if (b.n < 300) continue;
    assert.ok(Math.abs(b.rate - wave.rate - b.diff) <= 0.11, `会場 ${code} ${k} の差 ${b.diff}`);
  }
}

// 4. 大村（24）は data-scientist の再計算（2026-12-06）と同じ
assert.deepEqual(data.waveVenues["24"].bins, {
  w0_2: { n: 13007, rate: 63.2, diff: 0.5 },
  w3_5: { n: 2457, rate: 60.4, diff: -2.2 },
  w6_9: { n: 474, rate: 59.9, diff: -2.7 },
});
assert.equal(data.wavePooled.w6_9.n, 13748);

// 5. buildDisplay は全レースの波（waveAll）を写し、10cm以上を落とし、弱い・横風だけの wave は名前を変えずに残す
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

// 6. buildDisplay の残り: 全会場の集約・決まり手の合計・会場の風の区分を、分析の全結果から写す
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

// 7. 波の区分の境目（0〜2・3〜5・6〜9・10以上）
const waveKey = (w) => WAVE_BINS.find((b) => b.test(w))?.key;
assert.deepEqual([0, 2, 3, 5, 6, 9, 10, 40].map(waveKey), ["w0_2", "w0_2", "w3_5", "w3_5", "w6_9", "w6_9", "w10", "w10"]);

// 8. 風の区分（事前登録 3.1・3.2）。大村（offset 10）の南西は追い風の真ん中、北東は向かい風の真ん中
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

// 会場ページの波の表（src/pure/venueWindRows.js の venueWaveRows）が、0〜2・3〜5・6〜9cm の3区分だけを風の表と同じ線（300未満は件数だけ・1,000未満は参考値・2標本の z の色）で並べ、値を出せる区分が2つ未満の会場では表の代わりに出さない印（omitted）を返し、0レースの区分を件数0の行にすることを守る
import assert from "node:assert/strict";
import { venueWaveRows, venueWindRows, VENUE_WAVE_BIN_KEYS, WAVE_MIN_SHOWN_BINS } from "../../src/pure/venueWindRows.js";

const PERIOD = { from: "2020-02-01", to: "2026-09-30" };
const make = (wave, code = 24) => ({ period: PERIOD, venues: {}, waveVenues: { [code]: wave } });

// 1. 3区分を 0〜2 → 3〜5 → 6〜9 の順に写す（JSON の並びに依らない）。10cm以上の鍵が入っていても出さない
const omuraLike = {
  n: 15942,
  rate: 62.6,
  bins: {
    w6_9: { n: 474, rate: 59.9, diff: -2.7 },
    w0_2: { n: 13007, rate: 63.2, diff: 0.5 },
    w10: { n: 4000, rate: 40, diff: -22.6 },
    w3_5: { n: 2457, rate: 60.4, diff: -2.2 },
  },
};
const view = venueWaveRows(make(omuraLike), "24");
assert.deepEqual(VENUE_WAVE_BIN_KEYS, ["w0_2", "w3_5", "w6_9"]);
assert.deepEqual(view.rows.map((r) => r.key), ["w0_2", "w3_5", "w6_9"]);
assert.deepEqual([view.venueRate, view.venueN, view.period], [62.6, 15942, PERIOD]);
// 0〜2cm は会場の8割を占めるので、+0.5pt でも2標本の z では偶然の幅を超える（区分の外 2,935 レースとの差）
assert.deepEqual(view.rows[0], { key: "w0_2", n: 13007, rate: 63.2, diff: 0.5, dir: "high", reference: false, hidden: false });
assert.equal(view.rows[1].dir, "low");
assert.deepEqual(view.rows[2], { key: "w6_9", n: 474, rate: 59.9, diff: -2.7, dir: "few", reference: true, hidden: false });

// 2. 300未満は件数だけの行。値を出せる区分が2つ未満なら omitted と理由の数（江戸川は 3〜5cm だけ、平和島は 0〜2cm が 78 レース）
assert.equal(WAVE_MIN_SHOWN_BINS, 2);
const two = venueWaveRows(make({ n: 15000, rate: 55, bins: { w0_2: { n: 12000, rate: 56, diff: 1 }, w3_5: { n: 2800, rate: 51, diff: -4 }, w6_9: { n: 1, rate: 0, diff: -55 } } }, 6), 6);
assert.deepEqual(two.rows[2], { key: "w6_9", n: 1, hidden: true });
// 出さない理由の数: 0〜9cm が集まった区分と割合、表の外（10cm以上）の数と割合。江戸川は 0〜9cm の全部が 3〜5cm で、全体の36%が10cm以上
assert.deepEqual(venueWaveRows(make({ n: 14048, rate: 46.3, bins: { w3_5: { n: 8991, rate: 46.8, diff: 0.5 } } }, 3), 3), { omitted: true, topKey: "w3_5", topShare: 100, outsideN: 5057, outsideShare: 36 });
assert.deepEqual(venueWaveRows(make({ n: 14461, rate: 44.9, bins: { w0_2: { n: 78, rate: 44.9, diff: -0.1 }, w3_5: { n: 14045, rate: 45, diff: 0.1 }, w6_9: { n: 265, rate: 41.9, diff: -3.1 } } }, 4), 4), { omitted: true, topKey: "w3_5", topShare: 97.6, outsideN: 73, outsideShare: 0.5 });
// 0レースの区分（鍵が無い）は件数0の行（蒲郡の 6〜9cm）。黙って消さない
const gamagoriLike = venueWaveRows(make({ n: 15597, rate: 55.7, bins: { w0_2: { n: 14566, rate: 56.2, diff: 0.5 }, w3_5: { n: 1031, rate: 48.4, diff: -7.3 } } }, 7), 7);
assert.deepEqual(gamagoriLike.rows.map((r) => [r.key, r.n, r.hidden]), [["w0_2", 14566, false], ["w3_5", 1031, false], ["w6_9", 0, true]]);

// 3. 波の会場が無い・期間が無いときは null。風の表は venues を、波の表は waveVenues を読む（取り違えない）
assert.equal(venueWaveRows(null, 24), null);
assert.equal(venueWaveRows({ period: PERIOD, waveVenues: {} }, 24), null);
assert.equal(venueWaveRows({ waveVenues: { 24: omuraLike } }, 24), null);
assert.equal(venueWindRows(make(omuraLike), 24), null);

console.log("verify-venue-wave-rows: OK");

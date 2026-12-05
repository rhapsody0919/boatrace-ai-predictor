// 会場ページの風の表（src/pure/venueWindRows.js）が、会場の区分を分析ツールと同じ並びで写し、300未満を件数だけにし1,000未満を参考値にし、色を区分と区分の外の2標本の z で判定し、方位の範囲が windSectorOf と同じ区分になることを守る
import assert from "node:assert/strict";
import { venueWindRows, venueWindCompass, VENUE_WIND_BIN_KEYS, VENUE_WIND_SECTION_ID } from "../../src/pure/venueWindRows.js";
import { windSectorOf } from "../../src/pure/windSector.js";

const PERIOD = { from: "2020-02-01", to: "2026-09-30" };
const make = (venue, code = 24) => ({ period: PERIOD, venues: { [code]: venue } });

// 1. 並びは向かい風・強 → 向かい風 → 弱い・横風 → 追い風 → 追い風・強（JSON の並びに依らない）。値は写す
const omuraLike = {
  n: 15942,
  rate: 62.6,
  bins: {
    tail_strong: { n: 509, rate: 50.5, diff: -12.1 },
    calm_cross: { n: 10005, rate: 63.8, diff: 1.2 },
    head_strong: { n: 1525, rate: 62.9, diff: 0.3 },
    tail: { n: 1944, rate: 56.4, diff: -6.2 },
    head: { n: 1959, rate: 65.8, diff: 3.2 },
  },
};
const view = venueWindRows(make(omuraLike), "24");
assert.deepEqual(VENUE_WIND_BIN_KEYS, ["head_strong", "head", "calm_cross", "tail", "tail_strong"]);
assert.deepEqual(view.rows.map((r) => r.key), VENUE_WIND_BIN_KEYS);
assert.deepEqual([view.venueRate, view.venueN, view.period], [62.6, 15942, PERIOD]);
const tail = view.rows.find((r) => r.key === "tail");
assert.deepEqual(tail, { key: "tail", n: 1944, rate: 56.4, diff: -6.2, dir: "low", reference: false, hidden: false });
assert.equal(view.rows.find((r) => r.key === "head").dir, "high");
assert.equal(view.rows.find((r) => r.key === "head_strong").dir, "unclear");
assert.deepEqual(view.rows.find((r) => r.key === "tail_strong"), { key: "tail_strong", n: 509, rate: 50.5, diff: -12.1, dir: "few", reference: true, hidden: false });
// 会場コードは "24"・24 のどちらでも同じ会場
assert.deepEqual(venueWindRows(make(omuraLike), 24), view);

// 2. 境目: 299 は件数だけ（値を出せる区分が無ければ節ごと null）、300・999 は参考値、1000 は判定する
const one = (n) => make({ n: 20000, rate: 50, bins: { head: { n, rate: 50, diff: 0 } } }, 5);
assert.equal(venueWindRows(one(299), 5), null);
assert.equal(venueWindRows(one(300), 5).rows[0].reference, true);
assert.equal(venueWindRows(one(999), 5).rows[0].reference, true);
assert.equal(venueWindRows(one(1000), 5).rows[0].reference, false);
assert.equal(venueWindRows(one(1000), 5).rows[0].dir, "unclear");
const withHidden = venueWindRows(make({ n: 20000, rate: 50, bins: { head_strong: { n: 130, rate: 30, diff: -20 }, head: { n: 5000, rate: 50, diff: 0 } } }, 1), 1);
assert.deepEqual(withHidden.rows[0], { key: "head_strong", n: 130, hidden: true });

// 3. 色の判定は2標本の z（n＝n_b·N/(N−n_b)）。区分が会場の4分の3のとき、素の n（1,500）では z≈1.16 で灰、2標本では z≈2.32 で付く
const big = make({ n: 2000, rate: 50, bins: { calm_cross: { n: 1500, rate: 51.5, diff: 1.5 } } }, 7);
assert.equal(venueWindRows(big, 7).rows[0].dir, "high");
// 区分が会場の全部（区分の外が無い）なら判定しない
assert.equal(venueWindRows(make({ n: 2000, rate: 50, bins: { head: { n: 2000, rate: 50, diff: 0 } } }, 5), 5).rows[0].dir, null);

// 4. 値の欠けた区分は出さない。会場の行が無い・JSON が無いときは null（節を出さない）
assert.deepEqual(venueWindRows(make({ n: 5000, rate: 50, bins: { head: { n: 1200, rate: null, diff: 1 }, tail: { n: 1200, rate: 49, diff: -1 } } }, 3), 3).rows.map((r) => r.key), ["tail"]);
assert.equal(venueWindRows(null, 24), null);
assert.equal(venueWindRows({ period: PERIOD, venues: {} }, 24), null);
assert.equal(venueWindRows({ venues: { 24: omuraLike } }, 24), null);
assert.equal(VENUE_WIND_SECTION_ID, "wind");

// 5. 方位の範囲: 24会場の16方位すべてで、範囲の中か外かが windSectorOf（kb＝本当の方位、2m）の追い風・向かい風と同じ
const KEYS = ["n", "nne", "ne", "ene", "e", "ese", "se", "sse", "s", "ssw", "sw", "wsw", "w", "wnw", "nw", "nnw"];
const NAMES = ["北", "北北東", "北東", "東北東", "東", "東南東", "南東", "南南東", "南", "南南西", "南西", "西南西", "西", "西北西", "北西", "北北西"];
const inArc = ({ from, to }, i) => {
  const a = KEYS.indexOf(from);
  const len = (KEYS.indexOf(to) - a + 16) % 16;
  return (i - a + 16) % 16 <= len;
};
for (let code = 1; code <= 24; code += 1) {
  const c = venueWindCompass(code);
  for (let i = 0; i < 16; i += 1) {
    const sector = windSectorOf({ era: "kb", venueCode: code, direction: NAMES[i], speed: 2, hasCondition: true });
    assert.equal(inArc(c.tail, i), sector === "tail", `会場 ${code} ${NAMES[i]} の追い風`);
    assert.equal(inArc(c.head, i), sector === "head", `会場 ${code} ${NAMES[i]} の向かい風`);
  }
}
assert.deepEqual(venueWindCompass(24), { tail: { from: "s", to: "w" }, head: { from: "n", to: "e" } });
assert.equal(venueWindCompass(99), null);

console.log("verify-venue-wind-rows: OK");

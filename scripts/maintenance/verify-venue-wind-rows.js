// 会場ページの風の表（src/pure/venueWindRows.js）が、分析ツールと同じ JSON の会場の値を並びどおりに写し、300未満を出さず1,000未満を参考値にし、会場の行が無ければ節を出さないことを守る
import assert from "node:assert/strict";
import fs from "node:fs";
import { venueWindRows, VENUE_WIND_BIN_KEYS, VENUE_WIND_SECTION_ID } from "../../src/pure/venueWindRows.js";

const data = JSON.parse(fs.readFileSync(new URL("../../public/data/weather-in-escape.json", import.meta.url), "utf8"));

// 1. 24会場すべてで、出した行は JSON の会場の値と同じ（並び・件数・率・差）
for (let code = 1; code <= 24; code += 1) {
  const view = venueWindRows(data, String(code).padStart(2, "0"));
  const venue = data.venues[String(code)];
  assert.ok(view, `会場 ${code} の行がある`);
  assert.equal(view.venueRate, venue.rate);
  assert.equal(view.venueN, venue.n);
  const expected = VENUE_WIND_BIN_KEYS.filter((k) => venue.bins[k] && venue.bins[k].n >= 300);
  assert.deepEqual(view.rows.map((r) => r.key), expected, `会場 ${code} の並びと300未満の除外`);
  for (const row of view.rows) {
    const bin = venue.bins[row.key];
    assert.equal(row.n, bin.n);
    assert.equal(row.rate, bin.rate);
    assert.equal(row.diff, bin.diff);
    assert.equal(row.reference, bin.n < 1000, `会場 ${code} ${row.key} の参考値`);
    if (row.reference) assert.equal(row.dir, "few");
    else assert.ok(["high", "low", "unclear"].includes(row.dir), `会場 ${code} ${row.key} の判定 ${row.dir}`);
  }
}

// 2. 境目: 299 は出さず、300 は参考値、999 は参考値、1000 は判定する
const mk = (n) => ({ period: { from: "a", to: "b" }, venues: { 5: { n: 20000, rate: 50, bins: { head: { n, rate: 50, diff: 0 } } } } });
assert.equal(venueWindRows(mk(299), 5), null);
assert.equal(venueWindRows(mk(300), 5).rows[0].reference, true);
assert.equal(venueWindRows(mk(999), 5).rows[0].reference, true);
assert.equal(venueWindRows(mk(1000), 5).rows[0].reference, false);
assert.equal(venueWindRows(mk(1000), 5).rows[0].dir, "unclear");

// 3. 大きな差は向きが付く（大村の追い風2〜3m: 1,944レースで −6.2pt）
const omura = venueWindRows(data, 24).rows.find((r) => r.key === "tail");
assert.equal(omura.dir, "low", "大村の追い風は下がる向き");

// 4. 色の付く区分の数は、data-scientist の会場×日のブロック・ブートストラップ（2026-12-06、24会場の1,000レース以上の区分）と同じ74
let toned = 0;
for (let code = 1; code <= 24; code += 1)
  toned += venueWindRows(data, code).rows.filter((r) => r.dir === "high" || r.dir === "low").length;
assert.equal(toned, 74, "色の付く区分の数");

// 5. 区分が会場の全部（区分の外が無い）なら判定しない
const all = { period: { from: "a", to: "b" }, venues: { 5: { n: 2000, rate: 50, bins: { head: { n: 2000, rate: 50, diff: 0 } } } } };
assert.equal(venueWindRows(all, 5).rows[0].dir, null);

// 6. 会場の行が無い・JSON が無いときは null（節を出さない）
assert.equal(venueWindRows(null, 24), null);
assert.equal(venueWindRows({ period: {}, venues: {} }, 24), null);
assert.equal(VENUE_WIND_SECTION_ID, "wind");

console.log("verify-venue-wind-rows: OK");

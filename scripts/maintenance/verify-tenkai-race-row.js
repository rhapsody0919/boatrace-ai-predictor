// 展開の材料のレース単位の1段（src/pure/tenkaiRaceRow.js と src/data/tenkaiRaceCells.json）が、セルの引き方・N<300 を出さない・k3 ≤ k2 ≤ N・表の内部整合を守り、判定の名前や順位を作らないことを守る
import assert from "node:assert/strict";
import { buildRaceRow, raceRowKey } from "../../src/pure/tenkaiRaceRow.js";
import table from "../../src/data/tenkaiRaceCells.json" with { type: "json" };
const CLASSES = ["A1", "A2", "B1", "B2"];
// 表と行に判定・順位・色の名前を持ち込まない（事実の k/n だけ）
const FORBIDDEN = ["rank", "label", "judge", "wall", "color", "grade-name", "壁"];
const stringsOf = (v) => (typeof v === "string" ? [v] : v && typeof v === "object" ? Object.values(v).flatMap(stringsOf) : []);
for (const text of stringsOf(table)) {
  for (const word of FORBIDDEN) assert.ok(!text.toLowerCase().includes(word), `表に判定の名前 ${word} がある: ${text}`);
}

// 48セル（枠2の級 × 枠1の級 × 外の A1 数）が全部ある。k3 ≤ k2 ≤ N。合計が表の total と一致する
const names = CLASSES.flatMap((c2) => CLASSES.flatMap((c1) => [0, 1, 2].map((a) => `${c2}|${c1}|${a}`)));
assert.deepEqual(Object.keys(table.cells).sort(), [...names].sort(), "48セルがそろっている");
for (const [name, [n, k2, k3]] of Object.entries(table.cells)) {
  assert.ok(Number.isInteger(n) && Number.isInteger(k2) && Number.isInteger(k3), `${name} は整数`);
  assert.ok(k3 <= k2 && k2 <= n, `${name}: k3 ≤ k2 ≤ N`);
}
const sum = (i) => Object.values(table.cells).reduce((a, c) => a + c[i], 0);
assert.deepEqual([sum(0), sum(1), sum(2)], table.total, "セルの合計が total と一致");
assert.match(table.asOf, /^\d{4}-\d{2}-\d{2}$/);
assert.ok(table.from < table.asOf);

// キー: 枠2の級|枠1の級|枠3〜6の A1 数（2以上は2に丸める）
assert.equal(raceRowKey(["A2", "B1", "A1", "B2", "B2", "B2"]), "B1|A2|1");
assert.equal(raceRowKey(["A1", "A1", "A1", "A1", "A1", "A1"]), "A1|A1|2");
assert.equal(raceRowKey(["B2", "B2", "B2", "B2", "B2", "B2"]), "B2|B2|0");
assert.equal(raceRowKey(["A1", "A2", "B1", "A1", "A1", "B2"]), "A2|A1|2");
// 6艇がそろわない・級が不明なら出さない（欠場・級の欠け）
assert.equal(raceRowKey(["A1", "A2", "B1", "B2", "B2"]), null);
assert.equal(raceRowKey(["A1", "A2", "B1", "B2", "B2", undefined]), null);
assert.equal(raceRowKey(["A1", "A2", "B1", "B2", "B2", "C1"]), null);
assert.equal(raceRowKey(null), null);

// 行: 表の値をそのまま返す。割合は k/n、全体の率は total から。N が下限に満たないセルは null
const fake = { asOf: "2026-01-31", from: "2023-02-01", minN: 300, total: [1000, 250, 150], cells: { "B1|A2|1": [400, 100, 40], "B2|B2|0": [299, 90, 30] } };
const row = buildRaceRow(["A2", "B1", "A1", "B2", "B2", "B2"], fake);
assert.deepEqual([row.n, row.k2, row.k3, row.rate2, row.rate3, row.base2, row.base3], [400, 100, 40, 0.25, 0.1, 0.25, 0.15]);
assert.equal(row.asOf, "2026-01-31");
assert.equal(buildRaceRow(["B2", "B2", "B2", "B2", "B2", "B2"], fake), null, "N<300 は出さない");
assert.equal(buildRaceRow(["A1", "A1", "A1", "A1", "A1", "A1"], fake), null, "表に無いセルは出さない");
// 本物の表でも、行の項目に判定・順位・色の名前を作らない
const real = buildRaceRow(["A2", "B1", "A1", "B2", "B2", "B2"], table);
for (const key of Object.keys(real)) for (const word of FORBIDDEN) assert.ok(!key.toLowerCase().includes(word), `行に判定の項目 ${key}`);
assert.ok(real.k3 <= real.k2 && real.k2 <= real.n);
console.log("OK tenkaiRaceRow");

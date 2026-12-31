/**
 * verify-race-hint-values.js - 龍神ヒントの静的な値が、そのレースより後の走を混ぜず、終わりの日までの集計になっている（BOA-1814）
 *
 * build.mjs の集計を作った小さい走で照らし、置いた JSON の中の整合も見る。DB には接続しない。
 */
import assert from "node:assert/strict";
import { build, recentTerms } from "../analysis/race-hint/build.mjs";
import { readRaceHint } from "../../src/pure/raceHintCells.js";
import cellsJson from "../../src/data/raceHint/cells.json" with { type: "json" };
import lossJson from "../../src/data/raceHint/loss.json" with { type: "json" };

// 艇番:登番:級:コース:着:ST:FかL:モーター2連率
const race = (id, winner, { f1 = false, wind = 2 } = {}) =>
  `${id}|${[1, 2, 3, 4, 5, 6]
    .map((no) =>
      [
        no,
        1000 + no,
        "A1",
        no,
        no === winner ? 1 : no === 1 ? winner : no,
        "0.15",
        no === 1 && f1 ? 1 : 0,
        "30",
      ].join(":"),
    )
    .join(",")}|北|${wind}|逃げ`;

assert.deepEqual(recentTerms("2026-12-26"), {
  from: "2025-05-01",
  to: "2026-10-31",
});
assert.deepEqual(recentTerms("2026-05-01"), {
  from: "2024-11-01",
  to: "2026-04-30",
});
assert.deepEqual(recentTerms("2026-04-30"), {
  from: "2024-05-01",
  to: "2025-10-31",
});

// 軸の値に出てよい物。級・決まり手・風・会場の欠けた行が集計に混ざると、ここに無い値（undefined・空文字等）になる
const GRADES = ["A1", "A2", "B1", "B2"];
const VENUES = Array.from({ length: 24 }, (_, i) =>
  String(i + 1).padStart(2, "0"),
);
const WAYS = ["逃げ", "差し", "まくり", "まくり差し", "抜き", "恵まれ"];
const AXIS_VALUES = new Set([
  ...GRADES,
  ...GRADES.flatMap((a) => GRADES.map((b) => `${a}・${b}`)),
  ...VENUES,
  "全国",
  ...WAYS,
  ...["0", "1", "2", "3", "4", "5", "6"], // 艇番・コース・あり／なし
  ...["0〜2m", "3〜4m", "5m以上", "追い", "向かい", "横", "高", "低", "並"],
]);
function assertNoBrokenRow({ cells, loss }) {
  for (const json of [cells, loss])
    for (const word of ["undefined", "NaN", "Infinity"])
      assert.ok(!JSON.stringify(json).includes(word), `値の中に ${word}`);
  for (const [kind, { axes }] of Object.entries({
    ...cells.kinds,
    ...loss.kinds,
  }))
    for (const value of axes.flat())
      assert.ok(AXIS_VALUES.has(value), `${kind} の軸に知らない値「${value}」`);
  for (const [at, [total, ...list]] of Object.entries(cells.top)) {
    const rows = list.slice(0, -1);
    const wins = list.at(-1);
    // 末尾は艇の勝ちの数。名指した決まり手の回数より少なくならない
    assert.ok(wins[0] >= rows[2] && wins[0] <= total, `${at} の勝ち`);
    assert.ok(AXIS_VALUES.has(at.split("|")[1]) && total > 0, at);
    for (let i = 0; i < rows.length; i += 3)
      assert.ok(rows[i] >= 2 && WAYS.includes(rows[i + 1]), `${at} の上位`);
  }
}
const lines = [
  race("2025-04-30-01-01", 1, { wind: 6 }), // 直近3期より前
  race("2026-01-10-01-01", 1, { f1: true }), // ①がここで F
  race("2026-01-10-01-02", 2), // 同じ日は F 持ちに数えない
  race("2026-01-11-01-01", 3, { wind: 6 }),
  ...Array.from({ length: 10 }, (_, i) =>
    race(`2026-02-0${i % 9}-01-${10 + i}`, 1, { wind: 6 }),
  ),
  race("2026-11-01-01-01", 1, { wind: 6 }), // 直近3期より後
  race("2027-01-01-01-01", 1), // 終わりの日より後
];
const out = build(lines, "2026-12-26");
assertNoBrokenRow(out);
const made = readRaceHint(out.cells, out.loss);
const c = made.cells.cells;
assert.equal(c["pair|A1・A1"][0], 15, "終わりの日より後のレースを数えない");
assert.deepEqual(
  c["F|A1・A1|1|0"],
  [4, 1],
  "F の当日まで・次の期は F 持ちでない",
);
assert.deepEqual(c["F|A1・A1|1|1"], [11, 1], "次の日から F 持ち");
assert.deepEqual(c["vwind|A1・A1|01|5m以上"], [13, 12]);
assert.deepEqual(c["gcourse|A1|1"], [13, 11], "平均は直近3期だけ");
assert.deepEqual(c["gcourseW|A1|1"], [11, 10]);
// 風の本人は10走以上あるコースだけ
assert.deepEqual(made.wind["1001"], [1, 11, 10]);
assert.deepEqual(made.wind["1004"], [4, 11, 0]);
// ①が負けた時は、勝った艇番と決まり手を会場と全国の両方で数える
assert.deepEqual(made.loss["loss|01|A1・A1|2|逃げ"], [1, 1]);
assert.deepEqual(made.loss["loss|全国|A1・A1|3|逃げ"], [1, 1]);
assert.deepEqual(made.top["01|A1・A1"], [
  2,
  2,
  "逃げ",
  1,
  3,
  "逃げ",
  1,
  [1, 1],
]);

assertNoBrokenRow({ cells: cellsJson, loss: lossJson });

// 読む側（src/pure/raceHint*.js）が使う種類が、置いた JSON にある（余分な種類は許す）
for (const kind of [
  "F",
  "front",
  "gcourse",
  "gcourseF",
  "gcourseW",
  "m1",
  "mall",
  "mk",
  "mkall",
  "pair",
  "venue",
  "vfront",
  "vwind",
])
  assert.ok(cellsJson.kinds[kind], `cells.json に ${kind} が無い`);
assert.ok(lossJson.kinds.loss, "loss.json に loss が無い");
for (const [name, value] of Object.entries(cellsJson.meta.m))
  assert.ok(value > 0, `並べる順の強さ ${name} が出ていない`);
for (const kinds of [cellsJson.kinds, lossJson.kinds])
  for (const [kind, { axes, v, single }] of Object.entries(kinds)) {
    const size = axes.reduce((n, values) => n * values.length, 1);
    assert.equal(v.length, size * (single ? 1 : 2), `${kind} の数の並びの長さ`);
  }

// 置いた JSON の中の整合
const placed = readRaceHint(cellsJson, lossJson);
const cells = Object.entries(placed.cells.cells);
for (const [key, [n, x]] of cells) assert.ok(n > 0 && x >= 0 && x <= n, key);
const sum = (map, head) =>
  Object.entries(map)
    .filter(([k]) => k.startsWith(head))
    .reduce((a, [, [n]]) => a + n, 0);
assert.equal(
  sum(placed.cells.cells, "venue|"),
  sum(placed.cells.cells, "pair|"),
  "会場ごとの合計が全国と同じ",
);
for (const [key, [n, x]] of cells) {
  const [kind, pair, at] = key.split("|");
  if (kind !== "venue") continue;
  assert.equal(sum(placed.loss, `loss|${at}|${pair}|`), n - x, key);
  assert.equal(placed.top[`${at}|${pair}`]?.[0] ?? 0, n - x, `${key} の上位`);
}
for (const [id, list] of Object.entries(placed.wind))
  for (let i = 0; i < list.length; i += 3)
    assert.ok(list[i + 1] >= 10 && list[i + 2] <= list[i + 1], `登番 ${id}`);
console.log(
  `OK: 龍神ヒントの値は ${placed.cells.meta.to} までの集計（${sum(placed.cells.cells, "pair|")}レース・風の本人 ${Object.keys(placed.wind).length}人）`,
);

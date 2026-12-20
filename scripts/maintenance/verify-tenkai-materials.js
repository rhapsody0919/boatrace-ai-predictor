// 展開の材料カードの行の組み立て（src/pure/tenkaiMaterials.js）が、想定コース順・内訳・外のまくり系の数え・縦線の期待・展示順位を事実どおりに作り、判定の名前や順位を作らないことを守る
import assert from "node:assert/strict";
import { buildTenkaiRows, OUTSIDE_MAKURI_REFERENCE } from "../../src/pure/tenkaiMaterials.js";

const ORDER = ["逃げ", "まくり", "差し", "まくり差し", "抜き", "恵まれ"];
const run = (boatNumber, actualCourse, extra = {}) => ({
  boatNumber,
  actualCourse,
  rank1: boatNumber,
  winningTechnique: "逃げ",
  winnerCourse: actualCourse,
  startTiming: 0.15,
  ...extra,
});
const player = (number, racerId, grade = "A1") => ({ number, racerId, name: `選手${number}`, grade });
const build = (over) =>
  buildTenkaiRows({
    players: [player(1, 11), player(2, 12), player(3, 13)],
    scopedBefore: {},
    courseOf: (b) => b,
    exhibitionRows: null,
    expectedByRacer: null,
    techniqueOrder: ORDER,
    ...over,
  });

// 想定コース順（展示の進入で入れ替わる）。同じコースは艇番順。登番なしは出さない
{
  const rows = build({
    players: [player(1, 11), player(2, 12), player(3, 13), { number: 4, racerId: null }],
    scopedBefore: { 11: [], 12: [], 13: [] },
    courseOf: (b) => ({ 1: 2, 2: 1, 3: 3, 4: 4 })[b],
  });
  assert.deepEqual(rows.map((r) => [r.boat, r.course]), [[2, 1], [1, 2], [3, 3]]);
}

// 取得中・失敗は走を数えない（0走に倒さない）
{
  const rows = build({ scopedBefore: { 11: undefined, 12: null, 13: [] } });
  assert.deepEqual(rows.map((r) => r.records), ["loading", "failed", "ready"]);
}

// 1コース: 逃げだけ。実進入が想定と違う走・他艇が1着の走は数えない。30走未満は reliable=false
{
  const records = [run(1, 1), run(1, 1), run(1, 1, { rank1: 3, winningTechnique: "まくり" }), run(1, 2)];
  const [row] = build({ scopedBefore: { 11: records } });
  assert.equal(row.n, 3);
  assert.deepEqual(row.wins, [{ technique: "逃げ", count: 2 }]);
  assert.ok(Math.abs(row.pct - 200 / 3) < 1e-9, "割合は丸めずに返す（表示側で一度だけ丸める）");
  assert.equal(row.reliable, false);
  assert.equal(row.outside, null);
}

// 2コース: まくり・差し・まくり差しを公式の順で。外のまくり系は winnerCourse が外かつまくり系だけ。コース欠けは分母から外す
{
  const mine = (technique) => run(2, 2, { winningTechnique: technique });
  const lost = (course, technique) => run(2, 2, { rank1: 5, winningTechnique: technique, winnerCourse: course });
  const records = [
    mine("まくり"), mine("まくり差し"), mine("差し"), mine("差し"),
    lost(4, "まくり"), lost(3, "まくり差し"), lost(1, "逃げ"), lost(5, "差し"), lost(null, "まくり"),
  ];
  const row = build({ scopedBefore: { 12: records } })[1];
  assert.deepEqual(row.wins, [
    { technique: "まくり", count: 1 },
    { technique: "差し", count: 2 },
    { technique: "まくり差し", count: 1 },
  ]);
  assert.equal(row.total, 4);
  assert.deepEqual([row.outside.n, row.outside.count], [8, 2]);
  assert.equal(row.outside.reference, OUTSIDE_MAKURI_REFERENCE[2]);
  assert.deepEqual(OUTSIDE_MAKURI_REFERENCE[3].map((r) => r.pct), [10, 13, 16, 18]);
}

// 縦線の期待: 1コースは逃げ、2コースはまくり。行が無い・NULL・取得失敗は null
{
  const expectedByRacer = { 11: { 1: { nige_expected: "55.2" } }, 12: { 2: { makuri_expected: null } } };
  const rows = build({ scopedBefore: { 11: [], 12: [], 13: [] }, expectedByRacer });
  assert.deepEqual(rows[0].expected, { technique: "逃げ", pct: 55.2 });
  assert.equal(rows[1].expected, null);
  assert.equal(rows[2].expected, null);
  assert.equal(build({ scopedBefore: { 11: [] } })[0].expected, null);
}

// 展示順位: 昇順・同タイムは同順位・タイム無しは null。平均STは全コースの走から
{
  const exhibitionRows = [
    { boat_number: 1, exhibition_time: 6.78 },
    { boat_number: 2, exhibition_time: 6.74 },
    { boat_number: 3, exhibition_time: 6.78 },
  ];
  const rows = build({ scopedBefore: { 11: [run(1, 1, { startTiming: 0.1 }), run(1, 3, { startTiming: 0.2 })], 12: [], 13: [] }, exhibitionRows });
  assert.deepEqual(rows.map((r) => r.exhibition.rank), [2, 1, 2]);
  assert.ok(Math.abs(rows[0].avgSt - 0.15) < 1e-9);
  assert.equal(rows[1].avgSt, null);
  assert.equal(build({ scopedBefore: { 11: [] }, exhibitionRows: [] })[0].exhibition.rank, null);
}

// 欠場の艇は行を出さない（展示の is_absent）
{
  const rows = build({ scopedBefore: { 11: [], 12: [], 13: [] }, exhibitionRows: [{ boat_number: 3, exhibition_time: null, is_absent: true }] });
  assert.deepEqual(rows.map((r) => r.boat), [1, 2]);
}

// 判定の名前・順位・色を持たない
{
  const [row] = build({ scopedBefore: { 11: [run(1, 1)] } });
  for (const key of Object.keys(row)) assert.ok(!/rank|label|type|color|judge/i.test(key.replace("exhibition", "")), `行に判定の項目 ${key}`);
}
console.log("OK tenkaiMaterials");

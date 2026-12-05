#!/usr/bin/env node
/**
 * グランプリの特集の出場18人の比べ（grandPrixCompare）が、公式の直近3期の合算から平均ST の順位（2桁で丸めて同率）と1コースの1着率（順位なし）を正しく出すこと。
 * DB 接続は不要（純関数に作った行を渡す）。
 *
 * 守ること:
 *   - 平均ST は全コースの期ごとの平均ST を「進入−F−L−欠場」で重み付けした合算（選手ページのコース別と同じ重み）。2桁に丸めてから早い順・同率の順位
 *   - 1コースの1着率は高い順で順位を付けない。進入10走未満は値なしで末尾（賞金の順）、30走未満は firm でない
 *   - 合算は出走のある新しい3期だけ（4期目は入れない）
 *   - 平均は値のある選手の単純平均。期の呼び名は合算に使った期
 */
import assert from "node:assert/strict";
import { grandPrixCompare } from "../../src/pure/grandPrixCompare.js";

// 期の集計期間（(Y,1) は (Y-1)/05〜10、(Y,2) は (Y-1)/11〜Y/04）
const CALC = {
  "2026-1": { calc_from: "2025-05-01", calc_to: "2025-10-31" },
  "2025-2": { calc_from: "2024-11-01", calc_to: "2025-04-30" },
  "2025-1": { calc_from: "2024-05-01", calc_to: "2024-10-31" },
  "2024-2": { calc_from: "2023-11-01", calc_to: "2024-04-30" },
};
// 1期1行。c1 は1コース、c2 は2コースの進入・1着・ST
const row = (racer_id, period_year, period_no, { c1 = 0, c1w = 0, c1st = 0.15, c2 = 0, c2st = 0.15, c1f = 0 } = {}) => ({
  racer_id, period_year, period_no, ...CALC[`${period_year}-${period_no}`], starts: c1 + c2,
  c1_entries: c1, c1_p1: c1w, c1_p2: 0, c1_p3: 0, c1_avg_st: c1st, c1_f: c1f,
  c2_entries: c2, c2_p1: 0, c2_p2: 0, c2_p3: 0, c2_avg_st: c2st,
});

const racers = [
  { toban: 1, name: "甲" },
  { toban: 2, name: "乙" },
  { toban: 3, name: "丙" },
  { toban: 4, name: "丁" },
];
const rows = [
  // 甲: 1コース 3期で 30走20勝（66.7%）。ST は c1 0.10×(10−F1)…、c2 0.20×10
  row(1, 2026, 1, { c1: 10, c1w: 7, c1st: 0.1, c1f: 1, c2: 10, c2st: 0.2 }),
  row(1, 2025, 2, { c1: 10, c1w: 7, c1st: 0.1, c2: 10, c2st: 0.2 }),
  row(1, 2025, 1, { c1: 10, c1w: 6, c1st: 0.1, c2: 10, c2st: 0.2 }),
  // 4期目（古い）は合算に入れない
  row(1, 2024, 2, { c1: 100, c1w: 0, c1st: 0.3 }),
  // 乙: 1コース 20走10勝（50%、30走未満）。ST 0.15 → 同率で甲と比べる
  row(2, 2026, 1, { c1: 20, c1w: 10, c1st: 0.15 }),
  // 丙: ST 0.15（乙と同率）。1コース 5走（10走未満 → 値なし）
  row(3, 2026, 1, { c1: 5, c1w: 5, c1st: 0.15, c2: 30, c2st: 0.15 }),
  // 丁: 行なし
];

const st = grandPrixCompare(rows, racers, "st");
// 甲: (0.1×9 + 0.1×10 + 0.1×10 + 0.2×30) / 59 = 8.9/59 = 0.1508… → 0.15
assert.deepEqual(
  st.rows.map((r) => [r.name, r.value, r.n, r.rank, r.tie]),
  [
    ["甲", 0.15, 59, 1, true],
    ["乙", 0.15, 20, 1, true],
    ["丙", 0.15, 35, 1, true],
    ["丁", null, 0, null, false],
  ],
);
assert.equal(st.count, 3);
assert.deepEqual(st.periods, ["2025年前期", "2025年後期", "2026年前期"]);
assert.deepEqual(st.range, { from: "2024/05/01", to: "2025/10/31" });

// 速さに差のある組で順位と並び
const st2 = grandPrixCompare(
  [row(1, 2026, 1, { c2: 10, c2st: 0.18 }), row(2, 2026, 1, { c2: 10, c2st: 0.12 }), row(3, 2026, 1, { c2: 10, c2st: 0.14 })],
  racers,
  "st",
);
assert.deepEqual(st2.rows.map((r) => [r.name, r.rank]), [["乙", 1], ["丙", 2], ["甲", 3], ["丁", null]]);
assert.ok(Math.abs(st2.avg - (0.18 + 0.12 + 0.14) / 3) < 1e-9);

const c1 = grandPrixCompare(rows, racers, "c1");
assert.deepEqual(
  c1.rows.map((r) => [r.name, r.value === null ? null : Number(r.value.toFixed(1)), r.n, r.firm, r.rank]),
  [
    ["甲", 66.7, 30, true, null],
    ["乙", 50, 20, false, null],
    ["丙", null, 5, false, null],
    ["丁", null, 0, false, null],
  ],
);
assert.equal(c1.count, 2);
assert.ok(Math.abs(c1.avg - (20 / 30 * 100 + 50) / 2) < 1e-9);

console.log("verify-grandprix-compare: OK");

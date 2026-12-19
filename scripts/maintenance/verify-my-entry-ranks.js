#!/usr/bin/env node
/**
 * /my の出走表の1〜3位の色（myEntryRows.js の entryRowRanks）が、登録簿の向きと表示の桁で順位を付け、同じ値は同じ順位、色を付けない行・差の無い行は空であることを照らす。
 *
 * 崩れると、平均ST の遅い艇が1位に塗られる・表示が同じ 6.50 の2艇の片方だけ塗られる・想定コース1着率（1号艇の言い換え）や
 * 当日体重に良し悪しの色が付く・公式の値に落ちたモーターが自社の値と比べられる（オーナー 2026-12-15、my-entry-rows/proposal.md §8）。
 *
 *   node scripts/maintenance/verify-my-entry-ranks.js
 */
import assert from "node:assert/strict";
import { ENTRY_ROW_KEYS, entryRowRanks } from "../../src/pure/myEntryRows.js";

const row = (key, pairs, extra = {}) => ({
  key,
  values: new Map(pairs.map(([boat, value, more]) => [boat, { value, ...more }])),
  ...extra,
});
const ranks = (r) => Object.fromEntries(entryRowRanks(r));

// 大きいほど上（勝率）: 上から3艇だけ
assert.deepEqual(ranks(row("winRate", [[1, 6.5], [2, 7.1], [3, 5.2], [4, 4.0], [5, 6.9], [6, 3.3]])), { 2: 1, 5: 2, 1: 3 });

// 小さいほど上（平均ST）。向きを登録簿から引く
assert.deepEqual(ranks(row("avgSt", [[1, 0.15], [2, 0.12], [3, 0.2], [4, 0.18], [5, 0.11], [6, 0.19]])), { 5: 1, 2: 2, 1: 3 });

// 表示の桁（勝率は2桁）で比べ、同じ値は同じ順位（1・1・3）。3位までに入る艇は全部
assert.deepEqual(ranks(row("winRate", [[1, 6.501], [2, 6.499], [3, 5.0], [4, 4.0], [5, 3.0], [6, 2.0]])), { 1: 1, 2: 1, 3: 3 });
assert.deepEqual(ranks(row("winRate", [[1, 7], [2, 6], [3, 5], [4, 5], [5, 3], [6, 2]])), { 1: 1, 2: 2, 3: 3, 4: 3 });

// 値の無い艇・比べから外す艇は順位に入れない
assert.deepEqual(ranks(row("twoRate", [[1, null], [2, 40], [3, NaN], [4, 30], [5, 20, { hidden: true }], [6, 10]])), { 2: 1, 4: 2, 6: 3 });
// 自社の名前のモーターの行で、公式の値に落ちた艇は比べない
assert.deepEqual(
  ranks(row("motor", [[1, 50, { source: "own" }], [2, 60, { source: "official" }], [3, 40, { source: "own" }], [4, 30, { source: "own" }], [5, 20, { source: "own" }]], { mixed: true })),
  { 1: 1, 3: 2, 4: 3 },
);

// 走数が30走未満の値（回収率の 9走の 117% 等）は順位に入れない。走数の無い値（n: null）は入れる
assert.deepEqual(
  ranks(row("returnRate", [[1, 82, { n: 17 }], [2, 117, { n: 9 }], [3, 86, { n: 30 }], [4, 120, { n: 45 }], [5, 70, { n: 60 }], [6, 95, { n: null }]])),
  { 4: 1, 6: 2, 3: 3 },
);

// 差が無い（全部同じ・値が1つ以下）・取得中は塗らない
assert.deepEqual(ranks(row("winRate", [[1, 6], [2, 6], [3, 6]])), {});
assert.deepEqual(ranks(row("winRate", [[1, 6], [2, null]])), {});
assert.deepEqual(ranks(row("motor", [[1, 50], [2, 40]], { loading: true })), {});

// 色を付けない行: 想定コース1着率（1号艇の言い換え）・逃げ率と逃がし率・当日体重・今節の前走・知らない行
for (const key of ["expectedCourseWinRate", "nigeNigashi", "todayWeight", "prevResult", "unknownRow"]) {
  assert.deepEqual(ranks(row(key, [[1, 9], [2, 5], [3, 1]])), {}, `${key} は塗らない`);
}
// values を持たない行（表の行の作りが変わった）は空にし、落ちない
assert.deepEqual(ranks({ key: "winRate" }), {});

// 色を付ける行は全部、選べる行の中にある（出走表の行の key と食い違うと色も行の選びも効かない）
for (const key of ["winRate", "localWinRate", "twoRate", "motor", "form", "avgSt", "avgSt30", "st", "returnRate"]) {
  assert.ok(ENTRY_ROW_KEYS.includes(key), `${key} が選べる行に無い`);
  assert.notDeepEqual(ranks(row(key, [[1, 1], [2, 2]])), {}, `${key} は塗る`);
}
// 決まり手型は出走表で逃げ率・逃がし率の1行（nigeNigashi）に替わった。選べる行も同じ key
assert.ok(ENTRY_ROW_KEYS.includes("nigeNigashi") && !ENTRY_ROW_KEYS.includes("technique"));

console.log("OK: verify-my-entry-ranks");

#!/usr/bin/env node
/**
 * /today の紹介の行に添える結果の判定（src/pure/digestResultJudge.js）が、結果待ち・中止・確定を取り違えず、
 * 逃げ・まくりの当たりを「その艇が1着かつ決まり手が節の言葉」で、実進入が紹介のコースと違った走を分母から外して出すことを守る。
 * DB・ネットワークは使わない（純粋関数を直に呼ぶ）。
 *
 * 確かめること:
 *   - 結果の行が無い／rank1 が無いは pending。中止の印があれば cancelled。結果があれば中止の印より確定を優先
 *   - 着順は艇番→N着。完走しなかった艇（rank に無い）は finish が null（着なし）
 *   - 逃げ: 1号艇が1着かつ決まり手「逃げ」だけ hit。1着でも決まり手が違えば外れ、2着以下も外れ
 *   - まくり: 決まり手が「まくり差し」では hit にしない（言葉が同じものだけ）
 *   - 実進入が紹介のコースと違った走・実進入が無い走は counted=false で hit は null（外れに数えない）
 *   - 逃がし（nigashi）・注目（featured）は事実だけ（hit も counted も出さない）
 *   - 件数の集計: 紹介・結果待ち・中止・確定・分母・当たりが合う（確定＋結果待ち＋中止＝紹介）
 */
import assert from "node:assert/strict";
import { judgeDigestRow, resultOf, tallyJudged } from "../../src/pure/digestResultJudge.js";

const row = (over = {}) => ({
  race_id: "R", rank1: 1, rank2: 2, rank3: 3, rank4: 4, rank5: 5, rank6: null, winning_technique: "逃げ",
  actual_course_1: 1, actual_course_2: 2, actual_course_3: 3, actual_course_4: 4, actual_course_5: 5, actual_course_6: 6,
  ...over,
});

// 結果待ち・中止・確定
assert.deepEqual(judgeDigestRow("nige", { boat_number: 1, course: 1 }, resultOf(null)), { state: "pending" });
assert.deepEqual(judgeDigestRow("nige", { boat_number: 1, course: 1 }, resultOf({ race_id: "R", rank1: null })), { state: "pending" });
assert.deepEqual(judgeDigestRow("nige", { boat_number: 1, course: 1 }, null, true), { state: "cancelled" });
assert.equal(judgeDigestRow("nige", { boat_number: 1, course: 1 }, resultOf(row()), true).state, "finished");

// 逃げ
const nige = { boat_number: 1, course: 1 };
assert.deepEqual(judgeDigestRow("nige", nige, resultOf(row())), { state: "finished", finish: 1, technique: "逃げ", hit: true, counted: true });
assert.equal(judgeDigestRow("nige", nige, resultOf(row({ winning_technique: "差し" }))).hit, false);
const second = resultOf(row({ rank1: 2, rank2: 1, winning_technique: "逃げ" }));
assert.deepEqual(judgeDigestRow("nige", nige, second), { state: "finished", finish: 2, technique: "逃げ", hit: false, counted: true });

// 着なし（rank に無い艇）
assert.equal(judgeDigestRow("nige", { boat_number: 6, course: 6 }, resultOf(row())).finish, null);

// まくり: まくり差しは別の言葉
const makuri = { boat_number: 3, course: 3 };
const m1 = resultOf(row({ rank1: 3, rank2: 1, rank3: 2, winning_technique: "まくり" }));
assert.equal(judgeDigestRow("makuri", makuri, m1).hit, true);
assert.equal(judgeDigestRow("makuri", makuri, resultOf(row({ rank1: 3, rank2: 1, rank3: 2, winning_technique: "まくり差し" }))).hit, false);

// 進入が変わった走・進入が不明な走は分母から外す
const moved = resultOf(row({ actual_course_1: 2, actual_course_2: 1 }));
assert.deepEqual(judgeDigestRow("nige", nige, moved), { state: "finished", finish: 1, technique: "逃げ", hit: null, counted: false });
assert.equal(judgeDigestRow("nige", nige, resultOf(row({ actual_course_1: null }))).counted, false);

// 逃がし・注目は事実だけ
const fact = judgeDigestRow("nigashi", { boat_number: 2, course: 2 }, resultOf(row({ rank1: 2, rank2: 1 })));
assert.deepEqual(fact, { state: "finished", finish: 1, technique: "逃げ", hit: null, counted: false });
assert.equal(judgeDigestRow("featured", { boat_number: 1, course: 1 }, resultOf(row())).hit, null);

// 集計
const t = tallyJudged([
  judgeDigestRow("nige", nige, resultOf(row())),
  judgeDigestRow("nige", nige, second),
  judgeDigestRow("nige", nige, moved),
  judgeDigestRow("nige", nige, null),
  judgeDigestRow("nige", nige, null, true),
]);
assert.deepEqual(t, { total: 5, pending: 1, cancelled: 1, finished: 3, counted: 2, hit: 1 });
assert.equal(t.finished + t.pending + t.cancelled, t.total);

console.log("verify-digest-result-judge: OK");

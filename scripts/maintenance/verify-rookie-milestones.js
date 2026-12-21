// 新人の節目（scripts/lib/rookieMilestones.js）が、登番 > 5069 で最初の走から730日以内の新人の初勝利・初優出・初の3着内を、race_id の順に1回だけ、何日目・何走目つきで出す（plan §4、spec FR-2）
// - 着は finish_order の中の位置、初優出は優勝戦の番組に載ったこと（欠場でも）。結果の無いレースは数えない
// - 走の数は欠場の走も数える。731日目の勝ちは節目にしない。登番 5069 は新人でない
// - state を渡すと、前の日までの続き（朝のジョブ）として数える
// 外部接続なし
import assert from "node:assert/strict";
import { kindsOf, scanMilestones } from "../lib/rookieMilestones.js";

assert.deepEqual(kindsOf({ pos: 1, isFinal: false }), ["first_win", "first_top3"]);
assert.deepEqual(kindsOf({ pos: 3, isFinal: true }), ["first_final", "first_top3"]);
assert.deepEqual(kindsOf({ pos: 0, isFinal: null }), [], "着なし");

const race = (race_id, racer_ids, finish_order, extra = {}) => ({ race_id, race_date: race_id.slice(0, 10), has_result: true, is_final: false, racer_ids, finish_order, ...extra });
const races = [
  race("2024-01-02-01-02", [5100, 4000, null, null, null, null], [2, 1]), // 5100 は2着 → 初の3着内（2走目）
  race("2024-01-01-01-01", [4000, 5100, 5069, null, null, null], [1, 3]), // 並びは race_id の順に直す。5100 は欠場（finish_order に無い）、5069 は新人でない
  race("2024-01-03-01-01", [5100, null, null, null, null, null], null, { has_result: false }), // 結果なし: 数えない・走にも数えない
  race("2024-01-04-01-12", [5100, null, null, null, null, null], [1], { is_final: true }), // 初勝利と初優出（3走目）。3着内は済み
  race("2024-01-05-01-01", [5100, null, null, null, null, null], [1]), // 2回目の勝ち: 出さない
  race("2026-01-04-01-01", [null, 5200, null, null, null, null], [3, 2]), // 5200 の初出は2026-01-04
  race("2026-01-05-01-01", [5300, 5000, null, null, null, null], [2, 1]), // 5300 は初出で2着
  race("2028-01-05-01-01", [5300, null, null, null, null, null], [1]), // 5300: 730日目（2026-01-05 から 2028-01-05 は730日）の勝ちは節目
  race("2028-01-06-01-01", [5200, null, null, null, null, null], [1]), // 5200: 732日目の勝ちは節目にしない
];
const found = scanMilestones(races);
assert.deepEqual(found, [
  { racer_id: 5100, kind: "first_top3", achieved_on: "2024-01-02", race_id: "2024-01-02-01-02", days_since_debut: 1, run_no: 2 },
  { racer_id: 5100, kind: "first_win", achieved_on: "2024-01-04", race_id: "2024-01-04-01-12", days_since_debut: 3, run_no: 3 },
  { racer_id: 5100, kind: "first_final", achieved_on: "2024-01-04", race_id: "2024-01-04-01-12", days_since_debut: 3, run_no: 3 },
  { racer_id: 5200, kind: "first_top3", achieved_on: "2026-01-04", race_id: "2026-01-04-01-01", days_since_debut: 0, run_no: 1 },
  { racer_id: 5300, kind: "first_top3", achieved_on: "2026-01-05", race_id: "2026-01-05-01-01", days_since_debut: 0, run_no: 1 },
  { racer_id: 5300, kind: "first_win", achieved_on: "2028-01-05", race_id: "2028-01-05-01-01", days_since_debut: 730, run_no: 2 },
]);

// 朝のジョブ: 前の日までの state から続けて数える
const state = new Map([[5400, { first: "2026-11-01", n: 40, done: new Set(["first_top3"]) }]]);
assert.deepEqual(scanMilestones([race("2026-12-08-02-03", [null, null, null, 5400, null, null], [4, 1])], { state }), [
  { racer_id: 5400, kind: "first_win", achieved_on: "2026-12-08", race_id: "2026-12-08-02-03", days_since_debut: 37, run_no: 41 },
], "済みの3着内は出さず、走の数は続きから");
assert.equal(state.get(5400).n, 41);
assert.deepEqual(scanMilestones([race("2026-12-09-02-03", [null, null, null, 5400, null, null], [4])], { state }), [], "2回目の勝ちは出さない");

console.log("verify-rookie-milestones: OK");

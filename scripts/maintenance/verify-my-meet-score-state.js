/**
 * verify-my-meet-score-state.js
 * guards: /my のレースボードの今節の得点率の状態（出走表の取得失敗を永久の読み込み中・「走が無い」にしない。節の失敗が先、読み込み中より失敗が先）
 */
import assert from "node:assert/strict";
import { meetScoreState } from "../../src/pure/myMeetScoreState.js";

const FAILED = "fetch-failed";
const base = { boardStatus: "ready", playersError: null, playersLoading: false, playersFetchFailedError: FAILED, days: 3, hasLine: true };
const state = (over) => meetScoreState({ ...base, ...over });

assert.equal(state({}), "chart");
assert.equal(state({ boardStatus: "error" }), "board-error");
// 出走表の失敗は、節が読み込み中でも・出走表の読み込みフラグが立ったままでも、失敗を出す（永久の読み込み中にしない）
assert.equal(state({ playersError: FAILED }), "players-error");
assert.equal(state({ playersError: FAILED, playersLoading: true, boardStatus: "loading" }), "players-error");
// 出走表の失敗は「走が無い」にしない
assert.equal(state({ playersError: FAILED, days: 0, hasLine: false }), "players-error");
// 節の失敗が出走表の失敗より先（再試行は節の取り直し）
assert.equal(state({ boardStatus: "error", playersError: FAILED }), "board-error");
// 読み込み中
assert.equal(state({ boardStatus: "loading" }), "loading");
assert.equal(state({ playersLoading: true }), "loading");
// 失敗でない error（そのレースが一覧に無い）は失敗にしない
assert.equal(state({ playersError: "no-data", days: 0, hasLine: false }), "empty");
// 走の少なさ
assert.equal(state({ days: 1, hasLine: false }), "one-day");
assert.equal(state({ days: 0, hasLine: false }), "empty");
assert.equal(state({ days: 3, hasLine: false }), "empty");

console.log("OK: verify-my-meet-score-state");

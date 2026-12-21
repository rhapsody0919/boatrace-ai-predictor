/**
 * 守るもの: /ai-prediction の今日のアラートの短い一覧が、締切前の近い順 n 件を選び、締切前が無い日は直近の終了済み n 件を選ぶこと。
 */
import assert from "node:assert/strict";
import { shortAlerts } from "../../src/pure/aiPredictionAlertShort.js";

const it = (id) => ({ race_id: id });
const ids = (xs) => xs.map((x) => x.race_id);

assert.deepEqual(ids(shortAlerts({ open: [it("a"), it("b"), it("c"), it("d")], closed: [it("z")] })), ["a", "b", "c"]);
assert.deepEqual(ids(shortAlerts({ open: [it("a")], closed: [it("y"), it("z")] })), ["a"]);
assert.deepEqual(ids(shortAlerts({ open: [], closed: [it("w"), it("x"), it("y"), it("z")] })), ["x", "y", "z"]);
assert.deepEqual(shortAlerts({ open: [], closed: [] }), []);
assert.deepEqual(ids(shortAlerts({ open: [it("a"), it("b")], closed: [] }, 1)), ["a"]);
console.log("verify-ai-prediction-alert-short: OK");

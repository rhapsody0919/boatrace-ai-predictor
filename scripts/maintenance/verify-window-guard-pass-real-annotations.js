#!/usr/bin/env node
/**
 * WINDOW_GUARD_PASS=1 が、本物の guard-weakening の check-run の注記（#5151 の3つ: Node.js 20 の notice、job 末尾の exit code、SPEC の試験名が消えた）でも通ることを守る。
 * failure 以外の注記と job 末尾の「Process completed with exit code N.」は型の照らし合わせから外し、それ以外で型の外の failure があれば今までどおり止める。外部接続なし。
 */
import assert from "node:assert/strict";
import {
  classify,
  failureMessages,
  GUARD_PASS_NOTE,
  guardPassable,
} from "./windowPrRules.js";

const NODE20 =
  "Node.js 20 is deprecated. The following actions target Node.js 20 but are being forced to run on Node.js 24: actions/checkout@v4.";
const EXIT = "Process completed with exit code 1.";
const SPEC =
  "SPEC e2e/layout/racer-list-meet-summary-layout.spec.js: 試験名が消えた（1 件: test「x」）";
const SKIP = "SPEC e2e/a.spec.js: skip が増えた（変えた spec の合計 0 → 1）";

const real = [
  { annotation_level: "warning", message: NODE20 },
  { annotation_level: "failure", message: EXIT },
  { annotation_level: "failure", message: SPEC },
];

// failure だけを取る
assert.deepEqual(failureMessages(real), [EXIT, SPEC]);
assert.deepEqual(failureMessages(null), []);
// 末尾の exit code を外した残りで型を見る
assert.equal(guardPassable(failureMessages(real)).ok, true);
assert.equal(guardPassable([EXIT, SPEC]).ok, true);
assert.equal(guardPassable([EXIT, "Process completed with exit code 2.", SPEC]).ok, true);
// exit code だけ（型の中身が無い）は読めない扱い
assert.equal(guardPassable([EXIT]).ok, false);
// 型の外が1つでもあれば止める。exit code の行に似せた文は外さない
assert.equal(guardPassable([EXIT, SPEC, SKIP]).ok, false);
assert.equal(guardPassable([EXIT, SPEC, `${EXIT} extra`]).ok, false);
assert.equal(guardPassable([NODE20, SPEC]).ok, false); // level を絞らずに渡せば止まる（呼ぶ側は failureMessages を通す）

// classify まで通す
const base = {
  checks: [
    { name: "verify", bucket: "pass" },
    { name: "guard-weakening", bucket: "fail" },
  ],
  mergeState: "UNSTABLE",
  files: ["e2e/layout/racer-list-meet-summary-layout.spec.js"],
  patterns: [],
  texts: [],
  guardPass: true,
};
assert.deepEqual(classify({ ...base, guardErrors: failureMessages(real) }), {
  verdict: "ok",
  detail: GUARD_PASS_NOTE,
});
assert.equal(
  classify({ ...base, guardErrors: failureMessages([...real, { annotation_level: "failure", message: SKIP }]) }).verdict,
  "red",
);

console.log("verify-window-guard-pass-real-annotations: OK");

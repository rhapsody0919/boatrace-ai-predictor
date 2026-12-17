#!/usr/bin/env node
/**
 * WINDOW_GUARD_PASS=1（窓口の判断、オーナー 2026-12-18 の委任）が guard-weakening の赤を通すのは、注記が許す型だけのときに限ることを守る。
 * 試験名が消えた・spec を消した・expect が減った・verify の決まりの変更だけ通し、skip の増加・【分けよ】・【弱め】・読めない注記は止め、OWNER_APPROVED の動きは変えない。外部接続なし。
 */
import assert from "node:assert/strict";
import {
  classify,
  GUARD_BYPASS_NOTE,
  GUARD_PASS_NOTE,
  guardPassable,
} from "./windowPrRules.js";

const NAME = "SPEC e2e/a.spec.js: 試験名が消えた（1 件: test「x」）";
const GONE = "SPEC e2e/a.spec.js: spec を消した（2 件: test「x」）";
const EXPECT = "SPEC expect が減った（変えた spec の合計 5 → 4: e2e/a.spec.js 5→4）";
const RULE =
  "VERIFY scripts/maintenance/verify-a.js: 【決まりの変更: 人が見る】向き: 落とす変異の数 旧 3/5（base の本文）→ 新 3/5（PR の本文）。数だけの目安";
const RULE_FEWER = `${RULE}。確かめの形の数が旧より弱い側へ動いた（throw 2→1。）`;
const SKIP = "SPEC e2e/a.spec.js: skip が増えた（変えた spec の合計 0 → 1）";
const SPLIT = "VERIFY scripts/maintenance/verify-a.js: 【分けよ】守りと本文を同じ PR で動かした";
const WEAK = "VERIFY scripts/maintenance/verify-a.js: 【弱め】旧の verify が落とす変異を落とさない";
const ALLOW = "ALLOW scripts/maintenance/x-allowlist.json: 行が増えた";
const CRASH = "判定器が例外で止まった（RuntimeError: x）";

// 型の照らし合わせ
for (const ok of [[NAME], [GONE], [EXPECT], [RULE], [NAME, EXPECT, RULE]])
  assert.equal(guardPassable(ok).ok, true, ok.join());
for (const ng of [[SKIP], [SPLIT], [WEAK], [ALLOW], [CRASH], [RULE_FEWER], [NAME, SKIP], [RULE, SPLIT], [], null, undefined])
  assert.equal(guardPassable(ng).ok, false, String(ng));

// classify
const chk = (guard, extra = []) => [
  { name: "verify", bucket: "pass" },
  { name: "guard-weakening", bucket: guard },
  ...extra,
];
const base = { checks: chk("fail"), mergeState: "UNSTABLE", files: ["e2e/a.spec.js"], patterns: [], texts: [] };
const v = (o) => classify({ ...base, ...o });
const pass = { guardPass: true, guardErrors: [NAME, EXPECT] };

assert.deepEqual(v(pass), { verdict: "ok", detail: GUARD_PASS_NOTE });
assert.notEqual(GUARD_PASS_NOTE, GUARD_BYPASS_NOTE);
assert.equal(v({ guardPass: true, guardErrors: [NAME, SKIP] }).verdict, "red");
assert.equal(v({ guardPass: true, guardErrors: [NAME, SPLIT] }).verdict, "red");
assert.equal(v({ guardPass: true, guardErrors: null }).verdict, "red");
assert.equal(v({ guardPass: true, guardErrors: [] }).verdict, "red");
assert.equal(v({ guardErrors: [NAME] }).verdict, "red"); // 印なしは今までどおり止める
assert.equal(v({ guardPass: false, guardErrors: [NAME] }).verdict, "red");
// ほかの check の赤・実行中・衝突・BLOCKED は飛ばさない
assert.equal(v({ ...pass, checks: chk("fail", [{ name: "e2e", bucket: "fail" }]) }).verdict, "red");
assert.equal(v({ ...pass, checks: chk("pending") }).verdict, "pending");
assert.equal(v({ ...pass, mergeState: "DIRTY" }).verdict, "conflict");
assert.equal(v({ ...pass, mergeState: "BLOCKED" }).verdict, "notclean");
// ファン評価・.claude/ の承認は飛ばさない
assert.equal(v({ ...pass, files: ["src/pages/A.jsx"] }).verdict, "nofan");
assert.equal(v({ ...pass, files: [".claude/skills/x.md"] }).verdict, "owner");
// OWNER_APPROVED の今の動き（注記に依らず通す）
assert.deepEqual(v({ ownerApproved: true }), { verdict: "ok", detail: GUARD_BYPASS_NOTE });
assert.deepEqual(v({ ownerApproved: true, guardPass: true, guardErrors: [SKIP] }), { verdict: "ok", detail: GUARD_BYPASS_NOTE });
// guard が緑なら印は何も変えない
assert.deepEqual(v({ checks: chk("pass"), mergeState: "CLEAN", guardPass: true }), { verdict: "ok" });

console.log("verify-window-guard-pass: OK");

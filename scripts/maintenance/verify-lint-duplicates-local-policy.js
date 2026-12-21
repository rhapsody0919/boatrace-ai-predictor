/**
 * verify-lint-duplicates-local-policy.js - 手元の lint-changed --ci は jscpd を既定で回さず（重い。重なりは CI が見る）、JSCPD_LOCAL=1 か GitHub Actions の中でだけ回す。
 * jscpdLocalPolicy（lintDuplicates.js）の判定を確かめる。
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { jscpdLocalPolicy } from "./lintDuplicates.js";

test("手元の既定: 回さず、理由を1行返す", () => {
  const p = jscpdLocalPolicy({ inActions: false, env: {} });
  assert.equal(p.run, false);
  assert.match(p.reason, /CI が見る/);
  assert.match(p.reason, /JSCPD_LOCAL=1/);
});

test("手元でも JSCPD_LOCAL=1 なら回す", () => {
  assert.deepEqual(jscpdLocalPolicy({ inActions: false, env: { JSCPD_LOCAL: "1" } }), { run: true, reason: null });
});

test("JSCPD_LOCAL が 1 以外（0・空）なら回さない", () => {
  for (const v of ["0", "", "true"])
    assert.equal(jscpdLocalPolicy({ inActions: false, env: { JSCPD_LOCAL: v } }).run, false, v);
});

test("GitHub Actions の中では常に回す（CI の振る舞いは変えない）", () => {
  assert.equal(jscpdLocalPolicy({ inActions: true, env: {} }).run, true);
  assert.equal(jscpdLocalPolicy({ inActions: true, env: { JSCPD_LOCAL: "0" } }).run, true);
});

/**
 * verify-lint-duplicates-skip.js - 手元の lint-changed --ci が jscpd を省くのは、赤になりえない差分（src・scripts・api に足した JS が無い）のときだけ。
 * canSkipJscpdLocally（lintDuplicates.js）の判定と、省ける差分では classifyDuplicates がどの報告でも赤を出さない不変を確かめる。
 * CI（GitHub Actions の中）では常に回す。
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { canSkipJscpdLocally, classifyDuplicates } from "./lintDuplicates.js";
import {
  ADDED_IN_DIRS,
  DIRS,
  INVARIANT_CHANGED,
  SKIPPABLE,
  UNTOUCHED,
} from "./verifyData/lint-duplicates-skip-cases.js";

const row = (file, added) => ({ file, oldFile: added ? null : file, added });
const rows = (pairs) => pairs.map(([f, a]) => row(f, a));
const [FIRST] = ADDED_IN_DIRS;

test("手元: src・scripts・api に足した JS があれば回す", () => {
  for (const f of ADDED_IN_DIRS) {
    assert.equal(canSkipJscpdLocally([row(f, true)], DIRS, false), false, f);
  }
});

test("手元: 変えただけ・外に足した・JS でない物だけなら省く", () => {
  assert.equal(canSkipJscpdLocally(rows(SKIPPABLE), DIRS, false), true);
});

test("GitHub Actions の中では常に回す", () => {
  assert.equal(canSkipJscpdLocally([row(FIRST, false)], DIRS, true), false);
  assert.equal(canSkipJscpdLocally([], DIRS, true), false);
});

test("不変: 省ける差分では、どの重なりも赤にならない", () => {
  const changed = rows(INVARIANT_CHANGED);
  assert.equal(canSkipJscpdLocally(changed, DIRS, false), true);
  const byFile = new Map(changed.map((c) => [c.file, c]));
  // jscpd の報告に載るのは DIRS の中だけ（e2e/ の足した物は載らない）
  const inDirs = (f) => DIRS.some((d) => f.startsWith(`${d}/`));
  const names = [...changed.map((c) => c.file).filter(inDirs), ...UNTOUCHED];
  const dups = names.flatMap((a) =>
    names.map((b) => ({ lines: 20, firstFile: { name: a, start: 1, end: 20 }, secondFile: { name: b, start: 1, end: 20 } })),
  );
  const r = classifyDuplicates(dups, byFile, new Set());
  assert.deepEqual(r.errors, []);
  assert.ok(r.warnings.length > 0, "警告は出る（CI が出すのと同じ物）");
});

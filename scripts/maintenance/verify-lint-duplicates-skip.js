/**
 * verify-lint-duplicates-skip.js - 手元の lint-changed --ci が jscpd を省くのは、赤になりえない差分（src・scripts・api に足した JS が無い）のときだけ。
 * canSkipJscpdLocally（lintDuplicates.js）の判定と、省ける差分では classifyDuplicates がどの報告でも赤を出さない不変を確かめる。
 * CI（GitHub Actions の中）では常に回す。
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { canSkipJscpdLocally, classifyDuplicates } from "./lintDuplicates.js";

const DIRS = ["src", "scripts", "api"];
const row = (file, added) => ({ file, oldFile: added ? null : file, added });

test("手元: src・scripts・api に足した JS があれば回す", () => {
  for (const f of ["src/pure/a.js", "scripts/lib/b.mjs", "api/c.cjs", "src/components/d.jsx"]) {
    assert.equal(canSkipJscpdLocally([row(f, true)], DIRS, false), false, f);
  }
});

test("手元: 変えただけ・外に足した・JS でない物だけなら省く", () => {
  const changed = [
    row("src/pure/a.js", false),
    row("e2e/new.spec.js", true),
    row("docs/x.md", true),
    row("src/locales/ja/common.json", true),
    row("srcx/y.js", true),
  ];
  assert.equal(canSkipJscpdLocally(changed, DIRS, false), true);
});

test("GitHub Actions の中では常に回す", () => {
  assert.equal(canSkipJscpdLocally([row("src/pure/a.js", false)], DIRS, true), false);
  assert.equal(canSkipJscpdLocally([], DIRS, true), false);
});

test("不変: 省ける差分では、どの重なりも赤にならない", () => {
  const changed = [row("src/pure/a.js", false), row("scripts/lib/b.js", false), row("e2e/n.spec.js", true)];
  assert.equal(canSkipJscpdLocally(changed, DIRS, false), true);
  const byFile = new Map(changed.map((c) => [c.file, c]));
  // jscpd の報告に載るのは DIRS の中だけ（e2e/ の足した物は載らない）
  const inDirs = (f) => DIRS.some((d) => f.startsWith(`${d}/`));
  const names = [...changed.map((c) => c.file).filter(inDirs), "src/other.js", "api/z.js"];
  const dups = names.flatMap((a) =>
    names.map((b) => ({ lines: 20, firstFile: { name: a, start: 1, end: 20 }, secondFile: { name: b, start: 1, end: 20 } })),
  );
  const r = classifyDuplicates(dups, byFile, new Set());
  assert.deepEqual(r.errors, []);
  assert.ok(r.warnings.length > 0, "警告は出る（CI が出すのと同じ物）");
});

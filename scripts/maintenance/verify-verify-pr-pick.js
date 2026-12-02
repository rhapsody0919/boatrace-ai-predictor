/**
 * verify-verify-pr-pick.js - run-verify-pr.js が除く一覧の verify でも、差分に関わる物（import の閉包に触れる・差分のファイル名が本文に出る）は手元で回す。
 * verifyPrPick.js の touchedSkipped を、仮のファイルの木（io の差し替え）で試す。
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { touchedSkipped } from "./verifyPrPick.js";

const ROOT = "/repo";
// 仮の木の import は組み立てて書く（字のまま書くと、この verify 自身の相対 import と読まれる）
const imp = (name, spec) => `import { ${name} } from "${spec}";\n`;
const tree = {
  "scripts/maintenance/verify-a.js": imp("f", "../lib/a.js") + 'const sql = new URL(`../../docs/db-migration/${"x"}`);\nconst name = "212_race_facts.sql";\n',
  "scripts/lib/a.js": imp("g", "./b.js") + "// 094_course_baselines.sql の注釈\nexport const f = g;\n",
  "scripts/lib/b.js": "export const g = 1;\n",
  "scripts/maintenance/verify-other.js": imp("h", "../lib/c.js"),
  "scripts/lib/c.js": "export const h = 2;\n",
};
const io = {
  isFile: (p) => Object.hasOwn(tree, path.relative(ROOT, p)),
  read: (p) => tree[path.relative(ROOT, p)],
};
const pick = (changed) =>
  touchedSkipped(["verify-a.js", "verify-other.js", "verify-gone.js"], changed, { root: ROOT, io });

test("差分が閉包の奥のファイルに触れたら回す（ほかの verify は回さない）", () => {
  assert.deepEqual(pick(["scripts/lib/b.js"]), [{ script: "verify-a.js", why: "scripts/lib/b.js" }]);
});

test("verify 自身を変えたら回す", () => {
  assert.deepEqual(pick(["scripts/maintenance/verify-other.js"]), [
    { script: "verify-other.js", why: "scripts/maintenance/verify-other.js" },
  ]);
});

test("import で辿れない SQL も、名が本文に出れば回す", () => {
  assert.deepEqual(pick(["docs/db-migration/212_race_facts.sql"]), [
    { script: "verify-a.js", why: "212_race_facts.sql（名が本文に出る）" },
  ]);
});

test("名の一致は verify の側の本文だけ（scripts/lib の注釈に出るだけでは回さない）", () => {
  assert.deepEqual(pick(["docs/db-migration/094_course_baselines.sql"]), []);
});

test("関わらない差分・空の差分・無い verify では回さない", () => {
  assert.deepEqual(pick(["src/pure/zzz.js", "docs/x.md"]), []);
  assert.deepEqual(pick([]), []);
});

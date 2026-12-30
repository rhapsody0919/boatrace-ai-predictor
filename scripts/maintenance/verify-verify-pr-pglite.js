/**
 * verify-verify-pr-pglite.js - 手元の verify:pr が PGlite の verify を差分が触れるときだけ回す（到達する import・読むファイル・ディレクトリで判定し、手の一覧にしない）ことと、手元の組の秒の上限。
 * 例の木と期待は verifyData/verify-pr-pglite-tree.js。最後の2つは実物の verify と台帳で確かめる。
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { BUDGET_SEC, budgetOf, pickForPr } from "./verifyPrPick.js";
import { ALWAYS, CASES, FILES, LISTED, REAL, ROOT, SCRIPTS, TREE } from "./verifyData/verify-pr-pglite-tree.js";

const io = {
  isFile: (p) => Object.hasOwn(TREE, path.relative(ROOT, p)),
  read: (p) => TREE[path.relative(ROOT, p)],
};
const pick = (changed) => pickForPr(SCRIPTS, LISTED, changed, { root: ROOT, io, files: FILES });

for (const [name, changed, extra] of CASES) {
  test(`差分の例: ${name}`, () => {
    const { run, skipped } = pick(changed);
    assert.deepEqual([...run].sort(), [...ALWAYS, ...extra].sort());
    // 飛ばした物は名前で全部数えられる
    assert.deepEqual([...run, ...skipped.map((s) => s.script)].sort(), [...SCRIPTS].sort());
  });
}

test("差分が取れないときは全部回す", () => {
  assert.deepEqual(pick(null).skipped, []);
});

test("飛ばす理由は PGlite か一覧", () => {
  const kinds = Object.fromEntries(pick([]).skipped.map((s) => [s.script, s.kind]));
  assert.equal(kinds["verify-pg.js"], "PGlite");
  assert.equal(kinds["verify-pg-dynamic.js"], "PGlite");
  assert.equal(kinds["verify-listed.js"], "一覧");
});

test("CI の秒の合計が上限を越えたら over（手元で回る組だけを数える）", () => {
  const timings = [
    { script: "a", ms: (BUDGET_SEC - 1) * 1000 },
    { script: "b", ms: 2000 },
    { script: "skipped", ms: 500_000 },
  ];
  assert.equal(budgetOf(timings, ["a"]).over, false);
  const over = budgetOf(timings, ["a", "b"]);
  assert.deepEqual([over.over, over.sec, over.count], [true, BUDGET_SEC + 1, 2]);
});

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, "../..");
const listed = JSON.parse(readFileSync(path.join(HERE, "verify-pr-skip.json"), "utf8")).entries.map((e) => e.script);

test("一覧に PGlite の verify を書かない（二重の台帳にしない）", () => {
  const { skipped } = pickForPr(listed, listed, [], { root: REPO });
  assert.deepEqual(skipped.filter((s) => s.kind === "PGlite").map((s) => s.script), []);
});

test("実物: 移行の PGlite の verify は、関わらない差分で飛ばし、新しい SQL で回す", () => {
  assert.ok(readdirSync(HERE).includes(REAL.pgScript));
  const run = (changed) => pickForPr([REAL.pgScript], [], changed, { root: REPO }).run;
  assert.deepEqual(run([REAL.unrelated]), []);
  assert.deepEqual(run([REAL.newSql]), [REAL.pgScript]);
});

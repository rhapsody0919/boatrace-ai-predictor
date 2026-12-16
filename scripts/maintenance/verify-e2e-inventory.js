#!/usr/bin/env node
/**
 * e2e の棚卸し（scripts/lib/e2eInventory.js）が、中身の無い試験・条件なしの skip・同じ題名・消えた参照を拾い、正常な spec を拾わないこと。
 * 固定の入力だけで回す（外部・DB・時刻に触らない）。
 */
import assert from "node:assert/strict";
import { inventory, slowest } from "../lib/e2eInventory.js";

const good = `import { test, expect } from "@playwright/test";
test("一覧に件数が出る", async ({ page }) => { await page.goto("/"); await expect(page.locator("h1")).toBeVisible(); });`;
const empty = `import { test } from "@playwright/test";
test("何も確かめない試験の題名", async ({ page }) => { await page.goto("/"); });`;
const truthy = `test("常に通る期待の試験の題名", async () => { expect(true).toBe(true); });`;
const skipped = `test.skip(true, "理由");\ntest("動いていない試験の題名です", async () => { expect(1).toBe(2); });`;
const dupA = `test("同じ画面の同じ期待を見る試験", async ({ page }) => { await expect(page.locator("a")).toBeVisible(); });`;
const dupB = `test("同じ画面の同じ期待を見る試験", async ({ page }) => { await expect(page.locator("b")).toBeVisible(); });`;
const ref = `import x from "./gone-fixture.js";\n// import y from "./commented.js"\ntest("消えた参照を持つ試験の題名", async () => { expect(x).toBe(1); });`;
// 参照が無い spec だけが missing-ref。常に真の判定は expect(true) 等の定数だけを見る

const nested = `async function pick(page) {\n  test.skip(\n    true,\n    "見つからなければ skip（条件つき）",\n  );\n}\ntest("関数の中の skip は拾わない試験", async ({ page }) => { await expect(page.locator("a")).toBeVisible(); });`;
const specs = [good, empty, truthy, skipped, dupA, dupB, ref, nested].map((source, i) => ({
  path: ["good", "empty", "truthy", "skipped", "dupA", "dupB", "ref", "nested"][i] + ".spec.js",
  source,
}));
const r = inventory(specs, { resolveExists: (_p, rel) => rel !== "./gone-fixture.js" });
const kinds = (k) => r.candidates.filter((c) => c.kind === k).map((c) => c.path);

assert.deepEqual(kinds("no-expect"), ["empty.spec.js"]);
assert.deepEqual(kinds("always-true"), ["truthy.spec.js"]);
assert.deepEqual(kinds("unconditional-skip"), ["skipped.spec.js"]);
assert.equal(kinds("duplicate-title").length, 1);
assert.match(kinds("duplicate-title")[0], /dupA.*dupB/);
assert.deepEqual(kinds("missing-ref"), ["ref.spec.js"]);
assert.ok(!r.candidates.some((c) => c.path === "good.spec.js"), "正常な spec を候補にしない");
assert.equal(r.totals.specs, 8);

const rep = { suites: [{ file: "a.spec.js", specs: [{ tests: [{ results: [{ duration: 3000 }, { duration: 2000 }] }] }] }, { file: "b.spec.js", specs: [{ tests: [{ results: [{ duration: 9000 }] }] }] }] };
assert.deepEqual(slowest(rep, 1), [{ path: "b.spec.js", sec: 9 }]);
console.log("verify-e2e-inventory: OK");

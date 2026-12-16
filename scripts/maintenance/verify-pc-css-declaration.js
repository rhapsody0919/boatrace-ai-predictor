#!/usr/bin/env node
// 画面の CSS を足す・広げる PR が PC（1200px 以上）を考えたか（PC の @media の節か、頭の注釈の `pc:` の宣言）を差分で見る（ハーネス 層3b、2026-12-16）
/**
 * 判定は pcCssGate.js の findPcGaps。型と書き方は docs/reference/design-system.md の「PC（1200px 以上）」。
 *
 * 確かめること:
 *   1. 判定の場面（新しい CSS・幅の上限・画面の高さ・宣言・PC の節・src の外）
 *   2. 実の履歴: #4867 の前の OuterAlertSection.css（37a267389 で足した、スマホだけ）は止め、#4867 の後（c86b4ec0d）は通す
 *   3. この PR（--base の merge-base から HEAD）の src の CSS。印の無い物があれば落ちる
 *
 * 使い方: node scripts/maintenance/verify-pc-css-declaration.js --base=origin/master
 *   base を読めない場合、CI（環境変数 CI）では失敗、手元ではスキップする。
 * 直し方: 1200px 以上の @media の節を書くか、ファイルの頭の注釈に `pc: <型の名前>` か `pc: 変えない（<理由>）` を書く
 */
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { findPcGaps, hasPcDeclaration, hasPcMedia, isPcSensitiveLine } from "./pcCssGate.js";

const ROOT = new URL("../..", import.meta.url).pathname;
const git = (...args) => execFileSync("git", args, { cwd: ROOT, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });

// ---- 1. 判定の場面 ----
const f = (path, content, { added = true, addedLines = [] } = {}) => ({ path, added, content, addedLines });
assert.equal(hasPcMedia("@media (min-width: 1200px) { .a {} }"), true);
assert.equal(hasPcMedia("@media (min-width: 1440px) and (max-width: 1799px) { .a {} }"), true);
assert.equal(hasPcMedia("@media (min-width: 768px) { .a {} }"), false);
assert.equal(hasPcMedia("@media (max-width: 1439px) { .a {} }"), true);
assert.equal(isPcSensitiveLine("@media (max-width: 1439px) {"), false);
assert.equal(hasPcDeclaration("/* 部品の札。\n   pc: 変えない（札は中身の幅） */ .a {}"), true);
assert.equal(hasPcDeclaration("/* pc: */ .a {}"), false);
assert.equal(hasPcDeclaration(".pc-note { color: red }"), false);
assert.equal(isPcSensitiveLine("  max-width: 720px;"), true);
assert.equal(isPcSensitiveLine("  max-width: 40rem;"), true);
assert.equal(isPcSensitiveLine("  max-width: 320px;"), false);
assert.equal(isPcSensitiveLine("  min-height: calc(100svh - 72px);"), true);
assert.equal(isPcSensitiveLine("  min-height: 48px;"), false);
assert.deepEqual(findPcGaps([f("src/a/A.css", ".a { display: grid }")]), [{ path: "src/a/A.css", reason: "新しい CSS" }]);
assert.deepEqual(findPcGaps([f("src/a/A.css", "/* pc: 1本の列 */ .a {}")]), []);
assert.deepEqual(findPcGaps([f("src/a/A.css", ".a {} @media (min-width: 1200px) { .a { gap: 2rem } }")]), []);
assert.deepEqual(findPcGaps([f("public/blog/x.css", ".a {}")]), []);
assert.equal(findPcGaps([f("src/a/B.css", ".b { max-width: 720px }", { added: false, addedLines: [".b { max-width: 720px }"] })]).length, 1);
assert.deepEqual(findPcGaps([f("src/a/B.css", ".b { color: red }", { added: false, addedLines: [".b { color: red }"] })]), []);
console.log("✅ 判定の場面");

let failures = 0;
const skipOrFail = (message) => {
  if (process.env.CI) {
    failures += 1;
    console.error(`❌ ${message}`);
  } else console.log(`スキップ: ${message}（手元のため。CIでは失敗扱い）`);
};

// ---- 2. 実の履歴（#4867 の前と後の OuterAlertSection.css） ----
const OA = "src/components/digest/OuterAlertSection.css";
try {
  const before = findPcGaps([f(OA, git("show", `37a267389:${OA}`))]);
  const after = findPcGaps([f(OA, git("show", `c86b4ec0d:${OA}`))]);
  assert.equal(before.length, 1, "#4867 の前（スマホだけ）は止める");
  assert.deepEqual(after, [], "#4867 の後（PC の2列の節）は通す");
  console.log("✅ 実の履歴: #4867 の前は止め、後は通す");
} catch (err) {
  if (err instanceof assert.AssertionError) throw err;
  skipOrFail(`実の履歴を読めない: ${String(err.message).split("\n")[0]}`);
}

// ---- 3. この PR の CSS ----
const baseArg = process.argv.find((a) => a.startsWith("--base="));
if (baseArg) {
  let files = null;
  try {
    const mb = git("merge-base", baseArg.slice(7), "HEAD").trim();
    const status = git("diff", "--name-status", "--diff-filter=AM", mb, "HEAD", "--", "src/").trim();
    files = status
      .split("\n")
      .filter((l) => l.endsWith(".css"))
      .map((l) => {
        const [st, path] = l.split("\t");
        const addedLines = git("diff", "-U0", mb, "HEAD", "--", path)
          .split("\n")
          .filter((x) => x.startsWith("+") && !x.startsWith("+++"))
          .map((x) => x.slice(1));
        return f(path, git("show", `HEAD:${path}`), { added: st === "A", addedLines });
      });
  } catch (err) {
    skipOrFail(`差分を読めない: ${String(err.message).split("\n")[0]}`);
  }
  if (files) {
    const gaps = findPcGaps(files);
    for (const g of gaps) {
      failures += 1;
      console.error(
        `❌ ${g.path}（${g.reason}）: PC（1200px 以上）の形を決めた印が無い。1200px 以上の @media の節を書くか、頭の注釈に ` +
          "`pc: <型の名前>` か `pc: 変えない（<理由>）` を書く（型は docs/reference/design-system.md の「PC（1200px 以上）」）",
      );
    }
    console.log(`この PR の src の CSS: ${files.length} 本、印の無い物 ${gaps.length} 本`);
  }
}

if (failures) process.exit(1);
console.log("verify-pc-css-declaration: OK");

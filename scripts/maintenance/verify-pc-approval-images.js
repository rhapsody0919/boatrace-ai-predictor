#!/usr/bin/env node
// 承認の記録（docs/design/**/approved.md）に画像を足す差分が、PC（1440px 等）の画像か「PC: 対象外（理由）」の印を持つかを見る（ハーネス 層3a、2026-12-16）
/**
 * 判定は pcApprovalGate.js の findMobileOnlyApprovals。承認を頼むときにスマホと 1440 の両方を見せる決まりは
 * .claude/skills/owner-session/SKILL.md の「モックの保存」。
 *
 * 確かめること:
 *   1. 判定の場面（PC の画像・対象外の印・画像なし・記録の外）
 *   2. 実の履歴: f91c88395（AI予想・外枠の承認、375 だけ）は止め、b767d1c16（ST の順位表、スマホと PC）・b05163307（外枠のモック、375 と 1440）は通す
 *   3. この PR（--base の merge-base から HEAD）の承認の記録
 *
 * 使い方: node scripts/maintenance/verify-pc-approval-images.js --base=origin/master
 *   base を読めない場合、CI（環境変数 CI）では失敗、手元ではスキップする。
 */
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { findMobileOnlyApprovals, hasPcExemption, isApprovalRecord, isPcImage } from "./pcApprovalGate.js";

const ROOT = new URL("../..", import.meta.url).pathname;
const git = (...args) => execFileSync("git", args, { cwd: ROOT, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });

// ---- 1. 判定の場面 ----
const REC = "docs/design/x/mock/approved.md";
assert.equal(isApprovalRecord(REC), true);
assert.equal(isApprovalRecord("docs/design/x/APPROVED.md"), true);
assert.equal(isApprovalRecord("docs/design/x/spec.md"), false);
assert.equal(isPcImage("approved-1440.jpg"), true);
assert.equal(isPcImage("mock-v2-pc.jpg"), true);
assert.equal(isPcImage("img/after-1920-dark.png"), true);
assert.equal(isPcImage("approved-v15-375.jpg"), false);
assert.equal(isPcImage("epcot-375.jpg"), false);
assert.equal(hasPcExemption("- PC: 対象外（向きの決定で、PC も同じ表）"), true);
assert.equal(hasPcExemption("- PC: 対象外"), false);
const one = (addedLines, path = REC) => findMobileOnlyApprovals([{ path, addedLines }]);
assert.equal(one(["- 画像: [a](approved-375.jpg)"]).length, 1);
assert.deepEqual(one(["- 画像: [a](approved-375.jpg)・[b](approved-1440.jpg)"]), []);
assert.deepEqual(one(["- 画像: [a](decided-375.jpg)", "- PC: 対象外（文の決定だけ）"]), []);
assert.deepEqual(one(["- 承認日: 2026-12-16"]), []);
assert.deepEqual(one(["![a](x-375.png)"], "docs/design/x/spec.md"), []);
console.log("✅ 判定の場面");

let failures = 0;
const skipOrFail = (message) => {
  if (process.env.CI) {
    failures += 1;
    console.error(`❌ ${message}`);
  } else console.log(`スキップ: ${message}（手元のため。CIでは失敗扱い）`);
};

/** from から to の差分の、承認の記録の足した行 */
function readApprovalDiff(from, to) {
  const names = git("diff", "--name-only", "--diff-filter=AM", from, to, "--", "docs/design/").trim().split("\n");
  return names.filter(isApprovalRecord).map((path) => ({
    path,
    addedLines: git("diff", "-U0", from, to, "--", path)
      .split("\n")
      .filter((x) => x.startsWith("+") && !x.startsWith("+++"))
      .map((x) => x.slice(1)),
  }));
}

// ---- 2. 実の履歴 ----
try {
  assert.equal(findMobileOnlyApprovals(readApprovalDiff("f91c88395^", "f91c88395")).length, 1, "f91c88395（375 だけ）は止める");
  assert.deepEqual(findMobileOnlyApprovals(readApprovalDiff("b767d1c16^", "b767d1c16")), [], "b767d1c16（スマホと PC）は通す");
  assert.deepEqual(findMobileOnlyApprovals(readApprovalDiff("b05163307^", "b05163307")), [], "b05163307（375 と 1440）は通す");
  console.log("✅ 実の履歴: 375 だけの承認は止め、PC の画像つきは通す");
} catch (err) {
  if (err instanceof assert.AssertionError) throw err;
  skipOrFail(`実の履歴を読めない: ${String(err.message).split("\n")[0]}`);
}

// ---- 3. この PR の承認の記録 ----
const baseArg = process.argv.find((a) => a.startsWith("--base="));
if (baseArg) {
  let files = null;
  try {
    files = readApprovalDiff(git("merge-base", baseArg.slice(7), "HEAD").trim(), "HEAD");
  } catch (err) {
    skipOrFail(`差分を読めない: ${String(err.message).split("\n")[0]}`);
  }
  if (files) {
    const gaps = findMobileOnlyApprovals(files);
    for (const g of gaps) {
      failures += 1;
      console.error(
        `❌ ${g.path}: 画像（${g.images.join("・")}）を足したが PC の画像が無い。承認を頼むときはスマホと 1440 の両方を見せ、` +
          "1440 の画像（名前に 1440・1920・pc）を足すか、PC に関わらない決定なら「PC: 対象外（理由）」の行を足す",
      );
    }
    console.log(`この PR の承認の記録: ${files.length} 本、PC の画像の無い物 ${gaps.length} 本`);
  }
}

if (failures) process.exit(1);
console.log("verify-pc-approval-images: OK");

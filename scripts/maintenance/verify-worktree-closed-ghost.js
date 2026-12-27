#!/usr/bin/env node
/**
 * check-worktrees.js が閉じた PR の枝と抜け殻を分け、本当の未コミットの変更・データを持つ worktree は「触らない」に残すことを守る。
 *
 * 固定の入力で純関数だけを検証する。実リポジトリ・gh には依存しない。
 */

import assert from "node:assert/strict";
import { classify, isClosedByPr, isHollow } from "./check-worktrees.js";

const HEAD = "a".repeat(40);
const prs = [
  { headRefName: "fix/closed", headRefOid: HEAD, state: "CLOSED" },
  { headRefName: "fix/merged", headRefOid: HEAD, state: "MERGED" },
  { headRefName: "fix/reopened", headRefOid: HEAD, state: "CLOSED" },
  { headRefName: "fix/reopened", headRefOid: HEAD, state: "OPEN" },
];
const closedBy = (branch, tip = HEAD) => isClosedByPr({ branch, tip, prs });
assert.equal(closedBy("fix/closed"), true);
assert.equal(closedBy("fix/closed", "b".repeat(40)), false, "閉じた後にコミットを積んだ");
assert.equal(closedBy("fix/merged"), false);
assert.equal(closedBy("fix/reopened"), false, "開いた PR がある");
assert.equal(closedBy("fix/no-pr"), false);
assert.equal(isClosedByPr({ branch: "fix/closed", tip: HEAD, prs: null }), false);

const deleted = (n) => Array.from({ length: n }, (_, i) => ` D src/${i}.js`);
const hollow = (over) =>
  isHollow({
    missingDir: false,
    statusLines: deleted(96),
    trackedCount: 100,
    headKept: true,
    ...over,
  });
assert.equal(hollow({}), true);
assert.equal(hollow({ missingDir: true, statusLines: [], trackedCount: 0 }), true);
assert.equal(hollow({ statusLines: deleted(3) }), false, "数本の削除は本当の変更");
assert.equal(hollow({ statusLines: [] }), false);
assert.equal(hollow({ statusLines: [...deleted(96), "?? memo.md"] }), false);
assert.equal(hollow({ statusLines: [...deleted(96), " M src/a.js"] }), false);
assert.equal(
  hollow({ statusLines: deleted(96).map((l) => `D ${l.slice(2)}`) }),
  false,
  "ステージした削除は本当の変更",
);
assert.equal(hollow({ headKept: false }), false, "コミットを指す物が無くなる");

const base = { merged: false, dirtyCount: 0, precious: [] };
assert.equal(classify({ ...base, closed: true }), "closed");
assert.equal(classify({ ...base, closed: true, dirtyCount: 1 }), "blocked");
assert.equal(classify({ ...base, closed: true, precious: ["data/ml"] }), "blocked");
assert.equal(classify({ ...base, closed: true, inUse: true }), "locked");
const shell = { ...base, hollow: true, dirtyCount: 96 };
assert.equal(classify(shell), "ghost");
assert.equal(classify({ ...shell, precious: ["data/ml"] }), "blocked");
assert.equal(classify({ ...shell, ignoredOther: ["data/x.json"] }), "blocked");
assert.equal(classify({ ...shell, ignoredOther: null }), "blocked");
assert.equal(classify({ ...shell, locked: "claude session x" }), "locked");

console.log("OK: 閉じた PR と抜け殻の分類を検証");

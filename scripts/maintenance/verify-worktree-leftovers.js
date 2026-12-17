#!/usr/bin/env node
/**
 * check-worktrees が、作り直せる物の一覧に無い git 無視ファイルを抱えた worktree を「触らない」へ、
 * 他の worktree から node_modules を symlink で借りられている worktree を「使用中」へ回すことを守る。
 *
 * 背景: `git worktree remove` は --force なしでも無視ファイルを消し、symlink で貸した worktree を消すと
 * 借りている側の build・e2e が落ちる（ADR-0075 の 2026-12-18 の追記）。
 *
 * 一時に作った git repo と symlink で、判定の関数を実際に呼んで確かめる。
 */

import { execFileSync } from "node:child_process";
import {
  mkdirSync,
  mkdtempSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { classify } from "./check-worktrees.js";
import {
  findBorrowers,
  listIgnored,
  parseIgnoredEntries,
  unexpectedIgnored,
} from "./worktree-leftovers.js";

const failures = [];
let checked = 0;

function check(label, actual, expected) {
  checked += 1;
  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    failures.push(
      `${label}: 期待 ${JSON.stringify(expected)} / 実際 ${JSON.stringify(actual)}`,
    );
  }
}

const git = (cwd, ...args) =>
  execFileSync("git", args, { cwd, stdio: "ignore" });

const tmp = realpathSync(mkdtempSync(path.join(tmpdir(), "verify-leftovers-")));

function makeRepo(name) {
  const dir = path.join(tmp, name);
  mkdirSync(dir);
  git(dir, "init", "-q");
  writeFileSync(
    path.join(dir, ".gitignore"),
    "node_modules\ndist\nprivate.json\ndata-x/\n",
  );
  writeFileSync(path.join(dir, "a.txt"), "a\n");
  git(dir, "add", ".gitignore", "a.txt");
  git(
    dir,
    "-c",
    "user.email=t@example.com",
    "-c",
    "user.name=t",
    "commit",
    "-q",
    "-m",
    "init",
  );
  return dir;
}

try {
  // --- (a) 無視ファイル ---
  const clean = makeRepo("clean");
  mkdirSync(path.join(clean, "node_modules"));
  writeFileSync(path.join(clean, "node_modules", "x.js"), "x");
  mkdirSync(path.join(clean, "dist"));
  writeFileSync(path.join(clean, "dist", "y.js"), "y");
  check(
    "作り直せる物（node_modules・dist）だけなら一覧の外は無い",
    unexpectedIgnored(listIgnored(clean)),
    [],
  );

  const hasJson = makeRepo("has-json");
  mkdirSync(path.join(hasJson, "node_modules"));
  writeFileSync(path.join(hasJson, "private.json"), "{}");
  check(
    "再現: 非公開の json（git が無視）は一覧の外として見つかる",
    unexpectedIgnored(listIgnored(hasJson)),
    ["private.json"],
  );

  const hasData = makeRepo("has-data");
  mkdirSync(path.join(hasData, "data-x"));
  writeFileSync(path.join(hasData, "data-x", "a.csv"), "1");
  check(
    "無視されたディレクトリ（末尾の / を外す）も一覧の外として見つかる",
    unexpectedIgnored(listIgnored(hasData)),
    ["data-x"],
  );

  check("git の repo でなければ null（分からない）", listIgnored(path.join(tmp, "nowhere")), null);
  check(
    "porcelain の読み取り: 追跡外の ?? は無視ファイルに数えない",
    parseIgnoredEntries("?? new.txt\n!! node_modules/\n!! sub/deep/\n"),
    ["node_modules", "sub/deep"],
  );
  check("入れ子は一覧の外", unexpectedIgnored(["sub/node_modules"]), ["sub/node_modules"]);

  // --- (b) symlink で借りられている ---
  const lender = makeRepo("lender");
  mkdirSync(path.join(lender, "node_modules"));
  const borrower = makeRepo("borrower");
  symlinkSync(path.join(lender, "node_modules"), path.join(borrower, "node_modules"));
  const bystander = makeRepo("bystander");
  mkdirSync(path.join(bystander, "node_modules"));
  const dangling = makeRepo("dangling");
  symlinkSync(path.join(tmp, "gone"), path.join(dangling, "node_modules"));

  check(
    "再現: node_modules を symlink で借りている worktree が見つかる",
    findBorrowers(lender, [lender, borrower, bystander, dangling]),
    [borrower],
  );
  check(
    "借りられていない worktree は空",
    findBorrowers(bystander, [lender, borrower, bystander, dangling]),
    [],
  );
  check("借りている側（リンクを持つ側）は借りられていない", findBorrowers(borrower, [lender, borrower]), []);
  check("リンク先が無い symlink は借りていない", findBorrowers(lender, [dangling]), []);

  // --- 分類 ---
  const base = {
    merged: true,
    dirtyCount: 0,
    precious: [],
    locked: null,
  };
  check("条件を満たせば片付けてよい", classify({ ...base, ignoredOther: [], borrowedBy: [] }), "removable");
  check(
    "一覧の外の無視ファイルがあれば触らない",
    classify({ ...base, ignoredOther: ["private.json"], borrowedBy: [] }),
    "blocked",
  );
  check(
    "無視ファイルを読めなければ触らない",
    classify({ ...base, ignoredOther: null, borrowedBy: [] }),
    "blocked",
  );
  check(
    "借りられていれば使用中",
    classify({ ...base, ignoredOther: [], borrowedBy: ["/x/b"] }),
    "locked",
  );
  check(
    "借りられていて無視ファイルもあれば使用中を先にする",
    classify({ ...base, ignoredOther: ["private.json"], borrowedBy: ["/x/b"] }),
    "locked",
  );
  check("引数を渡さない呼び出しは従来どおり", classify(base), "removable");
} finally {
  rmSync(tmp, { recursive: true, force: true });
}

if (failures.length > 0) {
  console.error(`verify-worktree-leftovers: ${failures.length} 件失敗`);
  for (const f of failures) console.error(`  - ${f}`);
  process.exit(1);
}
console.log(`verify-worktree-leftovers: ${checked} 件OK`);

#!/usr/bin/env node
/**
 * check-worktrees が、作り直せる物の一覧に無い git 無視ファイルを抱えた worktree を「触らない」へ、
 * 他の worktree から node_modules を symlink で借りられている worktree を「使用中」へ回す判定を守る。
 *
 * 背景: `git worktree remove` は --force なしでも無視ファイルを消し、symlink で貸した worktree を消すと
 * 借りている側の build・e2e が落ちる（ADR-0075 の 2026-12-18 の追記）。
 *
 * 外から渡す値（git status の出力の文字列・symlink の行き先の一覧）だけで決まる純関数を、作り物の入力で呼ぶ。
 */

import { classify } from "./check-worktrees.js";
import {
  findBorrowers,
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

const ignoredOf = (status) => unexpectedIgnored(parseIgnoredEntries(status));

// --- (a) 無視ファイル ---
check(
  "作り直せる物（node_modules・dist・test-results）だけなら一覧の外は無い",
  ignoredOf("!! node_modules/\n!! dist/\n!! test-results/\n"),
  [],
);
check(
  "再現: 非公開の json（git が無視）は一覧の外として見つかる",
  ignoredOf("!! node_modules/\n!! private.json\n"),
  ["private.json"],
);
check(
  "無視されたディレクトリ（末尾の / を外す）も一覧の外として見つかる",
  ignoredOf("!! data-x/\n"),
  ["data-x"],
);
check(
  "symlink の node_modules（末尾の / なし）も一覧の中",
  ignoredOf("!! node_modules\n"),
  [],
);
check(
  "追跡外の ?? と変更の行は無視ファイルに数えない",
  parseIgnoredEntries("?? new.txt\n M a.txt\n!! node_modules/\n!! sub/deep/\n"),
  ["node_modules", "sub/deep"],
);
check("入れ子は一覧の外", ignoredOf("!! sub/node_modules/\n"), [
  "sub/node_modules",
]);
check("出力が空なら無視ファイルなし", parseIgnoredEntries(""), []);

// --- (b) symlink で借りられている ---
const LENDER = "/repo/wt/lender";
const links = {
  [LENDER]: [],
  "/repo/wt/borrower": [`${LENDER}/node_modules`],
  "/repo/wt/bystander": ["/elsewhere/node_modules"],
  "/repo/wt/lookalike": ["/repo/wt/lender-2/node_modules"],
  "/repo/wt/no-links": [],
};
check(
  "再現: node_modules を symlink で借りている worktree が見つかる",
  findBorrowers(LENDER, links),
  ["/repo/wt/borrower"],
);
check(
  "借りられていない worktree は空",
  findBorrowers("/repo/wt/bystander", links),
  [],
);
check(
  "名前が前方一致するだけの別の worktree への link は借りに数えない",
  findBorrowers(LENDER, { "/repo/wt/lookalike": links["/repo/wt/lookalike"] }),
  [],
);
check(
  "自分自身への link は借りに数えない",
  findBorrowers(LENDER, { [LENDER]: [`${LENDER}/node_modules`] }),
  [],
);
check("借りている側（リンクを持つ側）は借りられていない", findBorrowers("/repo/wt/borrower", links), []);

// --- 分類 ---
const base = { merged: true, dirtyCount: 0, precious: [], locked: null };
check(
  "条件を満たせば片付けてよい",
  classify({ ...base, ignoredOther: [], borrowedBy: [] }),
  "removable",
);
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

if (failures.length > 0) {
  console.error(`verify-worktree-leftovers: ${failures.length} 件失敗`);
  for (const f of failures) console.error(`  - ${f}`);
  process.exit(1);
}
console.log(`verify-worktree-leftovers: ${checked} 件OK`);

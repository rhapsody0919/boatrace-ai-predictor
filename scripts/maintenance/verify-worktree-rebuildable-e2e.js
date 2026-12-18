#!/usr/bin/env node
/**
 * check-worktrees の「作り直せる物の一覧」に e2e-results.json と e2e/recordings が入り、
 * この2つだけが無視されている worktree は「片付けてよい」に入り、設定やセッションの状態は入らないことを守る。
 *
 * 背景: 一覧に無いため、実機で「片付けてよい」が 0 本になった（ADR-0075 の 2026-12-18 の追記、窓口の判断）。
 * 外から渡す値（git status の出力の文字列）だけで決まる純関数を、作り物の入力で呼ぶ。
 */

import { classify } from "./check-worktrees.js";
import { parseIgnoredEntries, unexpectedIgnored } from "./worktree-leftovers.js";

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
const kindOf = (status) =>
  classify({
    merged: true,
    dirtyCount: 0,
    precious: [],
    locked: null,
    ignoredOther: ignoredOf(status),
    borrowedBy: [],
  });

const E2E_ONLY = "!! e2e-results.json\n!! e2e/recordings/\n!! node_modules/\n";

check("e2e の結果と録画（と node_modules）だけなら一覧の外は無い", ignoredOf(E2E_ONLY), []);
check("e2e の結果と録画だけの worktree は片付けてよい", kindOf(E2E_ONLY), "removable");
check("e2e-results.json だけでも片付けてよい", kindOf("!! e2e-results.json\n"), "removable");
check("e2e/recordings だけでも片付けてよい", kindOf("!! e2e/recordings/\n"), "removable");
check(
  "設定（.claude/settings.local.json）があれば触らない",
  kindOf(`${E2E_ONLY}!! .claude/settings.local.json\n`),
  "blocked",
);
check(
  "セッションの状態（.claude/session-state）があれば触らない",
  kindOf(`${E2E_ONLY}!! .claude/session-state/\n`),
  "blocked",
);
check(
  "e2e の下の別の無視ファイルは一覧の外",
  ignoredOf("!! e2e/recordings/\n!! e2e/private.json\n"),
  ["e2e/private.json"],
);
check(
  "名前が似ているだけの物は一覧の外",
  ignoredOf("!! e2e-results.json.bak\n!! e2e/recordings-old/\n"),
  ["e2e-results.json.bak", "e2e/recordings-old"],
);

if (failures.length > 0) {
  console.error(`verify-worktree-rebuildable-e2e: ${failures.length} 件失敗`);
  for (const f of failures) console.error(`  - ${f}`);
  process.exit(1);
}
console.log(`verify-worktree-rebuildable-e2e: ${checked} 件OK`);

#!/usr/bin/env node
/**
 * verify-owner-approval.js - 質問カードのオーナーの答えを会話記録から読み出す道具（scripts/lib/ownerApprovalFind.js、
 * scripts/maintenance/owner-approval.js）の振る舞い。合成の jsonl で、答えの行だけを拾い、PR・session・since で絞り、
 * 条件なしと壊れた行を黙って通さないことを確かめる。
 */
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { filterRows, mentionsPr, parseApprovalRows } from "../lib/ownerApprovalFind.js";
import { main } from "./owner-approval.js";

const row = (o) =>
  JSON.stringify({
    type: "user",
    uuid: o.uuid,
    sessionId: o.session,
    timestamp: o.at,
    cwd: "/w",
    gitBranch: "b",
    isSidechain: o.side === true,
    toolUseResult: { questions: [], answers: o.answers },
  });
const jsonl = [
  row({ uuid: "u1", session: "s1", at: "2026-12-13T01:00:00Z", answers: { "PR #4883 を入れてよいか": "はい" } }),
  row({ uuid: "u2", session: "s2", at: "2026-12-14T01:00:00Z", answers: { "PR #48830 は?": ["はい", "後で"] } }),
  row({ uuid: "u3", session: "s1", at: "2026-12-14T02:00:00Z", side: true, answers: { "https://github.com/x/y/pull/4883": "可" } }),
  JSON.stringify({ type: "user", uuid: "u4", message: { content: "answers という語を含む普通の発言" } }),
  '{"壊れた行 "answers"',
].join("\n");

const { rows, malformed } = parseApprovalRows(jsonl);
assert.deepEqual(rows.map((r) => r.uuid), ["u1", "u2", "u3"], "答えの行だけを拾う（普通の発言は拾わない）");
assert.equal(malformed, 1, "壊れた行は数えて返す");
assert.equal(rows[1].qa[0].answer, "はい、後で", "複数選択は連ねる");
assert.equal(rows[2].sidechain, true);

assert.ok(mentionsPr("#4883", 4883) && mentionsPr("/pull/4883", 4883) && mentionsPr("PR 4883", 4883));
assert.ok(!mentionsPr("#48830", 4883), "数字が続く別の番号は当てない");
assert.deepEqual(filterRows(rows, { pr: 4883 }).map((r) => r.uuid), ["u1", "u3"]);
assert.deepEqual(filterRows(rows, { session: "s1", since: "2026-12-14" }).map((r) => r.uuid), ["u3"]);
assert.throws(() => filterRows(rows, {}), /どれかが要る/, "条件なしは全件を出さない");
assert.throws(() => filterRows(rows, { since: "きのう" }), /日付/);

const dir = mkdtempSync(path.join(tmpdir(), "owner-approval-"));
try {
  mkdirSync(path.join(dir, "proj"));
  writeFileSync(path.join(dir, "proj", "s.jsonl"), jsonl);
  const out = main(["find", "--pr", "4883", "--dir", dir]);
  assert.match(out, /uuid=u1/);
  assert.match(out, /サブエージェント内の答え/);
  assert.match(out, /読めない行が 1 行/);
  assert.match(main(["find", "--pr", "1", "--dir", dir]), /見つからない/);
  assert.throws(() => main(["find", "--dir", dir]), /どれかが要る/);
} finally {
  rmSync(dir, { recursive: true, force: true });
}
console.log("ok verify-owner-approval");

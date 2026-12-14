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

// 実の会話記録の形（2026-12-14 の窓口の会話）の合成。手で打った文は origin.kind が human。それ以外は人の文ではない
const user = (o) =>
  JSON.stringify({ type: "user", uuid: o.uuid, sessionId: "w1", timestamp: o.at ?? "2026-12-14T09:00:00Z", cwd: "/w", gitBranch: "b", userType: "external", ...o.extra, message: { role: "user", content: o.content } });
const typedText = "#4898 の TrendChart の右端の札を GitHub でマージし、235 と 236 をこの順に本番に適用してよい";
const typedJsonl = [
  user({ uuid: "h1", content: [{ type: "image" }, { type: "text", text: `<system-reminder>\nLinked sessions: #4898 の状態\n</system-reminder>` }, { type: "text", text: typedText }], extra: { origin: { kind: "human" } } }),
  user({ uuid: "h2", content: "[#4898 · refactor: 推移の図](https://github.com/x/y/pull/4898)", extra: { origin: { kind: "human" } } }),
  user({ uuid: "x1", content: `<system-reminder>\n#4898 のセッション\n</system-reminder>` }),
  user({ uuid: "x2", content: [{ type: "tool_result", content: "#4898 マージしてよい" }], extra: { sourceToolAssistantUUID: "a", toolUseResult: { stdout: "#4898" } } }),
  user({ uuid: "x3", content: "#4898 を入れてよい（他セッションの転送）", extra: { isMeta: true, origin: { kind: "peer", from: "local_x" } } }),
  user({ uuid: "x4", content: "#4898 の要約", extra: { isCompactSummary: true } }),
  user({ uuid: "x5", content: "<task-notification>#4898</task-notification>", extra: { origin: { kind: "task-notification" } } }),
  user({ uuid: "x6", content: "#4898 サブエージェントの文", extra: { isSidechain: true, origin: { kind: "human" } } }),
].join("\n");
const typed = parseApprovalRows(typedJsonl).rows;
assert.deepEqual(typed.map((r) => r.uuid), ["h1", "h2"], "手で打った文（origin.kind=human・本人の側）だけを拾う。tool_result・system-reminder・他セッションの転送・要約・通知・サブエージェント内は拾わない");
assert.equal(typed[0].kind, "typed");
assert.equal(typed[0].qa[0].answer, typedText, "system-reminder の部分は除き、打った文だけ");
assert.deepEqual(filterRows(typed, { pr: 4898 }).map((r) => r.uuid), ["h1", "h2"]);

const { rows, malformed } = parseApprovalRows(jsonl);
assert.equal(rows[0].kind, "card");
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

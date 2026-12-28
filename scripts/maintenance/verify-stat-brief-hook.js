#!/usr/bin/env node
/**
 * .claude/hooks/guard-stat-brief.sh（段の決まりの無い統計の依頼を止める）の振る舞いを守る。
 *
 * 壊れると、決まりを知らない作り手が過去の事実まで「言えない」と切る失敗が戻るか、関係の無い依頼まで止まる。
 * 偽の入力でフックを動かし、settings.json がサブエージェントとセッションの起動の両方に掛けていることも確かめる。
 */
import { spawnSync } from "node:child_process";
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../..",
);
const HOOK = path.join(ROOT, ".claude/hooks/guard-stat-brief.sh");
const RULE = "検証の結論の段";
const failures = [];
let checked = 0;
function check(label, ok) {
  checked += 1;
  if (!ok) failures.push(label);
}

// 本番と同じく直に起動する（実行権が無いと、フックは黙って素通しになる）
function run(input, env = process.env) {
  const r = spawnSync(HOOK, [], { input, encoding: "utf8", env });
  if (r.status !== 0) return "error";
  if (r.stdout.trim() === "") return "allow";
  const out = JSON.parse(r.stdout).hookSpecificOutput;
  check("hookEventName がある", out.hookEventName === "PreToolUse");
  check(
    "止める理由に、足す1行がある",
    out.permissionDecisionReason.includes(RULE),
  );
  return out.permissionDecision;
}
const ask = (prompt, extra = {}) =>
  run(JSON.stringify({ tool_name: "Agent", tool_input: { prompt, ...extra } }));

const cases = [
  ["通説の依頼は止める", ["通説をサイトに載せる案を作る"], "deny"],
  [
    "統計の依頼は止める",
    ["チルトの統計を見直す", { subagent_type: "general-purpose" }],
    "deny",
  ],
  ["セオリーの依頼は止める", ["セオリーのカードを直す"], "deny"],
  ["検定の依頼は止める", ["差を検定する"], "deny"],
  [
    "背景の欄だけにあっても止める",
    ["続きをやる", { background: "通説の検証" }],
    "deny",
  ],
  [
    "注記の決まり文句だけなら通す",
    ["投稿の題を選ぶ。統計の注記は入れない"],
    "allow",
  ],
  [
    "注記の決まり文句があっても判断の依頼は止める",
    ["統計の注記は入れない。統計を見直す"],
    "deny",
  ],
  [
    "新しいセッションの依頼も止める",
    ["有意差を確かめる", { context: "fresh" }],
    "deny",
  ],
  ["決まりが入っていれば通す", [`通説を検定する。「${RULE}」に従う`], "allow"],
  [
    "data-scientist は通す",
    ["統計を見直す", { subagent_type: "data-scientist" }],
    "allow",
  ],
  [
    "会話を引き継ぐ fork は通す",
    ["統計を見直す", { subagent_type: "fork" }],
    "allow",
  ],
  ["引き継ぐセッションは通す", ["統計を見直す", { context: "fork" }], "allow"],
  ["関係の無い依頼は通す", ["ヘッダーのロゴの大きさを直す"], "allow"],
  ["依頼の文が無ければ通す", [undefined], "allow"],
];
for (const [label, args, want] of cases) check(label, ask(...args) === want);
check("読めない入力は通す", run("not json") === "allow");
const bin = mkdtempSync(path.join(tmpdir(), "stat-brief-"));
for (const cmd of ["bash", "cat"])
  symlinkSync(
    spawnSync("which", [cmd], { encoding: "utf8" }).stdout.trim(),
    path.join(bin, cmd),
  );
check(
  "jq が無ければ通す",
  run('{"tool_input":{"prompt":"統計"}}', { PATH: bin }) === "allow",
);
rmSync(bin, { recursive: true });

const settings = JSON.parse(
  readFileSync(path.join(ROOT, ".claude/settings.json"), "utf8"),
);
const entry = settings.hooks.PreToolUse.find((e) =>
  e.hooks.some((h) => h.command.includes("guard-stat-brief.sh")),
);
const file = entry?.hooks[0].command
  .replaceAll('"', "")
  .replace("$CLAUDE_PROJECT_DIR", ROOT);
check("設定のパスにフックがある", Boolean(file) && existsSync(file));
for (const tool of [
  "Agent",
  "Task",
  "mcp__ccd_session__start_session",
  "mcp__ccd_session__spawn_task",
])
  check(
    `${tool} の起動に掛かる`,
    Boolean(entry) && new RegExp(`^(?:${entry.matcher})$`).test(tool),
  );

if (failures.length > 0) {
  for (const f of failures) console.error(`❌ ${f}`);
  process.exit(1);
}
console.log(`✅ ${checked} 件`);

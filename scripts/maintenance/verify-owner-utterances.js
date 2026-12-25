// 週1回の知見の集約の入力が、オーナー本人の言葉を3つの形とも拾い、許した置き場の外へは書かないこと
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { isUnder, readRows, selectRows } from "./owner-utterances.js";

const dir = mkdtempSync(path.join(os.tmpdir(), "owner-utterances-"));
try {
  const human = { kind: "human" };
  const at = "2026-12-25T01:00:00.000Z";
  const lines = [
    { type: "user", origin: human, message: { content: "進めてよい" } },
    // 作業中に送った文は別の形で残る。落とすと指摘の多くが消える
    { type: "attachment", attachment: { type: "queued_command", origin: human, prompt: "意味わからん" } },
    { type: "user", toolUseResult: { answers: { "どちらにする？": "A" } }, message: { content: [] } },
    // 本人でない物
    { type: "user", origin: { kind: "task-notification" }, message: { content: '{"kind":"human"}' } },
    { type: "attachment", attachment: { type: "queued_command", origin: { kind: "peer" }, prompt: "他のセッション" } },
    { type: "user", isSidechain: true, origin: human, message: { content: "サブエージェント" } },
  ].map((o) => JSON.stringify({ timestamp: at, ...o }));
  const file = path.join(dir, "a.jsonl");
  writeFileSync(file, [...lines, '{"origin":{"kind":"human"'].join("\n"));
  // 読み込みの区切りが行・文字の途中に来ても同じ結果になる
  for (const size of [7, 64, 4 << 20]) {
    const { rows, malformed } = await readRows(file, size);
    assert.deepEqual(rows.map((r) => r.qa[0].answer), ["進めてよい", "意味わからん", "A"], `区切り ${size}`);
    assert.equal(malformed, 1, "読めない行は数える");
  }

  const row = (timestamp, answer) => ({ timestamp, qa: [{ question: "", answer }] });
  const got = selectRows(
    [row("2026-12-25T03:00:00.000Z", "b"), row("2026-12-24T15:00:00.000Z", "a"), row("2026-12-24T14:59:59.000Z", "前の日"), row("2026-12-25T03:00:00.000Z", "b")],
    "2026-12-25",
  );
  assert.deepEqual(got.map((r) => r.qa[0].answer), ["a", "b"], "JST の日付で区切り、時刻の順、写しは1回");

  const [ok, repo] = [path.join(dir, "private"), path.join(dir, "repo")];
  mkdirSync(ok);
  mkdirSync(repo);
  symlinkSync(repo, path.join(ok, "link"));
  assert.equal(isUnder(path.join(ok, "knowledge/x.md"), ok), true);
  assert.equal(isUnder(path.join(repo, "x.md"), ok), false);
  assert.equal(isUnder(path.join(ok, "../repo/x.md"), ok), false);
  assert.equal(isUnder(path.join(ok, "link/x.md"), ok), false, "symlink で外へ出るのも止める");
} finally {
  rmSync(dir, { recursive: true, force: true });
}
console.log("verify-owner-utterances: ok");

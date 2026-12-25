// 週1回の知見の集約の入力が、オーナー本人の言葉を3つの形とも拾い、許した置き場の外へは書かないこと
import assert from "node:assert/strict";
import { isUnder, readRows, selectRows } from "./owner-utterances.js";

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
const record = Buffer.from([...lines, '{"origin":{"kind":"human"'].join("\n"));
const split = (buf, size) => Array.from({ length: Math.ceil(buf.length / size) }, (_, i) => buf.subarray(i * size, (i + 1) * size));
// 読み込みの区切りが行・文字の途中に来ても同じ結果になる
for (const size of [7, 64, record.length]) {
  const { rows, malformed } = await readRows(split(record, size));
  assert.deepEqual(rows.map((r) => r.qa[0].answer), ["進めてよい", "意味わからん", "A"], `区切り ${size}`);
  assert.equal(malformed, 1, "読めない行は数える");
}

const row = (timestamp, answer) => ({ timestamp, qa: [{ question: "", answer }] });
const got = selectRows(
  [row("2026-12-25T03:00:00.000Z", "b"), row("2026-12-24T15:00:00.000Z", "a"), row("2026-12-24T14:59:59.000Z", "前の日"), row("2026-12-25T03:00:00.000Z", "b")],
  "2026-12-25",
);
assert.deepEqual(got.map((r) => r.qa[0].answer), ["a", "b"], "JST の日付で区切り、時刻の順、写しは1回");

// 実物の代わりの置き場。/p/link は /repo への symlink、ほかの下はまだ無い
const places = { "/": "/", "/p": "/p", "/repo": "/repo", "/p/link": "/repo" };
const disk = { exists: (p) => p in places, real: (p) => places[p] };
assert.equal(isUnder("/p/knowledge/x.md", "/p", disk), true);
assert.equal(isUnder("/p", "/p", disk), false, "置き場そのものはファイルでない");
assert.equal(isUnder("/repo/x.md", "/p", disk), false);
assert.equal(isUnder("/p/../repo/x.md", "/p", disk), false);
assert.equal(isUnder("/p/link/x.md", "/p", disk), false, "symlink で外へ出るのも止める");
console.log("verify-owner-utterances: ok");

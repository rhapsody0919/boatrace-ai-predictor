// コメント順位（AI）の原文の書き手（scripts/lib/commentRankRawWriter.js）が、既存の版を1000行を超えても読み、挿入と戻りだけを送り、失敗を throw することを守る。
// DB に接続しない（PostgREST の形を真似た偽の client）。文は架空。設計 docs/design/comment-ashi-rank/db-draft.md の段1。
import { test } from "node:test";
import assert from "node:assert/strict";
import { writeRawRows } from "../lib/commentRankRawWriter.js";
import { sha256Hex } from "../lib/commentRankRaw.js";

/** 版の表を持つ偽の client。読みは range で切る（PostgREST の max rows 1000 と同じ） */
function fakeClient(table, { readError = null, updateRows = 1 } = {}) {
  const calls = [];
  const from = () => {
    const q = { eq: [], in: [], from: 0, to: 999 };
    const run = () => {
      if (readError) return { data: null, error: { message: readError } };
      const hit = table.filter((r) => q.eq.every(([c, v]) => r[c] === v) && q.in.every(([c, vs]) => vs.includes(r[c])));
      return { data: hit.slice(q.from, Math.min(q.to, q.from + 999) + 1), error: null };
    };
    const self = {
      select: () => self,
      range: (a, b) => ((q.from = a), (q.to = b), self),
      eq: (c, v) => (q.eq.push([c, v]), self),
      in: (c, v) => (q.in.push([c, v]), self),
      order: () => self,
      then: (ok, ng) => Promise.resolve(run()).then(ok, ng),
      upsert: (rows, opts) => (calls.push({ op: "upsert", rows, opts }), Promise.resolve({ error: null })),
      update: (patch) => ({ match: (key) => ({ select: () => (calls.push({ op: "update", patch, key }), Promise.resolve({ data: Array(updateRows).fill({}), error: null })) }) }),
    };
    return self;
  };
  return { from, calls };
}

const k = { venue_code: 10, racer_id: 3001, comment_date: "2026-12-13" };
const url = "https://www.boatrace-mikuni.jp/modules/yosou/group-syussou.php?day=20261214&race=1&if=1";
const row = (t, extra = {}) => ({ ...k, text_sha256: sha256Hex(t), comment_text: t, source_url: url, ...extra });
const ver = (t, at, extra = {}) => ({ ...k, text_sha256: sha256Hex(t), became_latest_at: at, ...extra });

test("新しい文は ignore-duplicates の挿入、時刻の列は送らない", async () => {
  const c = fakeClient([]);
  assert.deepEqual(await writeRawRows(c, [row("架空A")]), { inserted: 1, returned: 0 });
  const up = c.calls[0];
  assert.deepEqual(up.opts, { onConflict: "venue_code,racer_id,comment_date,text_sha256", ignoreDuplicates: true });
  assert.deepEqual(Object.keys(up.rows[0]).sort(), ["comment_date", "comment_text", "racer_id", "source_url", "text_sha256", "venue_code"]);
});

test("戻り（A→B→A）は主キーの UPDATE で became_latest_at だけ、最新と同じは送らない", async () => {
  const c = fakeClient([ver("A", "2026-12-13T21:00:00Z"), ver("B", "2026-12-13T22:00:00Z")]);
  const at = new Date("2026-12-14T05:41:00Z");
  assert.deepEqual(await writeRawRows(c, [row("A")], { now: () => at }), { inserted: 0, returned: 1 });
  assert.deepEqual(c.calls, [{ op: "update", patch: { became_latest_at: at.toISOString() }, key: { ...k, text_sha256: sha256Hex("A") } }]);
  const same = fakeClient([ver("A", "2026-12-13T21:00:00Z"), ver("B", "2026-12-13T22:00:00Z")]);
  assert.deepEqual(await writeRawRows(same, [row("B")]), { inserted: 0, returned: 0 });
  assert.equal(same.calls.length, 0);
});

test("既存の版が1000行を超えても、最新の版を読み落とさない", async () => {
  // 1,200人ぶんの版（鍵ごとに1件）の後ろに、戻りの判定に要る版を置く
  const many = Array.from({ length: 1200 }, (_, i) => ver(`x${i}`, "2026-12-13T21:00:00Z", { racer_id: 5000 + i }));
  const c = fakeClient([...many, ver("A", "2026-12-13T21:00:00Z"), ver("B", "2026-12-13T22:00:00Z")]);
  const rows = [row("A"), ...many.slice(0, 1200).map((m, i) => row(`x${i}`, { racer_id: m.racer_id }))];
  assert.deepEqual(await writeRawRows(c, rows), { inserted: 0, returned: 1 });
});

test("読みの失敗・更新が1行でないときは throw", async () => {
  await assert.rejects(writeRawRows(fakeClient([], { readError: "boom" }), [row("A")]), /全行を書かない/);
  const c = fakeClient([ver("A", "2026-12-13T21:00:00Z"), ver("B", "2026-12-13T22:00:00Z")], { updateRows: 0 });
  await assert.rejects(writeRawRows(c, [row("A")]), /1行のはず/);
});

test("行が無ければ DB に触れない", async () => {
  const c = fakeClient([], { readError: "呼ばない" });
  assert.deepEqual(await writeRawRows(c, []), { inserted: 0, returned: 0 });
});

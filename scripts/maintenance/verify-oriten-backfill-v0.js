// オリジナル展示の過去分（段1）の V0（scripts/lib/boatcast/oritenBackfillV0.js と、ジョブの shadow の道）が、設計 oriten-backfill.md §6 どおりに数え、どのデータの表にも書かないことを守る
// - shadow はどの書き込み（台帳・kb_archive_extra・off）も呼ばない。窓の外・今夜を止めた夜・V0 を終えた後は1件も取らない
// - (a) 保存済みの content_hash と取り直しのハッシュを比べ、一致・不一致・403・版違いを分けて数える。300 件に届くまで合否を出さない
// - (a) を終えたら (b) kb の期間の抜き取り（月に2日・会場ごとに1レース）へ。日ごと・会場ごとの 200 の数と unrecognized を数える
// - 429 は今夜を止め、その日の途中の数は戻す（二重に数えない）
// - 純関数: pickSpread は端から端まで均等、kbSampleDates は 2024-03-11〜2025-12-02 の 11日・25日
// 外部接続なし（取得・DB は差し替え）
import { test } from "node:test";
import assert from "node:assert/strict";
import { runOritenBackfill } from "../lib/boatcast/oritenBackfillJob.js";
import { V0_POLICY, kbSampleDates, pickSpread, v0Verdict } from "../lib/boatcast/oritenBackfillV0.js";
import { computeOritenHash } from "../lib/boatcast/oritenRows.js";
import { parseOritenText } from "../lib/boatcast/oritenParser.js";
import { THREE } from "./verifyData/oriten-backfill-fixtures.js";

const NIGHT = new Date("2026-11-29T15:00:00Z"); // JST 11/30 00:00、前日は 11/29
const HASH = computeOritenHash(parseOritenText(THREE));
const VERSION = parseOritenText(THREE).parserVersion;

function harness({ stored = {}, targets = {}, status = () => 200, cursor = {}, now = NIGHT } = {}) {
  const calls = { urls: [], writes: 0 };
  const write = async () => void (calls.writes += 1);
  const io = {
    listStoredOriten: async (_c, date) => stored[date] ?? [],
    listTargets: async (_c, date) => ({ targets: (targets[date] ?? []).map((raceId) => ({ raceId, prev: null })), raceCount: 1 }),
    countTriedSince: async () => 0,
    listRetries: async () => [],
    hasMetaColumns: async () => true,
    upsertProgress: write,
    writeKbExtra: write,
    setModeOff: write,
  };
  const politeFetch = async (url) => {
    calls.urls.push(url);
    const s = url.includes("20250614_12_01") || url.includes("20240311_24_01") ? 200 : status(url);
    return { status: s, text: async () => THREE, headers: { get: () => null } };
  };
  const ctx = { mode: "shadow", now: () => now, politeFetch, client: {}, state: { cursor }, shouldStop: () => false };
  return { run: () => runOritenBackfill(ctx, { io, pacer: { wait: async () => {} }, canary: async () => ({ ok: true }) }), calls };
}

const row = (raceId, hash = HASH, version = VERSION) => ({ race_id: raceId, content_hash: hash, parser_version: version });

test("純関数", () => {
  assert.deepEqual(pickSpread([1, 2, 3, 4, 5, 6, 7, 8, 9], 3), [1, 5, 9]);
  assert.deepEqual(pickSpread([1, 2], 5), [1, 2]);
  const dates = kbSampleDates();
  assert.equal(dates[0], "2024-03-11");
  assert.equal(dates.at(-1), "2025-11-25");
  assert.ok(dates.every((d) => /-(11|25)$/.test(d)));
  assert.equal(v0Verdict({ compared: 10, match: 10 }).pass, null);
  assert.equal(v0Verdict({ compared: 300, match: 297 }).pass, true);
  assert.equal(v0Verdict({ compared: 300, match: 290 }).pass, false);
});

test("(a) 比べて数え、書かない。保存の無い日を越えて (b) へ進む", async () => {
  const stored = {
    "2026-09-21": [row("2026-09-21-24-01"), row("2026-09-21-24-02", "x".repeat(64)), row("2026-09-21-24-03", HASH, "old"), row("2026-09-21-24-04")],
  };
  const h = harness({ stored, status: (u) => (u.endsWith("_24_04.txt") ? 403 : 200) });
  const res = await h.run();
  const a = res.cursor.v0.a;
  assert.deepEqual([a.compared, a.match, a.mismatch, a.otherVersion, a.missing], [2, 1, 1, 1, 1]);
  assert.deepEqual(a.mismatches, ["2026-09-21-24-02"]);
  assert.equal(h.calls.writes, 0, "shadow はどの表にも書かない");
  assert.equal(res.cursor.v0.phase, "done", "前日までの保存の日を終えたら (b) へ進み、対象の無い (b) も終える");
});

test("(b) 会場ごとに1レース、日ごと・会場ごとに数える", async () => {
  const targets = { "2024-03-11": ["2024-03-11-24-01", "2024-03-11-24-02", "2024-03-11-23-01"] };
  const h = harness({ targets, cursor: { v0: { phase: "b", kbIndex: 0 } }, status: (u) => (u.includes("_23_") ? 403 : 200) });
  const res = await h.run();
  const b = res.cursor.v0.b;
  assert.deepEqual(b.dates["2024-03-11"], { targets: 2, ok: 1 });
  assert.deepEqual(b.venues["23"], { targets: 1, ok: 0 });
  assert.equal(h.calls.urls.filter((u) => u.includes("20240311_24_02")).length, 0, "会場ごとに1レースだけ");
  assert.equal(res.cursor.v0.phase, "done");
  assert.equal(h.calls.writes, 0);
});

test("429 は今夜を止め、その日の途中の数を戻す", async () => {
  const stored = { "2026-09-21": [row("2026-09-21-24-01"), row("2026-09-21-24-02")] };
  const h = harness({ stored, status: (u) => (u.endsWith("_24_02.txt") ? 429 : 200) });
  const res = await h.run();
  assert.equal(res.cursor.stoppedNight, "2026-11-29");
  assert.equal(res.cursor.v0.a.compared, 0);
  assert.equal(res.cursor.v0.date, "2026-09-21", "同じ日を次に数え直す");
});

test("V0 を終えたら取らない", async () => {
  const h = harness({ cursor: { v0: { phase: "done" } } });
  const res = await h.run();
  assert.equal(h.calls.urls.length, 0);
  assert.equal(res.report.skipped, "v0_done");
  assert.equal(V0_POLICY.target, 300);
});

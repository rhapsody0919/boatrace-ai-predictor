// 出走表の取り直し（段4）のジョブ（scripts/lib/racelistBackfill/job.js）が、窓・上限・止め方・書き方を設計 weather-racelist-backfill.md §3〜§6 どおりに守ることを守る
// - 窓の外（00:55・03:00・23:00）・今夜を止めた夜・今夜の上限のときは1件も取らない。01:00 と 02:55 は取る
// - 200 は欠けた列だけを、全行が同じ列の1回の upsert で書いて台帳 done。欠けが無ければ書かずに done。日の対象が尽きたら前の日へ、2025-12-03 より前で終える
// - 欠けがページから埋まらないは retry（書かない）、続けて24件で off
// - 403（パスのブレーカーの BreakerOpenError）は off、ホストのブレーカー・429 は今夜を止める、5xx は error で3回目に off
// - 既存の行が読めなければ書かない（throw）
// - shadow は V0: 本体の行と比べて cursor.v0 に数え、どの表にも書かない
// - 1起動は始めから240秒を過ぎたら新しい1件を始めない
// - 台帳が retry のレースは書かない。書き込みの失敗は throw して台帳を進めない。保存済みの L数は読んで残す
// - live は V0 に通った列だけを書く（ADR-0101 の追記 2026-12-09）ので、live の場面は通った V0 の数を cursor に置く
// 外部接続なし（取得・DB は差し替え）
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { runRacelistBackfill } from "../lib/racelistBackfill/job.js";
import { listExisting, writeFill } from "../lib/racelistBackfill/io.js";
import { BreakerOpenError } from "../lib/scrapeJobs/circuitBreaker.js";

const FULL = fs.readFileSync(new URL("../lib/__fixtures__/raceInfo/racelist-2026-06-19-02-04-l1.html", import.meta.url), "utf8");
const NIGHT = new Date("2026-12-09T16:00:00Z"); // JST 12/10 01:00
const PATH_KEY = "host:boatrace.jp/owpc/pc/race/racelist";
const GAP = (raceId) => Array.from({ length: 6 }, (_, i) => ({ race_id: raceId, boat_number: i + 1, weight_kg: null, branch: null, f_count: null, l_count: null }));

const ALL_MATCH = { match: 1800, mismatch: 0, filled: 0, lost: 0, bothNull: 0, skip: 0 };
const PASSED_LABELS = { cols: { "進入固定": ALL_MATCH, "安定板使用": ALL_MATCH, race_distance_m: ALL_MATCH }, stabilizer: { match: 300, lost: 0, extra: 0, negDay: 374 } };
const PASSED_V0 = { phase: "done", a: { cols: { branch: ALL_MATCH, f_count: ALL_MATCH, l_count: ALL_MATCH } }, labels: PASSED_LABELS };

function harness({ targets = {}, tried = 0, page = () => ({ status: 200, body: FULL }), mode = "live", cursor, now = NIGHT, failures = 0, stepMs = 0, existing = GAP, client = {}, ioOver = {} } = {}) {
  const calls = { urls: [], progress: [], fill: [], off: [] };
  const io = {
    countTriedSince: async (_c, _s, until) => (until ? 0 : tried),
    listRetries: async () => [],
    listTargets: async (_c, date) => ({ targets: (targets[date] ?? []).map((raceId) => ({ raceId, prev: null })), raceCount: (targets[date] ?? []).length }),
    listExisting: async (_c, raceId) => existing(raceId),
    writeFill: async (_c, rows) => (calls.fill.push(rows), rows.length),
    upsertProgress: async (_c, row) => calls.progress.push(row),
    setModeOff: async (_c, _job, reason) => calls.off.push(reason),
    listStoredRaceIds: async (_c, date) => [1, 2, 3, 4, 5, 6].map((r) => `${date}-02-0${r}`),
    listStoredCondition: async () => null,
    fillCondition: async () => 0,
    listLabeledRaceIds: async () => [],
    listStoredRows: async () => [{ boat_number: 1, weight_kg: 50.1, branch: "三重", f_count: 1, l_count: 0, win_rate: 2.96, motor_number: 7 }],
  };
  Object.assign(io, ioOver);
  let t = now.getTime();
  const politeFetch = async (url) => {
    calls.urls.push(url);
    t += stepMs;
    const p = page(url);
    if (p.throw) throw p.throw;
    return { status: p.status, text: async () => p.body ?? "" };
  };
  const ctx = { mode, now: () => new Date(t), politeFetch, client, state: { cursor: mode === "live" ? { v0: PASSED_V0, ...cursor } : cursor, consecutive_failures: failures }, shouldStop: () => false };
  return { run: () => runRacelistBackfill(ctx, { io, pacer: { wait: async () => {} } }), calls };
}

const at = (date, extra = {}) => ({ date, order: "desc", ...extra });
const ids = (date, n) => Array.from({ length: n }, (_, i) => `${date}-${String((i % 24) + 1).padStart(2, "0")}-${String(Math.floor(i / 24) + 1).padStart(2, "0")}`);
const ONE = { "2026-09-30": ["2026-09-30-02-04"] };

test("窓は JST 01:00〜03:00（00:55・03:00・23:00 は取らず、01:00・02:55 は取る）", async () => {
  for (const [iso, want] of [["2026-12-09T15:55:00Z", false], ["2026-12-09T16:00:00Z", true], ["2026-12-09T17:55:00Z", true], ["2026-12-09T18:00:00Z", false], ["2026-12-09T14:00:00Z", false]]) {
    const h = harness({ now: new Date(iso), targets: ONE });
    const res = await h.run();
    assert.equal(h.calls.urls.length > 0, want, iso);
    if (!want) assert.equal(res.report.skipped, "outside_window", iso);
  }
});

test("今夜を止めた夜・今夜の上限は取らない", async () => {
  for (const opts of [{ cursor: at("2026-09-30", { stoppedNight: "2026-12-10" }) }, { tried: 1000 }]) {
    const h = harness({ targets: ONE, ...opts });
    const res = await h.run();
    assert.equal(h.calls.urls.length, 0, JSON.stringify(opts));
    assert.ok(res.report.skipped, JSON.stringify(opts));
  }
});

test("200 は欠けた列だけを同じ列の行で書き done、欠けが無ければ書かずに done、尽きたら前の日へ・範囲の前で終える", async () => {
  const full = (raceId) => GAP(raceId).map((r) => ({ ...r, weight_kg: 50, branch: "x", f_count: 0, l_count: 0 }));
  const h = harness({
    cursor: at("2025-12-04"),
    targets: { "2025-12-04": ["2025-12-04-02-04"], "2025-12-03": ["2025-12-03-02-04"], "2025-12-02": ["2025-12-02-02-04"] },
    existing: (raceId) => (raceId.startsWith("2025-12-03") ? full(raceId) : GAP(raceId)),
  });
  const res = await h.run();
  assert.deepEqual(h.calls.urls, [
    "https://www.boatrace.jp/owpc/pc/race/racelist?rno=4&jcd=02&hd=20251204",
    "https://www.boatrace.jp/owpc/pc/race/racelist?rno=4&jcd=02&hd=20251203",
  ], "2025-12-03 より前は取らない");
  assert.deepEqual(h.calls.progress.map((r) => [r.source, r.unit_id, r.status]), [["racelist", "2025-12-04-02-04", "done"], ["racelist", "2025-12-03-02-04", "done"]]);
  assert.equal(h.calls.fill.length, 1, "欠けの無いレースは書かない");
  assert.ok(h.calls.fill[0].every((r) => Object.keys(r).sort().join(",") === "boat_number,branch,f_count,l_count,race_id"));
  assert.deepEqual(h.calls.fill[0][0], { race_id: "2025-12-04-02-04", boat_number: 1, branch: "三重", f_count: 1, l_count: 0 });
  assert.equal(res.rowsWritten, 6);
});

test("欠けがページから埋まらないは retry で書かず、続けて24件で off", async () => {
  const empty = "<html><body></body></html>";
  const h = harness({ cursor: at("2026-09-30"), targets: { "2026-09-30": ids("2026-09-30", 30) }, page: () => ({ status: 200, body: empty }) });
  const res = await h.run();
  assert.equal(h.calls.urls.length, 24);
  assert.equal(h.calls.fill.length, 0);
  assert.ok(h.calls.progress.every((r) => r.status === "retry"));
  assert.match(h.calls.off[0], /24件続きました/);
  assert.equal(res.outcome, undefined);
  assert.equal(res.cursor.retryStreak, 24);
});

test("既存の行が読めなければ書かない（throw）", async () => {
  const h = harness({ targets: ONE, existing: () => { throw new Error("race_entries の読み取りに失敗しました: x"); } });
  await assert.rejects(h.run(), /race_entries の読み取り/);
  assert.equal(h.calls.fill.length, 0);
});

test("艇が合わず retry のレースは、合う艇があっても書かない", async () => {
  const h = harness({ targets: ONE, existing: (raceId) => [...GAP(raceId).slice(0, 5), { ...GAP(raceId)[5], boat_number: 7 }] });
  await h.run();
  assert.equal(h.calls.fill.length, 0);
  assert.deepEqual(h.calls.progress.map((r) => [r.status, r.last_error]), [["retry", "艇が合わない: 7"]]);
});

test("書き込みの失敗は throw し、台帳を done にしない", async () => {
  const client = { from: () => ({ upsert: async () => ({ error: { message: "boom" } }) }) };
  const h = harness({ targets: ONE, client, ioOver: { writeFill } });
  await assert.rejects(h.run(), /race_entries の書き込みに失敗しました: boom/);
  assert.equal(h.calls.progress.length, 0);
});

test("保存済みの L数は、既存の行の読みから落とさず残す", async () => {
  const stored = GAP("2026-09-30-02-04").map((r) => ({ ...r, l_count: 2 }));
  // 選んだ列だけを返す（読みに無い列は欠けに見え、ページの値で上書きされる）
  const select = (cols) => {
    const rows = stored.map((r) => Object.fromEntries(cols.split(", ").map((c) => [c, r[c]])));
    return { eq: () => ({ order: async () => ({ data: rows, error: null }) }) };
  };
  const h = harness({ targets: ONE, client: { from: () => ({ select }) }, ioOver: { listExisting } });
  await h.run();
  assert.deepEqual(h.calls.fill[0].map((r) => r.l_count), [2, 2, 2, 2, 2, 2]);
});

test("403 は off（台帳は変えない）、ホストのブレーカー・429 は今夜を止める、5xx は3回目に off", async () => {
  const off = harness({ targets: ONE, page: () => ({ throw: new BreakerOpenError(PATH_KEY, Date.now() + 60000) }) });
  const r1 = await off.run();
  assert.match(off.calls.off[0], /racelist が拒否されました/);
  assert.deepEqual([off.calls.progress.length, r1.cursor.ramp.stopped], [0, true]);
  for (const page of [() => ({ throw: new BreakerOpenError("host:boatrace.jp", Date.now() + 60000) }), () => ({ status: 429 })]) {
    const h = harness({ targets: ONE, page });
    const res = await h.run();
    assert.deepEqual([h.calls.off.length, h.calls.progress.length, res.cursor.stoppedNight], [0, 0, "2026-12-10"]);
  }
  const e1 = await harness({ targets: ONE, page: () => ({ status: 500 }) }).run();
  assert.equal(e1.outcome, "error");
  const e3 = harness({ targets: ONE, page: () => ({ status: 500 }), failures: 2 });
  await e3.run();
  assert.match(e3.calls.off[0], /3回続きました/);
});

test("shadow は V0 を数え、どの表にも書かない", async () => {
  const h = harness({ mode: "shadow", cursor: at("2026-09-30") });
  const res = await h.run();
  assert.equal(h.calls.urls.length, 60, "1起動60件");
  assert.deepEqual([h.calls.fill.length, h.calls.progress.length], [0, 0]);
  assert.equal(res.cursor.v0.night.n, 60);
  assert.equal(res.report.v0.a.cols.weight_kg.match, 60);
  assert.equal(res.report.v0.verdicts.weight_kg.pass, null, "300艇に届くまで合否を出さない");
  assert.ok(h.calls.urls[0].includes("hd=20261001"));
});

test("1起動は始めから240秒を過ぎたら新しい1件を始めない", async () => {
  const h = harness({ cursor: at("2026-09-30"), targets: { "2026-09-30": ids("2026-09-30", 100) }, stepMs: 10000 });
  await h.run();
  assert.equal(h.calls.urls.length, 24);
});

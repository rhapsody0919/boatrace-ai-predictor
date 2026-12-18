// スタートの速さランキングの書き手が、最新の出走表の F 数（f_count・f_count_date）を、F の行が無い選手は null（0 にしない）で全行同じ列に書き、
// F の関数の失敗・1000行・期の途中で0行なら書かず、期の始めの日を正しく出し、fetchLatestF を渡さないときは2列に触れないことを守る
import { test } from "node:test";
import assert from "node:assert/strict";
import { LATEST_F_RPC, RANKING_RPC, buildRankingRows, collectLatestF, runRacerStRankingJob } from "../lib/racerStRankingJob.js";
import { officialPeriodStart } from "../../src/pure/racerLatestEntry.js";

const TODAY = "2026-12-11";
const okGuards = { runFacts: async () => {}, yesterday: async () => {} };
const rpcRow = (id) => ({
  racer_id: id, racer_class: "A1", window_runs: 90, ranked_runs: 88, top_count: 20, rank_sum: 280,
  st_sum: "13.20", st_sumsq: "2.1000", rel_sum: "0.8800", rel_sumsq: "0.250000", rel_runs: 88, course1_runs: 15,
  window_start: "2026-07-01", window_end: "2026-12-10",
});

/** ST の RPC は4420・4630 の2人、F の RPC は fRows の返りを返す偽の client */
function fakeClient({ fRows = {}, fError = null } = {}) {
  const calls = [];
  const chain = () => {
    let rows = [];
    const q = { select: () => q, gte: () => q, not: () => q, limit: async () => ({ data: rows, error: null }) };
    q.order = (_c, { ascending }) => {
      rows = [{ racer_id: ascending ? 4420 : 4630 }];
      return q;
    };
    return q;
  };
  return {
    calls,
    from: () => chain(),
    rpc: async (name, args) => {
      calls.push({ name, args });
      if (name === RANKING_RPC) return { data: { 4400: [rpcRow(4420)], 4600: [rpcRow(4630)] }[args.p_racer_from] ?? [], error: null };
      if (fError) return { data: null, error: { message: fError } };
      return { data: fRows[args.p_racer_from] ?? [], error: null };
    },
  };
}

const run = async (client, over = {}) => {
  const written = [];
  const upsert = async (_c, _t, rows) => {
    written.push(rows);
    return { written: rows.length, error: null };
  };
  const res = await runRacerStRankingJob({ client, today: TODAY, dryRun: false, upsert, log: () => {}, guards: okGuards, fetchLatestF: collectLatestF, ...over });
  return { res, written };
};

test("期の始めは、5/1〜10/31 は 5/1、11/1〜4/30 は 11/1（年またぎは前年）", () => {
  assert.equal(officialPeriodStart("2026-05-01"), "2026-05-01");
  assert.equal(officialPeriodStart("2026-10-31"), "2026-05-01");
  assert.equal(officialPeriodStart("2026-11-01"), "2026-11-01");
  assert.equal(officialPeriodStart("2026-12-11"), "2026-11-01");
  assert.equal(officialPeriodStart("2027-04-30"), "2026-11-01");
});

test("帯ごとに F の RPC を今期の始めで呼び、F の行が無い選手は null（0 でない）で、全行が同じ列", async () => {
  const client = fakeClient({ fRows: { 4400: [{ racer_id: 4420, f_count: 1, f_count_date: "2026-12-05" }] } });
  const { res, written } = await run(client);
  assert.equal(res.outcome, "ok");
  const fCalls = client.calls.filter((c) => c.name === LATEST_F_RPC);
  assert.deepEqual(fCalls.map((c) => c.args), [4400, 4500, 4600].map((f) => ({ p_racer_from: f, p_racer_to: f + 99, p_since: "2026-11-01" })));
  const [rows] = written;
  assert.deepEqual(Object.keys(rows[0]), Object.keys(rows[1]));
  assert.deepEqual([rows[0].f_count, rows[0].f_count_date], [1, "2026-12-05"]);
  assert.deepEqual([rows[1].f_count, rows[1].f_count_date], [null, null]);
});

test("F の RPC の失敗・1000行・0行（期が始まって8日以上）では書かない", async () => {
  const full = Array.from({ length: 1000 }, (_, i) => ({ racer_id: 4400 + (i % 100), f_count: 0, f_count_date: "2026-12-05" }));
  const cases = [
    [fakeClient({ fError: "timeout" }), /compute_racer_latest_f.*失敗/],
    [fakeClient({ fRows: { 4400: full } }), /1000 行に届いた/],
    [fakeClient(), /0 行/],
  ];
  for (const [client, message] of cases) {
    const { res, written } = await run(client);
    assert.equal(res.outcome, "error");
    assert.match(res.error, message);
    assert.equal(written.length, 0);
  }
});

test("期の最初の数日は F の行が0でも書く（全員 null）", async () => {
  const { res, written } = await run(fakeClient(), { today: "2026-11-03" });
  assert.equal(res.outcome, "ok");
  assert.deepEqual(written[0].map((r) => r.f_count), [null, null]);
});

test("fetchLatestF を渡さないときは f_count・f_count_date を含めず、F の RPC も呼ばない", async () => {
  const client = fakeClient();
  const { res, written } = await run(client, { fetchLatestF: undefined });
  assert.equal(res.outcome, "ok");
  assert.ok(!("f_count" in written[0][0]) && !("f_count_date" in written[0][0]));
  assert.equal(client.calls.filter((c) => c.name === LATEST_F_RPC).length, 0);
});

test("buildRankingRows は f_count の文字・NULL を数・null にし、0 にしない", () => {
  const latestF = new Map([[4420, { racer_id: 4420, f_count: "2", f_count_date: "2026-12-05T00:00:00" }]]);
  const rows = buildRankingRows([rpcRow(4420), rpcRow(4630)], { today: TODAY, latestF });
  assert.deepEqual([rows[0].f_count, rows[0].f_count_date], [2, "2026-12-05"]);
  assert.deepEqual([rows[1].f_count, rows[1].f_count_date], [null, null]);
});

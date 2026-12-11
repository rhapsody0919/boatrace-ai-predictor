// スタートの速さランキングの毎朝の集計（scripts/lib/racerStRankingJob.js）が、帯100ずつ直列に RPC を呼び、全行同じ列で書き、歯止め・失敗・1000行・0件・時間切れで書かないことを守る
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  RANKING_RPC,
  RANKING_TABLE,
  buildRankingRows,
  racerBands,
  runRacerStRankingJob,
} from "../lib/racerStRankingJob.js";
import { RANKING_RULE_VERSION, RANKING_WINDOW } from "../../src/pure/racerStRanking.js";
import { NUMERIC_SCALES } from "../lib/unchangedRows.js";

const TODAY = "2026-12-11";
const okGuards = { runFacts: async () => {}, yesterday: async () => {} };

const rpcRow = (id, over = {}) => ({
  racer_id: id, racer_class: "A1", window_runs: 90, ranked_runs: 88, top_count: 20, rank_sum: 280,
  st_sum: "13.20", st_sumsq: "2.1000", rel_sum: "0.8800", rel_sumsq: "0.250000", rel_runs: 88, course1_runs: 15,
  window_start: "2026-07-01", window_end: "2026-12-10", ...over,
});

/** run_facts の登録番号の最小・最大と、帯ごとの RPC の返りを返す偽の client */
function fakeClient({ min = 4420, max = 4630, byBand = {}, failFrom = null } = {}) {
  const calls = [];
  const chain = (rows) => {
    const q = { select: () => q, gte: () => q, not: () => q, limit: async () => ({ data: rows, error: null }) };
    q.order = (_col, { ascending }) => {
      rows = [{ racer_id: ascending ? min : max }];
      return q;
    };
    return q;
  };
  return {
    calls,
    from: () => chain([]),
    rpc: async (name, args) => {
      calls.push({ name, args });
      if (args.p_racer_from === failFrom) return { data: null, error: { message: "timeout" } };
      return { data: byBand[args.p_racer_from] ?? [], error: null };
    },
  };
}

const run = (client, over = {}) => {
  const written = [];
  const upsert = async (_c, table, rows, options) => {
    written.push({ table, rows, options });
    return { written: rows.length, error: null };
  };
  return runRacerStRankingJob({ client, today: TODAY, dryRun: false, upsert, log: () => {}, guards: okGuards, ...over }).then(
    (res) => ({ res, written }),
  );
};

test("帯は100の倍数で始まり、最小から最大までを隙間なく覆う", () => {
  assert.deepEqual(racerBands(4420, 4630), [[4400, 4499], [4500, 4599], [4600, 4699]]);
  assert.deepEqual(racerBands(4500, 4500), [[4500, 4599]]);
});

test("帯ごとに直列で RPC を呼び、窓は昨日まで・365日・90走、全行を同じ列で racer_id をキーに書く", async () => {
  const client = fakeClient({ byBand: { 4400: [rpcRow(4420)], 4600: [rpcRow(4630, { racer_class: null })] } });
  const { res, written } = await run(client);
  assert.equal(res.outcome, "ok");
  assert.deepEqual(client.calls.map((c) => c.args.p_racer_from), [4400, 4500, 4600]);
  assert.ok(client.calls.every((c) => c.name === RANKING_RPC));
  assert.deepEqual(
    { since: client.calls[0].args.p_since, until: client.calls[0].args.p_until, window: client.calls[0].args.p_window },
    { since: "2025-12-11", until: "2026-12-10", window: 90 },
  );
  assert.equal(written.length, 1);
  const { table, rows, options } = written[0];
  assert.equal(table, RANKING_TABLE);
  assert.equal(rows.length, 2);
  assert.deepEqual(Object.keys(rows[0]), Object.keys(rows[1]), "全行が同じ列");
  assert.equal(rows[1].racer_class, null, "級が無ければ undefined でなく null");
  assert.equal(rows[0].st_sum, 13.2);
  assert.equal(rows[0].window_size, RANKING_WINDOW);
  assert.equal(rows[0].rule_version, RANKING_RULE_VERSION);
  assert.equal(rows[0].last_updated, TODAY);
  assert.ok(!("computed_at" in rows[0]));
  assert.equal(options.chunkColumn, "racer_id", "既定の race_id では既存行が読めず全行の書き込みに倒れる");
  assert.equal(options.failOnFetchError, true);
  assert.deepEqual(options.ignoreColumns, ["last_updated"]);
});

test("表の numeric の列は桁を登録してある（文字と数の比べで毎日全行が変わったにならない）", () => {
  assert.deepEqual(NUMERIC_SCALES[RANKING_TABLE], { st_sum: 2, st_sumsq: 4, rel_sum: 4, rel_sumsq: 6 });
});

test("帯の1つが失敗・1000行に届く・0件・歯止め・時間切れでは書かない", async () => {
  const full = Array.from({ length: 1000 }, (_, i) => rpcRow(4400 + (i % 100)));
  const cases = [
    [fakeClient({ byBand: { 4400: [rpcRow(4420)] }, failFrom: 4500 }), {}, /失敗/],
    [fakeClient({ byBand: { 4400: full } }), {}, /1000 行に届いた/],
    [fakeClient(), {}, /選手 0/],
    [fakeClient({ byBand: { 4400: [rpcRow(4420, { ranked_runs: 0 })] } }), {}, /順位の付いた走 0/],
    [fakeClient({ byBand: { 4400: [rpcRow(4420)] } }), { guards: { ...okGuards, yesterday: async () => { throw new Error("race_facts の 2026-12-10 の結果が足りない"); } } }, /結果が足りない/],
  ];
  for (const [client, over, message] of cases) {
    const { res, written } = await run(client, over);
    assert.equal(res.outcome, "error");
    assert.match(res.error, message);
    assert.equal(written.length, 0);
  }
  let n = 0;
  const { res, written } = await run(fakeClient({ byBand: { 4400: [rpcRow(4420)] } }), { shouldStop: () => n++ > 0 });
  assert.equal(res.incomplete, true);
  assert.equal(written.length, 0);
});

test("buildRankingRows は RPC の文字の数値を数にする", () => {
  const [r] = buildRankingRows([rpcRow(5000)], { today: TODAY });
  assert.equal(typeof r.rel_sumsq, "number");
  assert.equal(r.window_end, "2026-12-10");
});

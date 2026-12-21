// 直近30走の2連対率ランキングの毎朝の集計（scripts/lib/racerRecentFormJob.js）が、帯100ずつ直列に RPC を呼び、全行同じ列で書き、歯止め・失敗・1000行・0件・時間切れで書かないことを守る
import { test } from "node:test";
import assert from "node:assert/strict";
import { RECENT_RPC, RECENT_TABLE, SINCE_DAYS, buildRecentRows, runRacerRecentFormJob } from "../lib/racerRecentFormJob.js";
import { PREV_DAYS, RECENT_RULE_VERSION, RECENT_WINDOW } from "../../src/pure/racerRecentForm.js";

const TODAY = "2026-12-18";
const okGuards = { runFacts: async () => {}, yesterday: async () => {} };

const rpcRow = (id, over = {}) => ({
  racer_id: id, racer_class: "A1", recent_runs: "30", recent_top2: "14", recent_course1: "6",
  recent_start: "2026-10-20", recent_end: "2026-12-17", prev_runs: "120", prev_top2: "50", first_run_date: "2019-05-01", ...over,
});

/** run_facts の登録番号の最小・最大（order の向きで決まる）と、帯ごとの RPC の返りを返す偽の client */
function fakeClient({ min = 4420, max = 4630, byBand = {}, failFrom = null } = {}) {
  const calls = [];
  const edgeQuery = () => {
    const q = {};
    let ascending = true;
    for (const m of ["select", "gte", "not"]) q[m] = () => q;
    q.order = (_col, o) => {
      ascending = o.ascending;
      return q;
    };
    q.limit = async () => ({ data: [{ racer_id: ascending ? min : max }], error: null });
    return q;
  };
  const rpc = async (name, args) => {
    calls.push({ name, args });
    if (args.p_racer_from === failFrom) return { data: null, error: { message: "timeout" } };
    return { data: byBand[args.p_racer_from] ?? [], error: null };
  };
  return { calls, from: edgeQuery, rpc };
}

const run = (client, over = {}) => {
  const written = [];
  const upsert = async (_c, table, rows, options) => {
    written.push({ table, rows, options });
    return { written: rows.length, error: null };
  };
  return runRacerRecentFormJob({ client, today: TODAY, dryRun: false, upsert, log: () => {}, guards: okGuards, ...over }).then((res) => ({ res, written }));
};

test("帯ごとに直列で RPC を呼び、窓は昨日まで・読み始めは今日−(180+365+15)日、全行を同じ列で racer_id をキーに書く", async () => {
  const client = fakeClient({ byBand: { 4400: [rpcRow(4420)], 4600: [rpcRow(4630, { racer_class: null })] } });
  const { res, written } = await run(client);
  assert.equal(res.outcome, "ok");
  assert.deepEqual(client.calls.map((c) => c.args.p_racer_from), [4400, 4500, 4600]);
  assert.ok(client.calls.every((c) => c.name === RECENT_RPC));
  assert.equal(SINCE_DAYS, 560);
  assert.deepEqual(
    { since: client.calls[0].args.p_since, until: client.calls[0].args.p_until, window: client.calls[0].args.p_window, prev: client.calls[0].args.p_prev_days },
    { since: "2025-06-06", until: "2026-12-17", window: RECENT_WINDOW, prev: PREV_DAYS },
  );
  assert.equal(written.length, 1);
  const { table, rows, options } = written[0];
  assert.equal(table, RECENT_TABLE);
  assert.equal(rows.length, 2);
  assert.deepEqual(Object.keys(rows[0]), Object.keys(rows[1]), "全行が同じ列");
  assert.equal(rows[1].racer_class, null, "級が無ければ undefined でなく null");
  assert.equal(rows[0].recent_runs, 30, "RPC の bigint の文字を数にする");
  assert.equal(rows[0].window_size, RECENT_WINDOW);
  assert.equal(rows[0].prev_days, PREV_DAYS);
  assert.equal(rows[0].rule_version, RECENT_RULE_VERSION);
  assert.equal(rows[0].last_updated, TODAY);
  assert.ok(!("computed_at" in rows[0]));
  assert.equal(options.chunkColumn, "racer_id", "既定の race_id では既存行が読めず全行の書き込みに倒れる");
  assert.equal(options.failOnFetchError, true);
  assert.deepEqual(options.ignoreColumns, ["last_updated"]);
});

test("帯の1つが失敗・1000行に届く・0人・歯止め・時間切れでは書かない", async () => {
  const full = Array.from({ length: 1000 }, (_, i) => rpcRow(4400 + (i % 100)));
  const guardFail = { ...okGuards, yesterday: async () => { throw new Error("race_facts の 2026-12-17 の結果が足りない"); } };
  const cases = [
    [fakeClient({ byBand: { 4400: [rpcRow(4420)] }, failFrom: 4500 }), {}, /失敗/],
    [fakeClient({ byBand: { 4400: full } }), {}, /1000 行に届いた/],
    [fakeClient(), {}, /選手が0人/],
    [fakeClient({ byBand: { 4400: [rpcRow(4420)] } }), { guards: guardFail }, /結果が足りない/],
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

test("run_facts の歯止めは直近180日だけ見る（それより前は kb の時代で race_entries が無い）", async () => {
  const seen = [];
  const guards = { ...okGuards, runFacts: async (_c, since, until) => { seen.push([since, until]); } };
  await run(fakeClient({ byBand: { 4400: [rpcRow(4420)] } }), { guards });
  assert.deepEqual(seen, [["2026-06-21", "2026-12-17"]]);
});

test("buildRecentRows は日付を YYYY-MM-DD にし、数は数にする", () => {
  const [r] = buildRecentRows([rpcRow(5000, { recent_start: "2026-10-20T00:00:00.000Z" })], { today: TODAY });
  assert.equal(r.recent_start, "2026-10-20");
  assert.equal(typeof r.prev_top2, "number");
});

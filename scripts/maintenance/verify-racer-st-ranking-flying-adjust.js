// スタートの速さランキングの F の数が、最新の出走表より後の F（run_facts の is_flying）を足し、二重に数えないことを守る:
// 最新の出走表の行 R 以降（R を含む）だけを足す・R より前は足さない・era の重複は1件・前の期の走は数えない・
// R が前の期の選手は0から今期の F だけ・足し込みが落ちたら job を error にして書かない・足さない job は従来どおり。
import { test } from "node:test";
import assert from "node:assert/strict";
import { addFlyingAfterEntry, adjustLatestFWithFlying } from "../lib/racerFlyingAdjust.js";
import { collectLatestF, runRacerStRankingJob, RANKING_RPC } from "../lib/racerStRankingJob.js";

const PERIOD = "2026-11-01";
const latest = (entries) => new Map(entries.map(([id, f, d]) => [id, { f_count: f, f_count_date: d }]));

test("R のレース自身と、それ以降の F を足す。R より前の F は足さない（出走表の値に入っている）", () => {
  const latestF = latest([[1, 1, "2026-12-14"], [2, 1, "2026-12-14"]]);
  const flying = [
    { race_id: "2026-12-14_11_R12", racer_id: 1 }, // R 自身（最終日の優勝戦）
    { race_id: "2026-12-10_11_R05", racer_id: 2 }, // R より前
  ];
  const { map, added } = addFlyingAfterEntry(latestF, flying, new Map([[1, "2026-12-14_11_R12"], [2, "2026-12-14_11_R01"]]), PERIOD);
  assert.equal(map.get(1).f_count, 2, "F1 → F2");
  assert.equal(map.get(1).f_count_date, "2026-12-14", "f_count_date は出走表の日のまま");
  assert.equal(map.get(2).f_count, 1, "R より前の F は足さない");
  assert.equal(added, 1);
});

test("同じ日で R より前のレースの F は、出走表の値に入っていても入っていなくても二重にしない", () => {
  const latestF = latest([[1, 1, "2026-12-14"]]);
  const flying = [{ race_id: "2026-12-14_11_R03", racer_id: 1 }];
  const { map } = addFlyingAfterEntry(latestF, flying, new Map([[1, "2026-12-14_11_R09"]]), PERIOD);
  assert.equal(map.get(1).f_count, 1);
});

test("R の race_id が分からないときは f_count_date の日の頭以降を足す。era の重複は1件、前の期の走は数えない", () => {
  const latestF = latest([[1, 0, "2026-12-14"]]);
  const flying = [
    { race_id: "2026-12-14_11_R12", racer_id: 1 },
    { race_id: "2026-12-14_11_R12", racer_id: 1 }, // era の重複
    { race_id: "2026-10-30_11_R01", racer_id: 1 }, // 前の期
  ];
  assert.equal(addFlyingAfterEntry(latestF, flying, new Map(), PERIOD).map.get(1).f_count, 1);
});

test("今期の出走表の行が無い選手（R が前の期）は、0 から今期の F だけを足し、f_count_date は期の始め", () => {
  const { map, added } = addFlyingAfterEntry(new Map(), [{ race_id: "2026-11-02_11_R01", racer_id: 9 }], new Map(), PERIOD);
  assert.deepEqual(map.get(9), { f_count: 1, f_count_date: PERIOD });
  assert.equal(added, 1);
});

test("F の走が無い選手の値は変えない（null も 0 にしない）", () => {
  const latestF = new Map([[1, { f_count: null, f_count_date: null }], [2, { f_count: 2, f_count_date: "2026-12-01" }]]);
  const { map } = addFlyingAfterEntry(latestF, [], new Map(), PERIOD);
  assert.deepEqual(map.get(1), { f_count: null, f_count_date: null });
  assert.equal(map.get(2).f_count, 2);
});

/** テーブルごとに行を返す偽の client（絞り込みは見ず、range だけ効かせる） */
function tableClient(tables) {
  return {
    from: (table) => {
      let range = [0, 999];
      const q = {};
      for (const m of ["select", "eq", "gte", "in", "not", "order"]) q[m] = () => q;
      q.range = (a, b) => ((range = [a, b]), q);
      q.then = (resolve) => resolve({ data: (tables[table] ?? []).slice(range[0], range[1] + 1), error: null });
      return q;
    },
  };
}

test("adjustLatestFWithFlying は run_facts と race_entries を読んで足す", async () => {
  const client = tableClient({
    run_facts: [{ race_id: "2026-12-14_11_R12", racer_id: 1, boat_number: 3, era: "main" }],
    race_entries: [{ race_id: "2026-12-14_11_R12", boat_number: 3, racer_id: 1 }],
  });
  const { map } = await adjustLatestFWithFlying(client, latest([[1, 1, "2026-12-14"]]), { periodStart: PERIOD });
  assert.equal(map.get(1).f_count, 2);
});

const rpcRow = (id) => ({
  racer_id: id, racer_class: "A1", window_runs: 90, ranked_runs: 88, top_count: 20, rank_sum: 280,
  st_sum: "13.20", st_sumsq: "2.1000", rel_sum: "0.8800", rel_sumsq: "0.250000", rel_runs: 88, course1_runs: 15,
  window_start: "2026-07-01", window_end: "2026-12-10",
});
function jobClient() {
  const chain = () => {
    let rows = [];
    const q = { select: () => q, gte: () => q, not: () => q, limit: async () => ({ data: rows, error: null }) };
    q.order = (_c, { ascending }) => ((rows = [{ racer_id: ascending ? 4420 : 4420 }]), q);
    return q;
  };
  return {
    from: () => chain(),
    rpc: async (name, args) => {
      if (name === RANKING_RPC) return { data: args.p_racer_from === 4400 ? [rpcRow(4420)] : [], error: null };
      return { data: args.p_racer_from === 4400 ? [{ racer_id: 4420, f_count: 1, f_count_date: "2026-12-05" }] : [], error: null };
    },
  };
}
const runJob = async (over) => {
  const written = [];
  const upsert = async (_c, _t, rows) => (written.push(rows), { written: rows.length, error: null });
  const res = await runRacerStRankingJob({
    client: jobClient(), today: "2026-12-11", dryRun: false, upsert, log: () => {},
    guards: { runFacts: async () => {}, yesterday: async () => {} }, fetchLatestF: collectLatestF, ...over,
  });
  return { res, written };
};

test("job: adjustLatestF が返した値を書き、足した数を report に出す", async () => {
  const adjust = async (_c, map) => ({ map: new Map([...map, [4420, { f_count: 2, f_count_date: "2026-12-05" }]]), added: 1 });
  const { res, written } = await runJob({ adjustLatestF: adjust });
  assert.equal(res.outcome, "ok");
  assert.equal(written[0][0].f_count, 2);
  assert.equal(res.report.flyingAdded, 1);
});

test("job: 足し込みが落ちたら error で、何も書かない", async () => {
  const { res, written } = await runJob({ adjustLatestF: async () => { throw new Error("run_facts 取得エラー: boom"); } });
  assert.equal(res.outcome, "error");
  assert.match(res.error, /F の足し込みが失敗/);
  assert.equal(written.length, 0);
});

test("job: adjustLatestF を渡さなければ従来どおり（出走表の値のまま）", async () => {
  const { written } = await runJob({});
  assert.equal(written[0][0].f_count, 1);
});

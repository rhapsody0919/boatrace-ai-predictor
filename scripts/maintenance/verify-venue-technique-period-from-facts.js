// 会場の決まり手の期間（venue_technique_period_stats、R-209）の元を race_facts に替えても、古い読み（race_results）と同じ行を数え、facts が窓を埋めていなければ読まずに止まることを守る
//   - buildMainRaceFact が作る行に読みの絞り込みを当て、liveRowsFromFacts → collectRaces・buildPeriodRecords が古い読みと同じ行になる
//   - 窓は sourceRanges の live（前日まで）。races と race_facts の件数を窓で数えてから読む。kb にかかる集計日は throw
// 外部接続なし
import { test } from "node:test";
import assert from "node:assert/strict";
import { liveRowsFromFacts, fetchVenueTechniquePeriodRowsFromFacts } from "../lib/venueTechniquePeriodFacts.js";
import { buildMainRaceFact } from "../lib/raceFactsMain.js";
import { collectRaces, buildPeriodRecords } from "../lib/venueTechniquePeriod.js";

const TODAY = "2026-12-10";
const race = (date, venue, no) => ({
  race_id: `${date}-${String(venue).padStart(2, "0")}-${String(no).padStart(2, "0")}`,
  race_date: date, venue_code: venue, race_number: no,
});
const result = (rank1, tech, race_status = null) => ({ rank1, rank2: rank1 == null ? null : (rank1 % 6) + 1, rank3: null, winning_technique: tech, race_status, is_cancelled: false });
// [日, 会場, R, race_results の行（null は行なし）]
const SCENES = [
  ["2026-12-09", 1, 1, result(1, "逃げ")],
  ["2026-12-09", 1, 2, result(2, "差し", "partial_refund")],
  ["2026-12-09", 1, 3, result(3, "まくり", "no_race")], // 不成立
  ["2026-12-09", 1, 4, result(null, null)], // 1着なし
  ["2026-12-09", 2, 1, result(4, null)], // 決まり手なし
  ["2026-12-09", 2, 2, null], // 結果の行なし
  ["2026-12-09", 2, 4, { ...result(6, "まくり差し"), rank2: null }], // 2着の欄なし（1着だけで数える）
  ["2026-10-01", 2, 3, result(5, "抜き")], // 90日の外・365日の中
  ["2025-12-11", 3, 1, result(1, "逃げ")], // 365日の端
  ["2026-12-10", 3, 2, result(1, "恵まれ")], // 集計日の当日（窓の外）
];

const oldLive = SCENES.filter(([, , , r]) => r).map(([d, v, n, r]) => ({ race_id: race(d, v, n).race_id, ...r }));
const factsRows = SCENES.map(([d, v, n, r]) => buildMainRaceFact({ race: race(d, v, n), result: r }))
  .filter((f) => f.has_result && f.race_status !== "no_race" && f.technique != null);

test("facts の読みは古い読みと同じ行を数え、同じ表の行になる", () => {
  const oldC = collectRaces(oldLive, []);
  const newC = collectRaces(liveRowsFromFacts(factsRows), []);
  assert.equal(oldC.liveCount, 6);
  assert.deepEqual(newC.races, oldC.races);
  assert.deepEqual(buildPeriodRecords(newC.races, TODAY), buildPeriodRecords(oldC.races, TODAY));
});

function fakeClient(counts) {
  const calls = [];
  return {
    calls,
    from(table) {
      const call = { table, filters: [] };
      calls.push(call);
      const q = {
        select(_c, opts) { call.head = Boolean(opts?.head); return q; },
        range() { return q; },
        then(res, rej) {
          return Promise.resolve(call.head ? { count: counts[table], error: null } : { data: [], error: null }).then(res, rej);
        },
      };
      for (const op of ["gte", "lte", "lt", "eq", "or", "not", "order"]) q[op] = (...a) => { call.filters.push([op, ...a]); return q; };
      return q;
    },
  };
}

test("窓（前日まで）の races と race_facts をそろえてから、古い読みと同じ条件で読む", async () => {
  const c = fakeClient({ races: 5, race_facts: 5 });
  const got = await fetchVenueTechniquePeriodRowsFromFacts(c, TODAY);
  assert.deepEqual(got, { live: [], archive: [] });
  const heads = c.calls.filter((x) => x.head);
  assert.deepEqual(heads.map((x) => x.table), ["races", "race_facts"]);
  assert.deepEqual(heads[0].filters, [["gte", "race_date", "2025-12-10"], ["lte", "race_date", "2026-12-09"]]);
  const read = c.calls.find((x) => !x.head);
  assert.equal(read.table, "race_facts");
  assert.deepEqual(read.filters, [
    ["eq", "has_result", true], ["or", "race_status.is.null,race_status.neq.no_race"], ["not", "technique", "is", null],
    ["gte", "race_id", "2025-12-10"], ["lt", "race_id", "2026-12-09-99"], ["order", "race_id"],
  ]);
});

test("race_facts が欠けていれば読まずに throw", async () => {
  const c = fakeClient({ races: 5, race_facts: 4 });
  await assert.rejects(fetchVenueTechniquePeriodRowsFromFacts(c, TODAY), /窓を埋めていない/);
  assert.ok(!c.calls.some((x) => !x.head));
});

test("窓が kb の期間にかかる集計日は throw（facts の版は 2026-12-03 から）", async () => {
  await assert.rejects(fetchVenueTechniquePeriodRowsFromFacts(fakeClient({ races: 1, race_facts: 1 }), "2026-12-02"), /kb の期間/);
  await fetchVenueTechniquePeriodRowsFromFacts(fakeClient({ races: 1, race_facts: 1 }), "2026-12-03");
});

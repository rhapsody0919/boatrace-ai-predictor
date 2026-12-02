// 会場の要約（V-22・V-46・V-47）の分析の元を race_facts・run_facts に替えても、古い読み（race_results）と同じレースの行になり、facts が古い表を埋めていなければ読まずに止まることを守る
//   - 本体の期間: buildMainRaceFact・buildMainRunFacts が作る行から、古い読みと同じ {date, venue, tech, wc, ww} と飛ばした数（不成立・1着なし・決まり手なし）
//   - 進入は entry_course を先に（古い読みは actual_course_N だけ。違うのはここだけ）
//   - kb の期間: 結果なしは中止の側、1着艇は finish_order の先頭
//   - 読む前に kb_archive_races・kb_archive_boats と本体の races・race_entries の件数を facts とそろえ、足りなければ throw
// 外部接続なし
import { test } from "node:test";
import assert from "node:assert/strict";
import { venueSummaryRacesFromFacts, fetchVenueSummaryRacesFromFacts } from "../lib/venueSummaryFacts.js";
import { buildMainRaceFact, buildMainRunFacts } from "../lib/raceFactsMain.js";
import { isNoRaceResult, placedRanks } from "../lib/raceOutcomeFilters.js";

const race = (venue, no) => ({
  race_id: `2026-10-01-${String(venue).padStart(2, "0")}-${String(no).padStart(2, "0")}`,
  race_date: "2026-10-01", venue_code: venue, race_number: no,
});
const courses = (order) => Object.fromEntries(order.map((c, i) => [`actual_course_${i + 1}`, c]));
const result = (rank1, tech, extra = {}) => ({
  rank1, rank2: rank1 == null ? null : (rank1 % 6) + 1, rank3: null, winning_technique: tech, race_status: null,
  is_cancelled: false, refund_boats: null, ...courses([1, 2, 3, 4, 5, 6]), ...extra,
});
// [会場, R, race_results の行]
const SCENES = [
  [1, 1, result(1, "逃げ")],
  [1, 2, result(2, "差し", courses([2, 1, 3, 4, 5, 6]))], // 前付け: 2号艇が1コース
  [1, 3, result(4, "まくり")],
  [1, 4, result(3, "恵まれ", { race_status: "no_race" })], // 不成立
  [1, 5, result(null, null)], // 1着なし
  [2, 1, result(5, null)], // 決まり手なし
  [2, 2, result(6, "抜き", { ...courses([1, 2, 3, 4, 5, null]) })], // 1着艇の進入が不明
];

/** 古い読み（count-venue-techniques.mjs の race_results の枝、facts に替える前） */
function oldRead(rows) {
  const races = [];
  const skipped = { no_race_or_cancelled: 0, no_winner: 0, no_technique: 0 };
  for (const r of rows) {
    if (isNoRaceResult(r) || r.is_cancelled !== false) { skipped.no_race_or_cancelled++; continue; }
    const { rank1 } = placedRanks(r);
    if (rank1 == null) { skipped.no_winner++; continue; }
    if (!r.winning_technique) { skipped.no_technique++; continue; }
    races.push({ date: r.race_id.slice(0, 10), venue: parseInt(r.race_id.split("-")[3], 10), tech: r.winning_technique, wc: r["actual_course_" + rank1] ?? null, ww: rank1 });
  }
  return { races, skipped };
}

function factsOf(scenes, timingsOf = () => []) {
  const entries = (rc) => [1, 2, 3, 4, 5, 6].map((b) => ({ race_id: rc.race_id, boat_number: b, racer_id: 4000 + b }));
  const raceRows = scenes.map(([v, n, r]) => buildMainRaceFact({ race: race(v, n), result: r }));
  const runRows = scenes.flatMap(([v, n, r]) => buildMainRunFacts(race(v, n), entries(race(v, n)), { result: r, timings: timingsOf(v, n) }));
  return { raceRows, runRows };
}

test("本体の期間: facts の読みは古い読みと同じレースの行と飛ばした数になる", () => {
  const { raceRows, runRows } = factsOf(SCENES);
  const old = oldRead(SCENES.map(([v, n, r]) => ({ race_id: race(v, n).race_id, ...r })));
  assert.equal(old.races.length, 4);
  assert.deepEqual(venueSummaryRacesFromFacts(raceRows, runRows), old);
});

test("進入は entry_course を先に読む（古い読みとの差はここだけ）", () => {
  const { raceRows, runRows } = factsOf([[3, 1, result(2, "まくり")]], () => [{ boat_number: 2, entry_course: 3 }]);
  assert.equal(venueSummaryRacesFromFacts(raceRows, runRows).races[0].wc, 3);
});

test("kb の期間: 結果なしは中止の側、1着艇は finish_order の先頭", () => {
  const kb = (id, has, order, tech = "逃げ") => ({ race_id: id, era: "kb", race_date: id.slice(0, 10), venue_code: 5, has_result: has, race_status: null, technique: tech, finish_order: order });
  const got = venueSummaryRacesFromFacts(
    [kb("2025-11-01-05-01", true, [2, 1, 3, 4, 5, 6], "差し"), kb("2025-11-01-05-02", false, null), kb("2025-11-01-05-03", true, null)],
    [{ race_id: "2025-11-01-05-01", boat_number: 2, course: 1 }],
  );
  assert.deepEqual(got.races, [{ date: "2025-11-01", venue: 5, tech: "差し", wc: 1, ww: 2 }]);
  assert.deepEqual(got.skipped, { no_race_or_cancelled: 1, no_winner: 1, no_technique: 0 });
});

/** 表ごとの件数を返し、呼び出しと条件を記録する偽の client（件数は count、行は rows） */
function fakeClient(counts, rows = {}) {
  const calls = [];
  const client = {
    calls,
    from(table) {
      const call = { table, filters: [] };
      calls.push(call);
      const q = {
        select(_c, opts) { call.head = Boolean(opts?.head); return q; },
        range() { return q; },
        then(res, rej) {
          const key = call.table + (call.filters.some((f) => f[0] === "eq" && f[1] === "era") ? ":kb" : "");
          const data = call.head ? null : (rows[call.table] ?? []);
          return Promise.resolve(call.head ? { count: counts[key] ?? 0, error: null } : { data, error: null }).then(res, rej);
        },
      };
      for (const op of ["gte", "lte", "lt", "eq", "order"]) q[op] = (...a) => { call.filters.push([op, ...a]); return q; };
      return q;
    },
  };
  return client;
}
const FULL = { "kb_archive_races": 10, "race_facts:kb": 10, "kb_archive_boats": 60, "run_facts:kb": 60, races: 20, race_facts: 20, race_entries: 120, run_facts: 120 };

test("窓が kb にかかれば、kb と本体の件数を facts とそろえてから読む", async () => {
  const c = fakeClient(FULL);
  await fetchVenueSummaryRacesFromFacts(c, "2025-11-01", "2026-10-30");
  const heads = c.calls.filter((x) => x.head).map((x) => x.table + (x.filters.some((f) => f[1] === "era") ? ":kb" : ""));
  assert.deepEqual(heads, ["kb_archive_races", "race_facts:kb", "kb_archive_boats", "run_facts:kb", "races", "race_facts", "race_entries", "run_facts"]);
  const reads = c.calls.filter((x) => !x.head);
  assert.deepEqual(reads.map((x) => x.table), ["race_facts", "run_facts"]);
  assert.deepEqual(reads[0].filters.slice(0, 2), [["gte", "race_date", "2025-11-01"], ["lte", "race_date", "2026-10-30"]]);
  assert.deepEqual(reads[1].filters.slice(0, 2), [["gte", "race_id", "2025-11-01"], ["lt", "race_id", "2026-10-30-99"]]);
  const mainRaces = c.calls.find((x) => x.head && x.table === "races");
  assert.deepEqual(mainRaces.filters, [["gte", "race_date", "2025-12-03"], ["lte", "race_date", "2026-10-30"]]);
});

test("窓が本体だけなら kb を数えない", async () => {
  const c = fakeClient(FULL);
  await fetchVenueSummaryRacesFromFacts(c, "2026-01-01", "2026-10-30");
  assert.ok(!c.calls.some((x) => x.table.startsWith("kb_archive")));
});

for (const [short, label] of [["race_facts:kb", "kb の race_facts"], ["run_facts:kb", "kb の run_facts"], ["race_facts", "本体の race_facts"], ["run_facts", "本体の run_facts"]]) {
  test(`${label} が欠けていれば読まずに throw`, async () => {
    const c = fakeClient({ ...FULL, [short]: FULL[short] - 1 });
    await assert.rejects(fetchVenueSummaryRacesFromFacts(c, "2025-11-01", "2026-10-30"), /埋めていない/);
    assert.ok(!c.calls.some((x) => !x.head));
  });
}

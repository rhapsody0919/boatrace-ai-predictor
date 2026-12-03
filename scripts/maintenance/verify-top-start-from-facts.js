// トップスタートの前集計（top_start_stats、R-24・T-25）の元を facts に替えても、古い読みと同じ行を数え、差は決めた端の艇だけで、facts が窓を埋めていなければ読まずに止まることを守る
//   - 本体の組み立て関数（buildMainRunFacts・buildMainRaceFact）で作った行を、絞り込みを当てる偽の DB に置き、fetchTopStartInputsFromFacts → aggregateTopStarts の出力を古い読みと比べる
//   - 差は「ST の行に着欄もコードも無い」「着欄が空で成績コードが欠場」「出走表に無い」艇の母数だけ（オーナーが前後を見て入れた、2026-12-03）
//   - 歯止めは今日の線（race_date <= today・race_id < today-99）で数え、race_facts か run_facts が欠けていれば行を読まずに throw
// 外部接続なし
import { test } from "node:test";
import assert from "node:assert/strict";
import { fetchTopStartInputsFromFacts } from "../lib/topStartFacts.js";
import { aggregateTopStarts } from "../daily/update-top-start-stats.js";
import { buildMainRunFacts, buildMainRaceFact } from "../lib/raceFactsMain.js";
import { NOT_NO_RACE_FILTER } from "../lib/raceOutcomeFilters.js";

const SINCE = "2026-09-04";
const TODAY = "2026-12-03";
const D = "2026-11-20";
const rid = (v, n = 1) => `${D}-${String(v).padStart(2, "0")}-${String(n).padStart(2, "0")}`;
const ST = [0.12, 0.15, 0.18, 0.2, 0.22, 0.25];
const timings = (id, over = {}) =>
  [1, 2, 3, 4, 5, 6].map((b) => ({
    race_id: id, boat_number: b, start_timing: ST[b - 1], is_flying: false, finish_mark: String(b), official_finish_code: null,
    ...(over[b] ?? {}),
  }));
const result = (id, rank1, race_status = null) => ({
  race_id: id, rank1, rank2: rank1 == null ? null : (rank1 % 6) + 1, rank3: null, winning_technique: "逃げ", race_status, is_cancelled: false,
});
const ALL = [1, 2, 3, 4, 5, 6];
// [場面, レース, 出走表の艇, ST の行, 結果（null は行なし）, 古い読みとの差になる艇]
const SCENES = [
  ["1号艇がトップスタートで1着", rid(1), ALL, timings(rid(1)), result(rid(1), 1), []],
  ["2号艇がトップスタートで2着", rid(1, 2), ALL, timings(rid(1, 2), { 1: { start_timing: 0.2 }, 2: { start_timing: 0.05 } }), result(rid(1, 2), 1), []],
  ["最速の F は外し、次の艇がトップ", rid(1, 3), ALL, timings(rid(1, 3), { 3: { start_timing: 0.01, is_flying: true, finish_mark: "F" } }), result(rid(1, 3), 2), []],
  ["最速が同タイムはどの艇にも数えない", rid(1, 4), ALL, timings(rid(1, 4), { 2: { start_timing: 0.12 } }), result(rid(1, 4), 2), []],
  ["着欄が欠の艇は出走に入れない", rid(1, 5), ALL, timings(rid(1, 5), { 6: { finish_mark: "欠", start_timing: null } }), result(rid(1, 5), 1), []],
  ["不成立は1着に数えない", rid(1, 6), ALL, timings(rid(1, 6)), result(rid(1, 6), 1, "no_race"), []],
  ["結果の行が無いレース", rid(1, 7), ALL, timings(rid(1, 7)), null, []],
  ["出走表だけで ST の行が無い艇", rid(1, 8), ALL, timings(rid(1, 8)).slice(0, 5), result(rid(1, 8), 1), []],
  ["結果の前のレース（ST の行なし）", rid(1, 9), ALL, [], null, []],
  ["着欄が空で成績コードが欠場", rid(2), ALL, timings(rid(2), { 6: { finish_mark: null, official_finish_code: "K0", start_timing: null } }), result(rid(2), 1), ["2-6"]],
  ["ST の行に着欄もコードも無い", rid(3), ALL, timings(rid(3), { 5: { finish_mark: null } }), result(rid(3), 1), ["3-5"]],
  ["ST の行があって出走表に無い", rid(4), [1, 2, 3, 4, 5], timings(rid(4)), result(rid(4), 1), ["4-6"]],
];

const race = (id) => ({ race_id: id, race_date: D, venue_code: Number(id.split("-")[3]), race_number: Number(id.split("-")[4]), race_grade: "一般" });
const entriesOf = (id, boats) => boats.map((b) => ({ race_id: id, boat_number: b, racer_id: 4000 + b, grade: "A1" }));
const FACTS = {
  races: SCENES.map(([, id]) => race(id)),
  race_entries: SCENES.flatMap(([, id, boats]) => entriesOf(id, boats)),
  race_facts: SCENES.map(([, id, boats, t, r]) => buildMainRaceFact({ race: race(id), result: r, timings: t, entries: entriesOf(id, boats) })),
  run_facts: SCENES.flatMap(([, id, boats, t, r]) => buildMainRunFacts(race(id), entriesOf(id, boats), { result: r, timings: t })),
};
// 古い読み（race_start_timings・race_results、書き手の元の絞り込みのまま）
const OLD_TIMINGS = SCENES.flatMap(([, , , t]) => t);
const OLD_RESULTS = SCENES.map(([, , , , r]) => r).filter((r) => r && !r.is_cancelled && r.race_status !== "no_race" && r.rank1 != null);

/** 絞り込みを行に当てる偽の DB（gte・lte・lt・eq・not is null・不成立の or） */
function fakeClient(tables) {
  const calls = [];
  return {
    calls,
    from(table) {
      const call = { table, ops: [] };
      calls.push(call);
      const preds = [];
      const q = {
        url: new URL("http://x/?order=race_id"),
        select(_c, opts) { call.head = Boolean(opts?.head); return q; },
        range() { return q; }, order() { return q; },
        gte(c, v) { call.ops.push(["gte", c, v]); preds.push((r) => r[c] >= v); return q; },
        lte(c, v) { call.ops.push(["lte", c, v]); preds.push((r) => r[c] <= v); return q; },
        lt(c, v) { call.ops.push(["lt", c, v]); preds.push((r) => r[c] < v); return q; },
        eq(c, v) { call.ops.push(["eq", c, v]); preds.push((r) => r[c] === v); return q; },
        not(c, op, v) {
          call.ops.push(["not", c, op, v]);
          if (op !== "is" || v !== null) throw new Error(`偽の DB が知らない not: ${c} ${op} ${v}`);
          preds.push((r) => r[c] != null);
          return q;
        },
        or(f) {
          call.ops.push(["or", f]);
          if (f !== NOT_NO_RACE_FILTER) throw new Error(`偽の DB が知らない or: ${f}`);
          preds.push((r) => r.race_status == null || r.race_status !== "no_race");
          return q;
        },
        then(res, rej) {
          const hit = (tables[table] ?? []).filter((r) => preds.every((p) => p(r)));
          return Promise.resolve(call.head ? { count: hit.length, error: null } : { data: hit, error: null }).then(res, rej);
        },
      };
      return q;
    },
  };
}

const keyOf = (r) => `${r.venue_code}-${r.boat_number}`;
const byKey = (rows) => new Map(rows.map((r) => [keyOf(r), r]));

test("facts の読みは古い読みと同じ表の行になり、違うのは決めた端の艇の母数だけ", async () => {
  const { startTimings, raceResults } = await fetchTopStartInputsFromFacts(fakeClient(FACTS), SINCE, TODAY);
  const oldRows = byKey(aggregateTopStarts(OLD_TIMINGS, OLD_RESULTS));
  const newRows = byKey(aggregateTopStarts(startTimings, raceResults));
  const expectedDiff = SCENES.flatMap(([, , , , , d]) => d).sort();
  const diff = [...oldRows.keys()].filter((k) => JSON.stringify(oldRows.get(k)) !== JSON.stringify(newRows.get(k))).sort();
  assert.deepEqual(diff, expectedDiff);
  for (const k of expectedDiff) {
    const o = oldRows.get(k);
    const n = newRows.get(k) ?? { race_count: 0, top_start_count: 0, win_count_when_top_start: 0 };
    assert.equal(n.race_count, o.race_count - 1, `${k} の母数は1走減る`);
    assert.equal(n.top_start_count, o.top_start_count, `${k} のトップスタートは変わらない`);
    assert.equal(n.win_count_when_top_start, o.win_count_when_top_start, `${k} のトップスタート時の1着は変わらない`);
  }
  assert.ok([...newRows.keys()].every((k) => oldRows.has(k)), "facts だけに出る行は無い");
  // 場面が効いていること（トップスタートと、その時の1着が数えられている）
  assert.equal(newRows.get("1-1").top_start_count, 6); // 場面 1・3・5・6・7・8
  assert.equal(newRows.get("1-1").win_count_when_top_start, 3); // 1・5・8（6 は不成立、7 は結果なし、3 は2号艇が1着）
  assert.equal(newRows.get("1-2").top_start_count, 1);
  assert.equal(newRows.get("1-2").win_count_when_top_start, 0);
  assert.equal(newRows.get("1-4").top_start_count, 0);
});

test("歯止めは今日の線で数え、行の読みは窓の日以降・着欄あり・不成立を外す", async () => {
  const c = fakeClient(FACTS);
  await fetchTopStartInputsFromFacts(c, SINCE, TODAY);
  const heads = c.calls.filter((x) => x.head);
  assert.deepEqual(heads.map((x) => x.table), ["races", "race_facts", "race_entries", "run_facts"]);
  assert.deepEqual(heads[0].ops, [["gte", "race_date", SINCE], ["lte", "race_date", TODAY]]);
  assert.deepEqual(heads[2].ops, [["gte", "race_id", SINCE], ["lt", "race_id", `${TODAY}-99`]]);
  const reads = c.calls.filter((x) => !x.head);
  assert.deepEqual(reads.map((x) => [x.table, x.ops]), [
    ["run_facts", [["gte", "race_id", SINCE], ["not", "finish_mark", "is", null]]],
    ["race_facts", [["eq", "has_result", true], ["or", NOT_NO_RACE_FILTER], ["gte", "race_id", SINCE]]],
  ]);
});

test("race_facts か run_facts が窓を埋めていなければ、行を読まずに throw", async () => {
  for (const [table, re] of [["race_facts", /race_facts が窓を埋めていない/], ["run_facts", /run_facts が窓を埋めていない/]]) {
    const c = fakeClient({ ...FACTS, [table]: FACTS[table].slice(1) });
    await assert.rejects(fetchTopStartInputsFromFacts(c, SINCE, TODAY), re);
    assert.ok(!c.calls.some((x) => !x.head), `${table} が欠けたら行を読まない`);
  }
});

test("翌日の出走表が races・race_entries に入っていても止まらない", async () => {
  const next = "2026-12-04-01-01";
  const c = fakeClient({
    ...FACTS,
    races: [...FACTS.races, { race_id: next, race_date: "2026-12-04" }],
    race_entries: [...FACTS.race_entries, { race_id: next, boat_number: 1 }],
  });
  await fetchTopStartInputsFromFacts(c, SINCE, TODAY);
});

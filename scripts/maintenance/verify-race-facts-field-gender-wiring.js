// facts の書き手の流れ（kb の CLI の runKbFacts・main の Cron の runRaceFactsMainJob）が racer_sex を起動に1回だけ読み、field_gender の組み立てへ渡し、読みの失敗と0行を例外にすることを守る（data-gaps plan.md §3.2）
// - kb・main とも、窓が2つでも loadRacerSex は1回。書く行の field_gender は、読んだ性別（と main は race_start_timings）を渡した組み立てと同じ
//   （値の規則そのもの＝female・mixed・欠場を除くは verify-race-facts-field-gender.js が見る。ここは渡すかだけ）
// - loadRacerSex（racer_sex を登番 → 性別の Map にする）: 並び順つきで読む。失敗・0行は例外（field_gender を黙って全て NULL にしない）
// - 本番の deps（mainJobDeps）が loadRacerSex を持つ
// 外部接続なし（読み書きは偽の関数・偽のクライアント）
import assert from "node:assert/strict";
import { buildKbRaceFact } from "../lib/raceFactsKb.js";
import { buildMainRaceFact } from "../lib/raceFactsMain.js";
import { runKbFacts } from "../lib/raceFactsKbJob.js";
import { buildMainWindowRows, loadRacerSex, mainJobDeps, runRaceFactsMainJob } from "../lib/raceFactsMainJob.js";

const SEX = new Map([[1, 2], [2, 2], [3, 1]]);
const countingLoader = () => {
  const calls = { n: 0 };
  return { calls, load: async () => { calls.n += 1; return SEX; } };
};
const gendersOf = (plans) => plans.flatMap((p) => p.raceRows.map((r) => [r.race_id, r.field_gender]));

// kb: 半月の窓が2つ。1つ目は女子2人、2つ目は女子と男子
const kbRace = (id) => ({ race_id: id, race_date: id.slice(0, 10), venue_code: Number(id.slice(11, 13)), race_number: Number(id.slice(14, 16)), stage: "予選", has_result: true });
const kbWindow = (id, racers) => ({
  races: [kbRace(id)],
  boats: racers.map((racer, i) => ({ race_id: id, boat_number: i + 1, racer_id: racer, finish_raw: `0${i + 1}` })),
  venueDays: [],
});
const kbWindows = { "2024-12-01": kbWindow("2024-12-05-07-01", [1, 2]), "2024-12-16": kbWindow("2024-12-20-07-01", [1, 3]) };
const kb = countingLoader();
const kbPlans = [];
await runKbFacts({
  ranges: [{ from: "2024-12-01", to: "2024-12-16" }, { from: "2024-12-16", to: "2025-01-01" }],
  overrides: { raceIds: [], grades: [] },
  loadRacerSex: kb.load,
  fetchWindow: async (range) => kbWindows[range.from],
  fetchExistingKeys: async () => ({ race: [], run: [] }),
  writeWindow: async (plan) => { kbPlans.push(plan); return { written: 0 }; },
  log: () => {},
});
assert.equal(kb.calls.n, 1, "kb: racer_sex は起動に1回");
const kbWant = (id) => buildKbRaceFact(kbWindows[id === "2024-12-05-07-01" ? "2024-12-01" : "2024-12-16"].races[0], null,
  { grade: null, seriesKind: null, boats: kbWindows[id === "2024-12-05-07-01" ? "2024-12-01" : "2024-12-16"].boats, sexById: SEX }).field_gender;
assert.deepEqual(gendersOf(kbPlans), [["2024-12-05-07-01", kbWant("2024-12-05-07-01")], ["2024-12-20-07-01", kbWant("2024-12-20-07-01")]],
  "kb: 読んだ性別を組み立てへ渡す");

// main: 窓は前日と当日＋夜の古い半月の2つ。2号艇（男子）は欠場
const RACE = { race_id: "2026-11-26-18-01", race_date: "2026-11-26", venue_code: 18, race_number: 1, start_time: "10:00:00" };
const MAIN_WINDOW = {
  races: [RACE],
  entries: [{ race_id: RACE.race_id, boat_number: 1, racer_id: 1 }, { race_id: RACE.race_id, boat_number: 2, racer_id: 3 }, { race_id: RACE.race_id, boat_number: 3, racer_id: 2 }],
  results: [], exhibitions: [], conditions: [],
  timings: [{ race_id: RACE.race_id, boat_number: 2, finish_mark: "欠" }],
  seriesOf: () => null,
};
const main = countingLoader();
const mainPlans = [];
const { windows } = await runRaceFactsMainJob({
  today: "2026-11-27", hourJst: 2, cursor: null,
  loadOverrides: async () => ({ raceIds: [], grades: [] }),
  loadRacerSex: main.load,
  fetchWindow: async () => MAIN_WINDOW,
  fetchExistingKeys: async () => ({ race: [], run: [] }),
  writeWindow: async (plan) => { mainPlans.push(plan); return { written: 0 }; },
  log: () => {},
});
assert.equal(windows.length, 2, "夜の起動は窓が2つ");
assert.equal(main.calls.n, 1, "main: racer_sex は起動に1回");
const mainWant = (timings) => buildMainRaceFact({ race: RACE, entries: MAIN_WINDOW.entries, timings, sexById: SEX }).field_gender;
assert.deepEqual(gendersOf(mainPlans), [[RACE.race_id, mainWant(MAIN_WINDOW.timings)], [RACE.race_id, mainWant(MAIN_WINDOW.timings)]], "main: 性別と着欄を組み立てへ渡す");
assert.equal(buildMainWindowRows({ ...MAIN_WINDOW, timings: [] }, new Map(), new Map(), SEX).raceRows[0].field_gender, mainWant([]));

// loadRacerSex: 偽のクライアント（from → select → range → order → await で {data, error}）
const fakeClient = (pages, calls = []) => ({
  from: (table) => {
    const q = {
      select: () => q,
      range: () => q,
      order: (c) => { calls.push([table, c]); return q; },
      then: (ok) => ok(pages.shift() ?? { data: [], error: null }),
    };
    return q;
  },
});
const calls = [];
const got = await loadRacerSex(fakeClient([{ data: [{ racer_id: 4001, sex: 2 }, { racer_id: 4002, sex: 1 }], error: null }], calls));
assert.deepEqual([...got], [[4001, 2], [4002, 1]]);
assert.deepEqual(calls, [["racer_sex", "racer_id"]], "racer_sex を登番の順で読む");
await assert.rejects(loadRacerSex(fakeClient([{ data: [], error: null }])), /racer_sex が0行/);
await assert.rejects(loadRacerSex(fakeClient([{ data: null, error: { message: "boom" } }])), /racer_sex取得エラー: boom/);
assert.equal(typeof mainJobDeps(fakeClient([]), { dryRun: true }).loadRacerSex, "function", "本番の deps が racer_sex を読む");

console.log("verify-race-facts-field-gender-wiring: OK");

#!/usr/bin/env node
/**
 * 「今日走る新人」で、締切を過ぎた新人の走を消さずに着つきで返す（src/pure/outerAlertRookieToday.js の listRookiesClosed・rookieResultLabel）ことを守る。
 * DB・ネットワークは使わない（純粋関数を直に呼ぶ）。オーナー 2026-12-15「締め切りすぎた後も結果を表示」。
 *
 * 確かめること:
 *   - 締切を過ぎた走は1走1行で、新しい締切が上。締切前・中止のレースは入れない。今日でない（nowHHMM が null）は空
 *   - 着の札: 結果の行が無い走は「未確定」、結果にその艇が無い走は「着なし」、あれば「N着」
 *   - 締切前の一覧（listRookiesToday）は今までどおり、走り終えた新人を出さない
 */
import assert from "node:assert/strict";
import { listRookiesClosed, listRookiesToday, rookieResultLabel } from "../../src/pure/outerAlertRookieToday.js";

const race = (venue_code, race_number, start_time, cancelled = false) => ({ venue_code, race_number, start_time, cancelled });
const races = new Map([
  ["A1", race(1, 1, "10:00:00")],
  ["A2", race(1, 9, "13:30:00")],
  ["B1", race(2, 3, "11:00:00")],
  ["C1", race(3, 4, "11:30:00", true)],
  ["D1", race(4, 2, "09:30:00")],
]);
const ent = (pairs) => new Map(pairs.map(([id, boat]) => [id, { boat, name: `選手${boat}`, grade: "B2" }]));
const entriesByRacer = new Map([
  [1, ent([["A1", 3], ["A2", 5]])],
  [2, ent([["B1", 4]])],
  [3, ent([["C1", 2]])],
  [4, ent([["D1", 6]])],
]);
const row = (racer_id, race_ids) => ({ racer_id, first_run_date: "2026-01-05", runs_before: 10, monthly_top3: [], race_ids });
const rows = [row(1, ["A1", "A2"]), row(2, ["B1"]), row(3, ["C1"]), row(4, ["D1"])];
const finish = new Map([
  ["A1", new Map([[3, 2], [1, 1]])],
  ["D1", new Map([[1, 1], [2, 2]])], // 6号艇の着が無い（失格・欠場等）
]);

const closed = listRookiesClosed(rows, races, entriesByRacer, "12:00", [], "2026-12-15", finish);
assert.deepEqual(
  closed.map((it) => [it.racer_id, it.race_id, it.start_time, it.result]),
  [
    [2, "B1", "11:00", "未確定"], // 結果の行が無い
    [1, "A1", "10:00", "2着"],
    [4, "D1", "09:30", "着なし"],
  ],
);
assert.equal(closed[0].series.length, 6);

// 締切前の行は入らず、全部の締切の後なら新人1人ずつが全て出る。今日でない面は空
assert.equal(listRookiesClosed(rows, races, entriesByRacer, "23:00", [], "2026-12-15", finish).length, 4 - 1 + 1); // A1・A2・B1・D1（C1は中止）
assert.deepEqual(listRookiesClosed(rows, races, entriesByRacer, null, [], "2026-12-15", finish), []);

// 締切前の一覧は今までどおり（走り終えた新人 2・4 は出さない）
assert.deepEqual(
  listRookiesToday(rows, races, entriesByRacer, "12:00", [], "2026-12-15").map((it) => it.race_id),
  ["A2"],
);

assert.equal(rookieResultLabel("X", 1, finish), "未確定");
assert.equal(rookieResultLabel("A1", 3, finish), "2着");
assert.equal(rookieResultLabel("A1", 6, finish), "着なし");

console.log("verify-outer-alert-rookie-closed: ok");

#!/usr/bin/env node
/**
 * 5号艇・6号艇アラート（外枠が絡みやすいレース）の画面の組み立て（src/pure/outerAlert.js）が、一覧・結果・直近の集計を spec FR-1 どおりに作ることを守る。
 * DB・ネットワークは使わない（純粋関数を直に呼ぶ）。行の形は docs/design/outer-boats-alert/db-draft.md の outer_alert_predictions・outer_alert_daily。
 *
 * 確かめること:
 *   - アラートは帯のある艇だけ。帯の実績は manifest の写し（src/pure/outerAlertBands.js）を引き、範囲の外の帯は RangeError（「0件」にしない）
 *   - 中止のレース・欠場の艇がいるレースは一覧から外す。並びは締切の早い順、同じ時刻は race_id・艇番の順
 *   - 締切の前と後の分け方（今日でなければ全部が締切の後）と、締切の前の艇ごとの件数
 *   - 結果: 着の無いレースは pending で分母に入れない。完走しなかった艇は3着内でない側。1〜3着が hit
 *   - 昨日の結果: alerts の excluded の行は外す。pos null（着なし）は3着内でない側、1〜6・null 以外の pos は RangeError。race_id から場・R。不正な行は RangeError
 *   - 直近の集計: 件数と率（全レースの率も）を出し、30日そろうまでは full=false。窓より古い日は入れない。欠けた艇は RangeError
 */
import assert from "node:assert/strict";
import { judgeAlerts, listAlerts, resultsFromDaily, splitByDeadline, summarizeRecent } from "../../src/pure/outerAlert.js";
import { OUTER_ALERT_BAND_PAST } from "../../src/pure/outerAlertBands.js";

const pred = (race_id, a5, a6) => ({ race_id, racer_ids: [1, 2, 3, 4, 5005, 5006], alert5_band: a5, alert6_band: a6 });
const race = (venue_code, race_number, start_time, cancelled = false) => ({ venue_code, race_number, start_time, cancelled });

const predictions = [
  pred("2026-12-10-04-07", 2, null),
  pred("2026-12-10-02-04", null, 0),
  pred("2026-12-10-03-05", 1, 2), // 同じレースで両方
  pred("2026-12-10-05-01", null, null), // アラートなし
  pred("2026-12-10-06-03", 0, null), // 中止
  pred("2026-12-10-07-02", null, 1), // 欠場
];
const races = new Map([
  ["2026-12-10-04-07", race(4, 7, "13:47:00")],
  ["2026-12-10-02-04", race(2, 4, "12:14:00")],
  ["2026-12-10-03-05", race(3, 5, "12:14:00")],
  ["2026-12-10-05-01", race(5, 1, "10:00:00")],
  ["2026-12-10-06-03", race(6, 3, "11:00:00", true)],
  ["2026-12-10-07-02", race(7, 2, "11:30:00")],
]);
const items = listAlerts({ predictions, races, absentRaceIds: new Set(["2026-12-10-07-02"]) });
assert.deepEqual(
  items.map((i) => [i.race_id, i.boat, i.start_time]),
  [
    ["2026-12-10-02-04", 6, "12:14"],
    ["2026-12-10-03-05", 5, "12:14"],
    ["2026-12-10-03-05", 6, "12:14"],
    ["2026-12-10-04-07", 5, "13:47"],
  ],
);
assert.deepEqual(items[0].past, OUTER_ALERT_BAND_PAST[6][0]);
assert.deepEqual(items[3].past, { n: 1786, hit: 1378 });
assert.equal(items[1].racer_id, 5005);
assert.equal(items[0].racer_id, 5006);
assert.throws(
  () => listAlerts({ predictions: [pred("2026-12-10-04-07", 3, null)], races, absentRaceIds: new Set() }),
  RangeError,
);

const s = splitByDeadline(items, "12:14");
assert.deepEqual([s.open.length, s.closed.length, s.openByBoat], [1, 3, { 5: 1, 6: 0 }]);
assert.deepEqual(splitByDeadline(items, "09:00").openByBoat, { 5: 2, 6: 2 });
assert.equal(splitByDeadline(items, null).open.length, 0); // 昨日の一覧は全部が締切の後

const finish = new Map([
  ["2026-12-10-02-04", new Map([[6, 3]])],
  ["2026-12-10-03-05", new Map([[5, 4], [6, null]])], // 6号艇は完走せず
]);
const j = judgeAlerts(items, finish);
assert.deepEqual([j.n, j.hit, j.pending], [3, 1, 1]);
assert.deepEqual(j.rows.map((r) => [r.boat, r.rank, r.top3]), [[6, 3, true], [5, 4, false], [6, null, false]]);

const day = (race_date, a5, a6) => ({
  race_date,
  boats: { 5: { all_n: 150, all_top3: 54, alert_n: a5[0], alert_top3: a5[1] }, 6: { all_n: 150, all_top3: 39, alert_n: a6[0], alert_top3: a6[1] } },
});
const short = summarizeRecent([day("2026-12-09", [8, 6], [9, 5]), day("2026-12-08", [10, 7], [7, 5])]);
assert.deepEqual([short.days, short.from, short.to, short.full], [2, "2026-12-08", "2026-12-09", false]);
assert.deepEqual(short.boats[5], { n: 18, hit: 13, rate: 13 / 18, baseRate: 108 / 300 });
const month = Array.from({ length: 31 }, (_, k) => {
  const d = new Date(Date.UTC(2026, 11, 9 - k)).toISOString().slice(0, 10);
  return k === 30 ? day(d, [100, 0], [100, 0]) : day(d, [10, 7], [10, 6]); // 31日目は窓の外
});
const full = summarizeRecent(month);
assert.deepEqual([full.days, full.full, full.from], [30, true, "2026-11-10"]);
assert.deepEqual([full.boats[5].n, full.boats[5].hit, full.boats[5].rate], [300, 210, 0.7]);
assert.equal(full.boats[6].baseRate, 0.26);
assert.throws(() => summarizeRecent([{ race_date: "2026-12-09", boats: { 5: day("x", [1, 1], [1, 1]).boats[5] } }]), RangeError);
assert.deepEqual(summarizeRecent([]).boats[5], { n: 0, hit: 0, rate: null, baseRate: null });

const yres = resultsFromDaily({
  race_date: "2026-12-09",
  alerts: [
    { race_id: "2026-12-09-04-03", boat: 5, band: 2, pos: 2, excluded: false },
    { race_id: "2026-12-09-02-08", boat: 6, band: 0, pos: null, excluded: false },
    { race_id: "2026-12-09-02-08", boat: 5, band: 1, pos: 3, excluded: false },
    { race_id: "2026-12-09-12-01", boat: 5, band: 0, pos: 1, excluded: true },
  ],
});
assert.deepEqual([yres.n, yres.hit], [3, 2]);
assert.deepEqual(yres.rows.map((r) => [r.venue_code, r.race_number, r.boat, r.rank, r.top3]), [[2, 8, 5, 3, true], [2, 8, 6, null, false], [4, 3, 5, 2, true]]);
assert.equal(resultsFromDaily(null), null);
assert.throws(() => resultsFromDaily({ race_date: "d", alerts: [{ race_id: "x", boat: 5, band: 0, pos: 1, excluded: false }] }), RangeError);
assert.throws(() => resultsFromDaily({ race_date: "d", alerts: null }), RangeError);
assert.throws(() => resultsFromDaily({ race_date: "d", alerts: [{ race_id: "2026-12-09-04-03", boat: 5, band: 0, pos: 7, excluded: false }] }), RangeError);

console.log("verify-outer-alert-view: OK");

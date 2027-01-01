/**
 * 展示後の画面の組み立て（src/pure/outerAlertLiveView.js・exhibitionStoryInput.js）: 差し替える値・アラートの線・取得の結果の読み替え。
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { LIVE_ALERT_BASE, LIVE_ALERT_LINES, LIVE_ALERT_RECORD, LIVE_ALERT_LINES_BY_VERSION, LIVE_ALERT_RECORDS, liveAlertOn, liveMarks, liveMergedRow, liveRecordOf } from "../../src/pure/outerAlertLiveView.js";
import { exhibitionNotice, meetRanksOf, storyInput, weatherOfLive, weatherOfRace } from "../../src/pure/exhibitionStoryInput.js";
import { LATE_COLS } from "../../src/pure/outerAlertLiveFeatures.js";
import { alertKey, liveDayOf, liveOnlyItems } from "../../src/pure/outerAlertLiveDay.js";
import { OUTER_ALERT_LIVE_FROM, OUTER_ALERT_LIVE_PUBLIC, isOuterAlertLiveEnabled } from "../../src/config/featureFlags.js";
import { rankedTrifecta } from "../../src/pure/outerAlertTrifecta.js";

// 展示後の線は朝の manifest とは別に持つ。見込み（0〜1）で、5号艇と6号艇の両方
// 線と成績は数え直しの結果の組（片方だけ替えない）
assert.deepEqual(LIVE_ALERT_LINES, { 5: 0.6618316671230696, 6: 0.596083577058681 });
assert.deepEqual(LIVE_ALERT_RECORD, { 5: { n: 5413, hit: 3940 }, 6: { n: 5540, hit: 3791 } });
assert.deepEqual(LIVE_ALERT_BASE, { 5: { n: 83577, hit: 31836 }, 6: { n: 79668, hit: 24183 } });

const tri = Array(120).fill(1 / 120);
const morning = { racer_ids: [1, 2, 3, 4, 5, 6], p_top3: Array(6).fill(0.5), p_top3_rookie: null, alert6_band: 2 };
const live = {
  live_model_version: "live1",
  racer_ids: [1, 2, 3, 4, 5, 6],
  p_win: Array(6).fill(1 / 6),
  p_top2: Array(6).fill(0.4),
  p_top3: [0.9, 0.6, 0.5, 0.4, LIVE_ALERT_LINES[5], 0.59],
  p_trifecta: tri,
  wx_src: "prev_result",
  x_late: { cols: [...LATE_COLS], rows: [[6.8, 1, 0, 0, 0, 4, 3, 2]] },
};

const merged = liveMergedRow(morning, live);
assert.equal(merged.applied, true);
assert.equal(merged.row.p_top3, live.p_top3);
assert.equal(merged.row.alert6_band, 2, "帯は朝のまま");
for (const bad of [null, { ...live, racer_ids: [9, 2, 3, 4, 5, 6] }, { ...live, p_trifecta: tri.slice(1) }])
  assert.equal(liveMergedRow(morning, bad).applied, false);

assert.equal(liveAlertOn(morning, live, 5), true, "線ちょうどは付く");
assert.equal(liveAlertOn(morning, live, 6), false);
assert.equal(liveAlertOn({ ...morning, p_top3_rookie: [null, null, null, null, 0.7, null] }, live, 5), false, "新人には付けない");
assert.equal(liveAlertOn(morning, null, 5), null);
for (const version of ["live9", undefined, "toString"])
  assert.equal(liveAlertOn(morning, { ...live, live_model_version: version }, 5), null, "知らない版は、今の線で判定しない");
assert.deepEqual(liveMarks("after", true, morning, live).liveBoats, [5]);
assert.equal(liveMarks("after", true, morning, { ...live, live_model_version: "live9" }).liveBoats, null, "判定できない時は朝の艇の札を残す");
assert.equal(liveRecordOf("live9"), null);
assert.equal(liveRecordOf(undefined), null);
// 今の版（manifest）は、線と成績の両方の表にある
const { version } = JSON.parse(readFileSync(new URL("../lib/outerAlertLiveManifest.json", import.meta.url), "utf8"));
assert.ok(Object.hasOwn(LIVE_ALERT_LINES_BY_VERSION, version), `版 ${version} の線が無い`);
assert.ok(Object.hasOwn(LIVE_ALERT_RECORDS, version), `版 ${version} の過去の成績が無い`);

assert.deepEqual(weatherOfLive(live), { sector: "tail_strong", speed: 4, wave: 3 });
assert.equal(weatherOfLive({ ...live, wx_src: "missing" }), null);
assert.equal(weatherOfLive(null), null);

const rowsOf = (raceId, times) => times.map((t, i) => ({ race_id: raceId, boat_number: i + 1, exhibition_time: t }));
const timeRows = [
  ...rowsOf("2026-12-29-01-03", [6.7, 6.6, 6.8, 6.9, 7.0, 7.1]),
  ...rowsOf("2026-12-28-01-01", [6.9, 6.8, 6.7, 6.6, 6.5, 6.4]),
  ...rowsOf("2026-12-29-01-09", [6.7, null, null, null, 7.0, 7.1]),
];
const runs = ["2026-12-29-01-03", "2026-12-28-01-01", "2026-12-29-01-09"].map((raceId) => ({ raceId, boatNumber: 1 }));
assert.deepEqual(meetRanksOf(runs, timeRows), [{ rank: 6, tied: false }, { rank: 2, tied: false }, null], "古い順。値が5艇未満の走は順位なし");
// 直前情報のこのレースの風。風速が無ければ1つ前のレースの値を使う
assert.equal(weatherOfRace("2026-12-30-09-05", null), null);
assert.equal(weatherOfRace("2026-12-30-09-05", { windSpeed: null }), null);
assert.deepEqual(weatherOfRace("2026-12-30-09-05", { windSpeed: 1, windDirection: "北", waveHeight: 2 }), { sector: "calm_cross", speed: 1, wave: 2 });

const input = storyInput({
  raceId: "2026-12-30-01-05",
  players: [{ number: 1, name: "梶野　学志", grade: "A2" }],
  basics: [{ boat: 1, time: 6.87, startFlag: null, absent: false }],
  entryRows: [{ boat_number: 1, exhibition_course: "2" }],
  original: { kinds: ["一周", "まわり足"], byBoat: { 1: { 一周: 37.1, まわり足: 5.2 } } },
  prevRanks: [[{ rank: 4, tied: false }]],
  live: null,
});
assert.deepEqual([input.raceNo, input.lapLabel, input.weather], [5, "一周", null]);
assert.deepEqual(input.boats[0], {
  name: "梶野", fullName: "梶野　学志", grade: "A2", course: 2, time: 6.87, absent: false, mawari: 5.2, lap: 37.1,
  prevRanks: [{ rank: 4, tied: false }], stFlag: null,
});
assert.deepEqual([input.boats[1].time, input.boats[1].course, input.boats[1].fullName], [null, null, "2号艇"]);

// 一覧の印と、展示後だけに付く艇
const day = liveDayOf(
  [
    { ...morning, race_id: "a", alert5_band: null },
    { ...morning, race_id: "b", alert5_band: null },
  ],
  [{ ...live, race_id: "a" }],
);
assert.deepEqual([...day.on], [[alertKey("a", 5), true], [alertKey("a", 6), false]], "展示後の行が無いレースは印を出さない");
assert.deepEqual(day.liveOnly, [{ race_id: "a", boat: 5 }]);
const races = new Map([["a", { venue_code: 9, race_number: 5, start_time: "23:50:00" }], ["c", { venue_code: 1, race_number: 1, start_time: "10:00:00", cancelled: true }]]);
const only = [...day.liveOnly, { race_id: "c", boat: 5 }, { race_id: "d", boat: 5 }];
assert.deepEqual(liveOnlyItems(only, races, new Set()), [{ race_id: "a", boat: 5, venue_code: 9, race_number: 5, start_time: "23:50", past: null }], "中止と無いレースは外す");
assert.deepEqual(liveOnlyItems(day.liveOnly, races, new Set(["a"])), [], "欠場のレースは外す");

// 展示の前（体重だけの行）は「発表前」、締切の後は「記録なし」
const weightOnly = [1, 2, 3].map((boat) => ({ boat, time: null, st: null, absent: false }));
assert.equal(exhibitionNotice({ basics: weightOnly, entryRows: [{ exhibition_course: null }], closed: false }), "notYet");
assert.equal(exhibitionNotice({ basics: weightOnly, entryRows: [], closed: true }), "noRecord");
assert.equal(exhibitionNotice({ basics: [], entryRows: [], closed: false }), "notYet");
assert.equal(exhibitionNotice({ basics: [], entryRows: [], closed: true }), "noRecord", "行が無くても締切の後は発表前と言わない");
assert.equal(exhibitionNotice({ basics: [{ boat: 1, time: 6.8, st: null, absent: false }], entryRows: [], closed: false }), null);
assert.equal(exhibitionNotice({ basics: weightOnly, entryRows: [{ exhibition_course: 1 }], closed: false }), null, "進入があれば展示の後");
assert.equal(exhibitionNotice({ basics: [{ boat: 1, time: null, st: 0.1, absent: true }], entryRows: [], closed: false }), "notYet", "欠場の艇は見ない");

// 開始日より前は、旗の値に依らず展示後の値を読む条件が立たず、欠場が無ければ3連単は120通りのまま
assert.equal(isOuterAlertLiveEnabled("2026-12-31-01-01"), false);
assert.equal(rankedTrifecta(Array(120).fill(1 / 120)).length, 120);
assert.equal(rankedTrifecta(Array(120).fill(1 / 120), new Set([4])).length, 60);

// 内部確認（?outer_live=1）は覚えて、開始日より前のレースには効かない。?outer_live=0 で戻る
const stored = new Map();
globalThis.localStorage = { getItem: (k) => stored.get(k) ?? null, setItem: (k, v) => stored.set(k, v), removeItem: (k) => stored.delete(k) };
const visit = (search) => (globalThis.window = { location: { search } });
visit("?outer_live=1");
assert.equal(isOuterAlertLiveEnabled(`${OUTER_ALERT_LIVE_FROM}-01-01`), true);
assert.equal(isOuterAlertLiveEnabled("2026-01-01-01-01"), false);
visit("");
assert.equal(isOuterAlertLiveEnabled(`${OUTER_ALERT_LIVE_FROM}-01-01`), true);
visit("?outer_live=0");
assert.equal(isOuterAlertLiveEnabled(`${OUTER_ALERT_LIVE_FROM}-01-01`), OUTER_ALERT_LIVE_PUBLIC);

console.log("verify-outer-alert-live-view: OK");

// 潮位表（気象庁の推算）の読みと締切の時刻の潮位・位相の純関数（src/pure/tide.js）、会場と地点の対応（src/data/tideStations.js）を守る
// - 1行の読み: 毎時・年月日・地点・満潮と干潮（9999 の回は詰める）。書式の違い・毎時の欠け（999）は throw
// - 締切の潮位: 毎時の直線の補い、満潮・干潮の前後30分は high・low、ほかは上げ下げ。23時台は翌日の0時、翌日が無ければ null
// - DB の行の形（time[] は "HH:MM:SS"）に変えて戻しても、同じ値
// - 地点の対応の鍵は venueWaterProfiles の tidal:true の12会場と同じ。代用は鳴門・若松・大村
// 外部接続なし
import assert from "node:assert/strict";
import { parseTideLine, tideAtMinute, toStationDailyRow, fromStationDailyRow, EXTREME_MINUTES } from "../../src/pure/tide.js";
import { TIDE_STATIONS, tideTableUrl } from "../../src/data/tideStations.js";
import { VENUE_WATER_PROFILES } from "../../src/data/venueWaterProfiles.js";

const pad3 = (n) => String(n).padStart(3, " ");
const ext = (xs) => [...xs.map(([hhmm, cm]) => `${hhmm}${pad3(cm)}`), "9999999", "9999999", "9999999", "9999999"].slice(0, 4).join("");
/** 潮位表の1行を作る（hourly は24個、highs・lows は [時刻4桁, cm]） */
const line = (hourly, ymd, st, highs, lows) => `${hourly.map(pad3).join("")}${ymd}${st}${ext(highs)}${ext(lows)}`;

const HOURLY = [100, 90, 80, 70, 60, 55, 60, 70, 80, 90, 100, 120, 140, 150, 145, 130, 110, 90, 70, 60, 58, 65, 80, 95];
const L1 = line(HOURLY, "26 1 1", "TK", [[" 0 0", 100], ["1312", 151]], [[" 518", 54], ["2015", 57]]);
const L2 = line(HOURLY.map((v) => v + 10), "26 1 2", "TK", [["1350", 160]], [[" 600", 64]]);

const d1 = parseTideLine(L1);
assert.equal(d1.date, "2026-01-01", "年月日の空白は0で詰める");
assert.equal(d1.station, "TK");
assert.deepEqual(d1.hourly, HOURLY);
assert.deepEqual(d1.highs, [{ minute: 0, cm: 100 }, { minute: 13 * 60 + 12, cm: 151 }], "9999 の回は詰める");
assert.deepEqual(d1.lows, [{ minute: 5 * 60 + 18, cm: 54 }, { minute: 20 * 60 + 15, cm: 57 }]);
assert.throws(() => parseTideLine(L1.slice(0, 100)), /短い/);
assert.throws(() => parseTideLine(`${L1.slice(0, 30)}999${L1.slice(33)}`), /毎時の潮位が欠けている/);
assert.throws(() => parseTideLine(`${L1.slice(0, 78)}t!${L1.slice(80)}`), /書式が違う/);

// 締切の潮位と位相
const d2 = parseTideLine(L2);
assert.deepEqual(tideAtMinute(d1, d2, 10 * 60 + 30), { cm: 110, phase: "rising" }, "10:30 は 100→120 の中間、満潮から遠い");
assert.deepEqual(tideAtMinute(d1, d2, 16 * 60 + 30), { cm: 100, phase: "falling" });
assert.equal(tideAtMinute(d1, d2, 13 * 60 + 12 - EXTREME_MINUTES).phase, "high", "満潮の30分前は high");
assert.equal(tideAtMinute(d1, d2, 13 * 60 + 12 - EXTREME_MINUTES - 1).phase, "rising", "31分前は上げ潮");
assert.equal(tideAtMinute(d1, d2, 20 * 60 + 15 + EXTREME_MINUTES).phase, "low");
assert.deepEqual(tideAtMinute(d1, d2, 23 * 60 + 30), { cm: 102.5, phase: "rising" }, "23時台は翌日の0時（110）で補う");
assert.equal(tideAtMinute(d1, null, 23 * 60 + 30), null, "翌日が無ければ null（前の日で補わない）");
assert.equal(tideAtMinute(d1, null, 1440), null);
assert.equal(tideAtMinute(null, d2, 600), null);

// DB の行の形を通しても同じ
const row = toStationDailyRow(d1);
assert.deepEqual(row.high_times, ["00:00:00", "13:12:00"]);
assert.deepEqual(row.low_cm, [54, 57]);
assert.equal(row.source, "jma_suisan");
for (const m of [0, 330, 630, 792, 1000, 1215, 1410]) {
  assert.deepEqual(tideAtMinute(fromStationDailyRow(row), fromStationDailyRow(toStationDailyRow(d2)), m), tideAtMinute(d1, d2, m), `${m}分`);
}

// 地点の対応
const tidal = Object.entries(VENUE_WATER_PROFILES).filter(([, p]) => p.tidal).map(([v]) => Number(v)).sort((a, b) => a - b);
assert.deepEqual(Object.keys(TIDE_STATIONS).map(Number).sort((a, b) => a - b), tidal, "鍵は干満差のある12会場");
assert.ok(Object.values(TIDE_STATIONS).every((s) => /^[A-Z0-9]{2}$/.test(s.code) && s.name));
assert.deepEqual(Object.entries(TIDE_STATIONS).filter(([, s]) => s.substitute).map(([v]) => Number(v)), [14, 20, 24], "代用は鳴門・若松・大村");
assert.equal(new Set(Object.values(TIDE_STATIONS).map((s) => s.code)).size, 11, "江戸川と平和島は同じ東京");
assert.equal(tideTableUrl(2027, "TK"), "https://www.data.jma.go.jp/kaiyou/data/db/tide/suisan/txt/2027/TK.txt");

console.log("verify-tide-pure: OK");

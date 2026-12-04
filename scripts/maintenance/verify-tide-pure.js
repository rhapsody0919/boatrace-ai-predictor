// 潮位表（気象庁の推算）の読みと締切の時刻の潮位・位相の純関数（src/pure/tide.js）、会場と地点の対応（src/data/tideStations.js）を守る
// - 1行の読み: 毎時・年月日・地点・満潮と干潮（9999 の回は詰める）。書式の違い・毎時の欠け（999）は throw
// - 締切の潮位: 毎時の直線の補い、満潮・干潮の前後30分は high・low、ほかは上げ下げ。23時台は翌日の0時、翌日が無ければ null
// - DB の行の形（time[] は "HH:MM:SS"）に変えて戻しても、同じ値
// - 地点の対応の鍵は venueWaterProfiles の tidal:true の12会場と同じ。代用は鳴門・若松・大村
// - 画面の見せ方（tideDisplayOf）: 干満差のある会場は地点、無い会場は「干満差なし」（淡水とは限らない）、知らない会場は null
// - 境界: 負の潮位・うるう日・年末・正時・日の最初の満潮・4回の満潮
// 外部接続なし
import assert from "node:assert/strict";
import { parseTideLine, tideAtMinute, toStationDailyRow, fromStationDailyRow, EXTREME_MINUTES } from "../../src/pure/tide.js";
import { TIDE_STATIONS, tideTableUrl, tideDisplayOf } from "../../src/data/tideStations.js";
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

// 境界
const L3 = line(HOURLY.map((v) => v - 120), "28 229", "QF", [[" 0 0", -20], [" 6 0", 10], ["12 0", 30], ["18 0", 25]], [[" 3 0", -40]]);
const d3 = parseTideLine(L3);
assert.equal(d3.date, "2028-02-29", "うるう日");
assert.equal(d3.hourly[4], -60, "負の潮位");
assert.equal(d3.highs.length, 4, "満潮は4回まで読む");
assert.deepEqual(d3.highs.map((x) => x.cm), [-20, 10, 30, 25]);
assert.equal(d3.lows[0].cm, -40);
assert.equal(parseTideLine(line(HOURLY, "251231", "NS", [], [])).date, "2025-12-31", "年末");
assert.deepEqual(parseTideLine(line(HOURLY, "251231", "NS", [], [])).highs, [], "満潮の無い日（全部 9999）");
assert.deepEqual(tideAtMinute(d1, d2, 11 * 60), { cm: 120, phase: "rising" }, "正時はその時の値");
assert.equal(tideAtMinute(d1, d2, 0).phase, "high", "日の最初（0:00）の満潮");
assert.equal(tideAtMinute(d1, d2, EXTREME_MINUTES).phase, "high");
assert.equal(tideAtMinute(d1, d2, EXTREME_MINUTES + 1).phase, "falling", "0:31 は満潮の後の下げ潮");
assert.equal(fromStationDailyRow(null), null);
assert.deepEqual(fromStationDailyRow({ hourly_cm: HOURLY }).highs, [], "満潮・干潮の列が無い行は空");
assert.equal(EXTREME_MINUTES, 30);

// 画面の見せ方と、干満差の正本（venueWaterProfiles）
const NAMES = { 3: "東京", 4: "東京", 6: "舞阪", 14: "小松島", 15: "多度津", 16: "与島", 17: "広島", 18: "徳山", 19: "長府", 20: "砂津", 22: "博多", 24: "長崎" };
for (let v = 1; v <= 24; v += 1) {
  const p = VENUE_WATER_PROFILES[v];
  assert.ok(["fresh", "brackish", "sea"].includes(p.waterType), `${v} の水質の語`);
  assert.equal(typeof p.tidal, "boolean");
  const t = tideDisplayOf(v);
  if (p.tidal) {
    assert.equal(t.kind, "tidal");
    assert.equal(t.station.name, NAMES[v], `${v} の地点の名前`);
    assert.notEqual(p.waterType, "fresh", `${v} は干満差があるので淡水でない`);
  } else {
    assert.deepEqual(t, { kind: "none" }, `${v} は干満差なし`);
  }
}
assert.deepEqual([7, 8, 9].map((v) => [VENUE_WATER_PROFILES[v].waterType, tideDisplayOf(v).kind]), [["brackish", "none"], ["sea", "none"], ["brackish", "none"]], "蒲郡・常滑・津は淡水でないが干満差なし");
assert.equal(tideDisplayOf(25), null);
assert.equal(tideDisplayOf(0), null);
assert.equal(Object.keys(VENUE_WATER_PROFILES).length, 24);

console.log("verify-tide-pure: OK");

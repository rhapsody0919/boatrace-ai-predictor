// 会場ページ「潮と成績」の見せる値（src/pure/tideVenueView.js）を守る: 表の行・注の差・期間、今日の潮の満潮干潮と上げ潮の時間帯
// - 表: まくり → 1コースの1着率の順、上げ潮・下げ潮の行は JSON の値と bold をそのまま。JSON に無い会場は null、行の欠けは throw
// - 注: 差は符号つき（+・−・±）で上げ潮／下げ潮の順。期間の終わりは toExclusive の前日、始まりは年月
// - 棒の目盛り: 最大の率の1.25倍を10の単位に切り上げ、10〜100
// - 今日の潮の時間帯: 上げ潮と下げ潮を時刻の順に（上げ潮だけにしない。満潮・干潮の前後30分はどちらにも入れない）
// - 今日の潮: 締切の最初と最後の間（両端を含む）の満潮・干潮だけ、時刻の順。上げ潮の時間帯は満潮・干潮の前後30分を除き、最後の締切で閉じる
// - 締切の時刻は "HH:MM" と "HH:MM:SS" を読み、読めない物は捨てる。潮位の行か締切が無ければ null
// 外部接続なし
import assert from "node:assert/strict";
import { tideVenueView, todayTide, barScaleMax, signedPt, minuteOfClock, TIDE_METRICS } from "../../src/pure/tideVenueView.js";

// --- 符号つきの差
assert.equal(signedPt(1.5), "+1.5");
assert.equal(signedPt(-2.3), "−2.3", "負は全角でない数学の − で");
assert.equal(signedPt(0), "±0.0");
assert.equal(signedPt(-0.04), "−0.0", "丸めて0でも向きは元の値の符号");
assert.equal(signedPt(null), "");
assert.equal(signedPt(undefined), "");

// --- 表
const row = (n, rate, diff, adjDiff, lateDiff, bold) => ({ n, rate, diff, adjDiff, lateDiff, bold });
const STATS = {
  period: { from: "2020-02-01", toExclusive: "2025-12-03" },
  venues: {
    3: {
      station: "TK",
      aucMeasured: true,
      metrics: {
        c1win: { n: 12376, rate: 46.2, rows: { rising: row(7180, 44.6, -1.7, -0.7, -0.2, false), falling: row(3339, 48.4, 2.2, 1.3, 0.5, false) } },
        makuri: { n: 12376, rate: 19.1, rows: { rising: row(7180, 20.6, 1.5, 1.4, 0.8, true), falling: row(3339, 16.8, -2.3, -2.4, -2, true) } },
      },
    },
    4: {
      station: "TK",
      metrics: {
        c1win: { n: 10, rate: 50, rows: { rising: row(4, 50, 0, 0, 0, false), falling: row(4, 50, 0, 0, 0, false) } },
        makuri: { n: 10, rate: 20, rows: { rising: row(4, 25, 5, 1, 1, false), falling: row(4, 25, 5, 1, 1, false) } },
      },
    },
    14: {
      station: "KM",
      metrics: {
        c1win: { n: 1, rate: 1, rows: { rising: row(1, 1, 0, 0, 0, false), falling: row(1, 1, 0, 0, 0, false) } },
        makuri: { n: 1, rate: 1, rows: { rising: row(1, 1, 0, 0, 0, false) } },
      },
    },
    6: { station: "MI", metrics: { makuri: { n: 1, rate: 1, rows: { rising: row(1, 1, 0, 0, 0, false), falling: row(1, 1, 0, 0, 0, false) } } } },
  },
};

const v3 = tideVenueView(STATS, 3);
assert.deepEqual(TIDE_METRICS, ["makuri", "c1win"]);
assert.deepEqual(v3.metrics.map((m) => m.key), ["makuri", "c1win"], "まくりが先");
assert.deepEqual(v3.metrics[0], {
  key: "makuri",
  n: 12376,
  rate: 19.1,
  rows: [
    { phase: "rising", n: 7180, rate: 20.6, diff: 1.5, adjDiff: 1.4, lateDiff: 0.8, bold: true },
    { phase: "falling", n: 3339, rate: 16.8, diff: -2.3, adjDiff: -2.4, lateDiff: -2, bold: true },
  ],
});
assert.equal(v3.metrics[1].rows[0].bold, false, "bold は JSON のまま");
assert.deepEqual(v3.period, { from: "2020-02", to: "2025-12-02" });
assert.equal(v3.station, "TK");
assert.equal(v3.aucMeasured, true);
assert.deepEqual(v3.note, {
  c1Raw: "−1.7／+2.2",
  c1Adj: "−0.7／+1.3",
  c1Late: "−0.2／+0.5",
  mkAdj: "+1.4／−2.4",
  mkLate: "+0.8／−2.0",
});
assert.equal(tideVenueView(STATS, "04").aucMeasured, false, "aucMeasured が無ければ測っていない");
assert.equal(tideVenueView(STATS, "04").note.c1Raw, "±0.0／±0.0");
assert.equal(tideVenueView(STATS, 1), null, "干満差の無い会場は null");
assert.equal(tideVenueView(null, 3), null);
assert.throws(() => tideVenueView(STATS, 6), /c1win の行が無い/);
assert.throws(() => tideVenueView(STATS, 14), /makuri の行が無い/, "下げ潮の行の欠けも throw");
assert.equal(tideVenueView({ ...STATS, period: { from: "2020-03-01", toExclusive: "2024-03-01" } }, 3).period.to, "2024-02-29", "うるう年の月の境");

// --- 棒の目盛り
assert.equal(barScaleMax(v3.metrics[0]), 30, "まくり 20.6% → 25.75 → 30");
assert.equal(barScaleMax(v3.metrics[1]), 70, "1コース 48.4% → 60.5 → 70");
assert.equal(barScaleMax({ rate: 0, rows: [{ rate: 0 }] }), 10, "下限は10（率が0でも棒の幅が0で割れない）");
assert.equal(barScaleMax({ rate: 90, rows: [{ rate: 95 }] }), 100, "上限は100");
assert.equal(barScaleMax({ rate: 40, rows: [{ rate: 8 }] }), 50, "全体の率も見る");

// --- 時刻
assert.equal(minuteOfClock("10:49"), 649);
assert.equal(minuteOfClock("08:05:00"), 485);
assert.equal(minuteOfClock("8:05"), 485);
assert.equal(minuteOfClock(""), null);
assert.equal(minuteOfClock(null), null);
assert.equal(minuteOfClock("未定"), null);

// --- 今日の潮
const HOURLY = [100, 90, 80, 70, 60, 55, 60, 70, 80, 90, 100, 120, 140, 150, 145, 130, 110, 90, 70, 60, 58, 65, 80, 95];
const DAY_A = { hourly: HOURLY, highs: [{ minute: 0 }, { minute: 13 * 60 + 12 }], lows: [{ minute: 5 * 60 + 18 }, { minute: 20 * 60 + 15 }] };
assert.deepEqual(todayTide(DAY_A, null, ["13:00", "10:30", "17:00", null, "未定"]), {
  events: [{ kind: "high", clock: "13:12" }],
  windows: [{ phase: "rising", from: "10:30", to: "12:41" }, { phase: "falling", from: "13:43", to: "17:00" }],
  risingWindows: [{ from: "10:30", to: "12:41" }],
}, "締切の外の満潮（0:00）・干潮（5:18・20:15）は出さない。満潮の31分前までが上げ潮");

assert.deepEqual(todayTide(DAY_A, null, ["05:00", "20:30"]).events, [
  { kind: "low", clock: "05:18" },
  { kind: "high", clock: "13:12" },
  { kind: "low", clock: "20:15" },
], "満潮・干潮をまぜて時刻の順");

const B = [50, 50, 50, 50, 50, 50, 50, 50, 50, 60, 70, 80, 90, 80, 70, 60, 70, 80, 90, 100, 100, 100, 100, 100];
const DAY_B = { hourly: B, highs: [{ minute: 12 * 60 }], lows: [{ minute: 15 * 60 }] };
assert.deepEqual(todayTide(DAY_B, null, ["09:00:00", "18:00:00", "12:00:00"]), {
  events: [{ kind: "high", clock: "12:00" }, { kind: "low", clock: "15:00" }],
  windows: [
    { phase: "rising", from: "09:00", to: "11:29" },
    { phase: "falling", from: "12:31", to: "14:29" },
    { phase: "rising", from: "15:31", to: "18:00" },
  ],
  risingWindows: [{ from: "09:00", to: "11:29" }, { from: "15:31", to: "18:00" }],
}, "上げ潮が2つ。最後の締切で閉じる");
assert.deepEqual(todayTide(DAY_B, null, ["12:00", "15:00"]), {
  events: [{ kind: "high", clock: "12:00" }, { kind: "low", clock: "15:00" }],
  windows: [{ phase: "falling", from: "12:31", to: "14:29" }],
  risingWindows: [],
}, "両端の時刻の満潮・干潮も入る。上げ潮が無ければ空");
assert.equal(todayTide(null, null, ["10:00"]), null, "潮位の行が無い");
assert.equal(todayTide(DAY_A, null, []), null, "締切が無い");
assert.equal(todayTide(DAY_A, null, ["未定"]), null);
assert.equal(todayTide(DAY_A, null, undefined), null);
assert.deepEqual(todayTide(DAY_A, null, new Map([[1, "10:30"], [2, "10:31"]]).values()).risingWindows, [{ from: "10:30", to: "10:31" }], "Map の値も読む");

console.log("verify-tide-venue-view: ok");

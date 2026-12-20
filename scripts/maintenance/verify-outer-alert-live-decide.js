// 締切前の再予想（5・6号艇アラート、ADR-0117）の書く・待つ・書かないの判定、R−1 の気象の出所（結果ページ→「(R−1)R時点」→無し、1R は常に欠け、R−1 の発走前の値は使わない）、書く行（120組の並び・2着内と3着内・cond_top が朝の predict.py と同じ形）が決めたとおりであること
import assert from "node:assert/strict";
import {
  LIVE_TIMING, TRIFECTA_KEYS, condTop, deadlineMs, liveDecision, liveRow, morningMatrix, previousRaceWeather,
} from "../../src/pure/outerAlertLiveDecide.js";

// 朝の34列（scripts/ml/outer_alert/features.py の M2_COLS。x_morning の cols はこの並びでなければならない）
const MORNING_COLS = [
  "boat", "nwr", "nwr_minus_b1", "nwr_rank", "cls", "v", "lwr", "m2", "age", "grade", "sd", "stage", "fixed_course", "female", "rookie",
  "days_since_debut", "maezuke", "form", "n_a1", "b1_cls", "gap_band", "race_maezuke_max_outer", "n_female", "n_rookie", "venue_boat", "rn",
  "home", "c_n", "c_win", "c_top3", "f6", "st6", "sr_pts", "sr_n",
];

const D = "2026-12-20";
const iso = (hhmm) => new Date(`${D}T${hhmm}:00+09:00`).toISOString();
const close = (a, b, what) => assert.ok(Math.abs(a - b) < 1e-12, `${what}: 期待 ${b}・実際 ${a}`);

// ---- R−1 の気象
const prev = { wind_speed: 3, wave_height: 2, wind_direction: "東", weather_observed_at: iso("10:31") };
const base = { raceDate: D, venueCode: 1, prevStartTime: "10:30:00", currentConditions: null };
// 結果ページ（R−1 の発走予定の後の観測）
let w = previousRaceWeather({ ...base, prevConditions: prev });
assert.deepEqual(w, { src: "prev_result", weather: { windSpeed: 3, waveHeight: 2, windSector: "tail" }, observedAt: iso("10:31") });
// R−1 の発走前の値（直前情報）は使わず、R の「(R−1)R時点」（観測＝R−1 の発走予定）を使う
const cur = { wind_speed: 5, wave_height: 4, wind_direction: "西", weather_observed_at: iso("10:30") };
w = previousRaceWeather({ ...base, prevConditions: { ...prev, weather_observed_at: iso("10:20") }, currentConditions: cur });
assert.equal(w.src, "beforeinfo_prev");
assert.equal(w.weather.windSector, "head_strong");
// R の「HH:MM現在」（R−1 の発走予定と違う）は使わない → まだ無い
assert.equal(previousRaceWeather({ ...base, prevConditions: null, currentConditions: { ...cur, weather_observed_at: iso("10:45") } }), null);
// 値の無い行は使わない
assert.equal(previousRaceWeather({ ...base, prevConditions: { weather_observed_at: iso("10:31") } }), null);
// R−1 が無い（1R）は欠け
assert.deepEqual(previousRaceWeather({ ...base, prevStartTime: null, prevConditions: prev }), { src: "missing", weather: null, observedAt: null });

// ---- 判定
const deadline = deadlineMs(D, "11:00:00");
const min = 60 * 1000;
const ok = {
  now: deadline - 10 * min, deadline, written: false, absent: false,
  morning: { racer_ids: [1, 2, 3, 4, 5, 6], x_morning: { cols: [], rows: [] } },
  racerIds: [1, 2, 3, 4, 5, 6], exTimes: [6.7, 6.8, 6.75, 6.9, 6.8, 6.85], weather: w,
};
assert.deepEqual(liveDecision(ok), { act: "write", reason: "beforeinfo_prev", weather: w });
const why = (patch) => liveDecision({ ...ok, ...patch }).reason;
assert.equal(why({ written: true }), "already_written");
assert.equal(why({ deadline: NaN }), "no_deadline");
assert.equal(why({ now: deadline - LIVE_TIMING.cutoffMinutes * min }), "window_missed");
assert.equal(why({ now: deadline - LIVE_TIMING.cutoffMinutes * min - 1 }), "beforeinfo_prev");
assert.equal(why({ morning: null }), "no_morning_row");
assert.equal(why({ morning: { ...ok.morning, x_morning: null } }), "no_x_morning");
assert.equal(why({ absent: true }), "absent");
assert.equal(why({ racerIds: [1, 2, 3, 4, 5, 7] }), "racer_changed");
assert.equal(liveDecision({ ...ok, exTimes: [6.7, null, 6.75, 6.9, 6.8, 6.85] }).act, "wait");
assert.equal(why({ exTimes: [6.7, 6.8] }), "exhibition");
// 気象がまだ無い: 締切の4分前までは待ち、過ぎたら欠けで書く
assert.deepEqual(liveDecision({ ...ok, weather: null }), { act: "wait", reason: "weather" });
const late = liveDecision({ ...ok, weather: null, now: deadline - LIVE_TIMING.weatherWaitMinutes * min });
assert.equal(late.act, "write");
assert.deepEqual(late.weather, { src: "missing", weather: null, observedAt: null });

// ---- 朝の行列
const rows = Array.from({ length: 6 }, (_, b) => MORNING_COLS.map((c, i) => (i === 3 ? null : b + i)));
const m = morningMatrix({ cols: [...MORNING_COLS], rows });
assert.ok(Number.isNaN(m[0][3]) && m[2][0] === 2);
assert.throws(() => morningMatrix({ cols: MORNING_COLS.slice(1), rows }), /MORNING_COLS と違う/);
assert.throws(() => morningMatrix({ cols: [...MORNING_COLS], rows: rows.slice(1) }), /6艇/);

// ---- 120組の並びと書く行
assert.equal(TRIFECTA_KEYS.length, 120);
assert.equal(TRIFECTA_KEYS[0], "1-2-3");
assert.equal(TRIFECTA_KEYS[1], "1-2-4");
assert.equal(TRIFECTA_KEYS[119], "6-5-4");
// 独立の確率で作った120組（P×Q2×Q3、条件つきは残りで割る）
const p = [0.4, 0.2, 0.15, 0.1, 0.1, 0.05];
const cond = (skip) => p.map((v, b) => (skip.includes(b) ? 0 : v / (1 - skip.reduce((s, c) => s + p[c], 0))));
const q2 = p.map((_, w2) => cond([w2]));
const trifecta = Object.fromEntries(TRIFECTA_KEYS.map((k) => {
  const [a, b, c] = k.split("-").map((x) => Number(x) - 1);
  return [k, p[a] * q2[a][b] * cond([a, b])[c]];
}));
const lateRows = Array.from({ length: 6 }, () => [6.8, 1, 0, 0, 0, NaN, NaN, NaN]);
const row = liveRow({
  raceId: `${D}-01-05`, raceDate: D, racerIds: [1, 2, 3, 4, 5, 6], result: { p, q2, trifecta },
  rookie: [false, true, false, false, false, false], late: lateRows, weather: { src: "missing", weather: null, observedAt: null },
  morningModelVersion: "c1", liveModelVersion: "live1",
});
close(row.p_trifecta.reduce((s, v) => s + v, 0), 1, "120組の和");
close(row.p_trifecta[0], trifecta["1-2-3"], "並びの先頭");
close(row.p_top2.reduce((s, v) => s + v, 0), 2, "2着内の和");
close(row.p_top3.reduce((s, v) => s + v, 0), 3, "3着内の和");
p.forEach((v, b) => assert.ok(v <= row.p_top2[b] + 1e-12 && row.p_top2[b] <= row.p_top3[b] + 1e-12, `${b + 1}号艇 1着 ≤ 2着内 ≤ 3着内`));
assert.deepEqual(row.x_late.rows[0], [6.8, 1, 0, 0, 0, null, null, null]);
assert.equal(row.wx_src, "missing");
assert.equal(row.wx_observed_at, null);
assert.throws(() => liveRow({ ...row, raceId: "x", result: { p, q2, trifecta: {} }, rookie: [], late: lateRows, weather: {} }), /120組がそろっていない/);

// cond_top: 新人（2号艇）を1着から除き、1着の上位3艇＝1・3号艇と、同じ値（4・5号艇）は艇番の小さい4号艇
const ct = row.cond_top;
assert.deepEqual(ct.map((c) => c.first), [1, 3, 4]);
// 1着1号艇: 2着の上位2艇は 2・3号艇（新人は2着・3着には残る）。3着は条件の艇を除いた上位2艇
assert.deepEqual(ct[0].next.map((n) => n.second), [2, 3]);
close(ct[0].next[0].p, q2[0][1], "2着の確率は条件つき");
assert.deepEqual(ct[0].next[0].third.map((t) => t.boat), [3, 4]);
close(ct[0].next[0].third[0].p, cond([0, 1])[2], "3着の確率は条件つき");
// 全員が新人なら null
assert.equal(condTop(p, q2, trifecta, [true, true, true, true, true, true]), null);

console.log("verify-outer-alert-live-decide: OK");

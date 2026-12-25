// 締切前の再予想（ADR-0117）の cron の本体が、DB に x_morning の列か outer_alert_live の表が無い間は何も書かず not_ready を返し、展示がそろったレースだけ木を評価して live でだけ1行書き（shadow は書かない）、書く直前に締切を過ぎたら書かず、全部失敗したら throw すること
import assert from "node:assert/strict";
import { compileModel } from "../../src/pure/lgbmTreeEval.js";
import { createOuterAlertLiveRun, raceState, supabaseIo } from "../lib/outerAlertLive.js";

const COLS = [
  "boat", "nwr", "nwr_minus_b1", "nwr_rank", "cls", "v", "lwr", "m2", "age", "grade", "sd", "stage", "fixed_course", "female", "rookie",
  "days_since_debut", "maezuke", "form", "n_a1", "b1_cls", "gap_band", "race_maezuke_max_outer", "n_female", "n_rookie", "venue_boat", "rn",
  "home", "c_n", "c_win", "c_top3", "f6", "st6", "sr_pts", "sr_n",
];
const leaf = (v, i) => ({ leaf_index: i, leaf_value: v, leaf_count: 10 });
const tree = (a, b) => compileModel({
  objective: "binary sigmoid:1", max_feature_idx: 70, feature_names: [],
  tree_info: [{ tree_structure: { split_feature: 0, threshold: 2.5, decision_type: "<=", default_left: true, missing_type: "None", internal_count: 20, left_child: leaf(a, 0), right_child: leaf(b, 1) } }],
});
const models = { version: "live1", win: tree(1, -1), s2: [tree(0.5, -0.5)], s3: [tree(0.2, -0.2)] };

const D = "2026-12-20";
const id = (rn) => `${D}-01-${String(rn).padStart(2, "0")}`;
const x = Array.from({ length: 6 }, (_, b) => COLS.map((c, i) => (i === 0 ? b + 1 : i === 5 ? null : 0.1 * i)));
const morning = (rn, extra = {}) => ({ race_id: id(rn), racer_ids: [11, 12, 13, 14, 15, 16], x_morning: { cols: COLS, rows: x }, model_version: "c1", p_top3_rookie: [null, null, null, null, 0.3, null], ...extra });
const six = (rn, f) => [1, 2, 3, 4, 5, 6].map((b) => ({ race_id: id(rn), boat_number: b, ...f(b) }));
const day = () => ({
  morning: [morning(1), morning(2), morning(3)],
  written: [],
  races: [1, 2, 3].map((rn) => ({ race_id: id(rn), race_date: D, start_time: `10:${String(rn * 10).padStart(2, "0")}:00` })),
  exh: [...six(1, (b) => ({ exhibition_time: 6.7 + b / 100, is_absent: false })), ...six(2, (b) => ({ exhibition_time: b === 3 ? null : 6.8, is_absent: false })), ...six(3, () => ({ exhibition_time: 6.8, is_absent: false }))],
  entries: [...six(1, (b) => ({ racer_id: 10 + b })), ...six(2, (b) => ({ racer_id: 10 + b })), ...six(3, (b) => ({ racer_id: b === 6 ? 99 : 10 + b }))],
  conds: [],
});
const at = (hhmm) => new Date(`${D}T${hhmm}:00+09:00`);
const fakeIo = (d, { failModels = false } = {}) => {
  const io = { inserted: [], loads: 0 };
  io.loadDay = async () => d;
  io.loadModels = async () => {
    io.loads += 1;
    if (failModels) throw new Error("Storage に木が無い");
    return models;
  };
  io.insert = async (row) => (io.inserted.push(row), 1);
  return io;
};
const run = async (d, mode, now, opts) => {
  const io = fakeIo(d, opts);
  const nows = Array.isArray(now) ? [...now] : [now];
  const ctx = { mode, now: () => (nows.length > 1 ? nows.shift() : nows[0]) };
  return { io, out: await createOuterAlertLiveRun(() => io)(ctx) };
};

// 列・表が無い（マイグレーション前）: 何も読まず書かず not_ready
let r = await run({ notReady: "outer_alert_predictions: 42703" }, "live", at("09:55"));
assert.equal(r.out.rowsWritten, 0);
assert.equal(r.out.report.not_ready, "outer_alert_predictions: 42703");
assert.equal(r.io.loads, 0);

// live: 1R は R−1 が無いので気象は欠けで書く。2R は展示待ち、3R は出走表の差し替えで書かない
r = await run(day(), "live", at("09:55"));
assert.equal(r.out.rowsWritten, 1);
assert.equal(r.io.inserted.length, 1);
const row = r.io.inserted[0];
assert.equal(row.race_id, id(1));
assert.equal(row.wx_src, "missing");
assert.equal(row.p_trifecta.length, 120);
assert.ok(Math.abs(row.p_trifecta.reduce((s, v) => s + v, 0) - 1) < 1e-12);
assert.equal(row.live_model_version, "live1");
assert.equal(row.morning_model_version, "c1");
assert.ok(row.cond_top.every((c) => c.first !== 5), "朝の新人（5号艇）は1着の候補から除く");
assert.deepEqual(r.out.report.reasons, { missing: 1, exhibition: 1, racer_changed: 1 });

// shadow: 計算するが書かない
r = await run(day(), "shadow", at("09:55"));
assert.equal(r.io.inserted.length, 0);
assert.equal(r.out.report.computed, 1);

// 書いた後は書かない・締切の2分前を過ぎたら書かない
r = await run({ ...day(), written: [id(1)] }, "live", at("09:55"));
assert.equal(r.io.inserted.length, 0);
r = await run(day(), "live", at("10:08"));
assert.equal(r.io.inserted.length, 0);
// 計算の後、書く直前に締切を過ぎた
r = await run(day(), "live", [at("09:55"), at("10:10")]);
assert.equal(r.io.inserted.length, 0);
assert.deepEqual(r.out.report.late, [id(1)]);

// 全部失敗したら throw（0件の成功にしない）
await assert.rejects(run(day(), "live", at("09:55"), { failModels: true }), /1件も書けなかった/);

// R−1 の気象: 2R は 1R の結果ページの気象を使う
const d2 = { ...day(), conds: [{ race_id: id(1), wind_speed: 3, wave_height: 2, wind_direction: "東", weather_observed_at: at("10:11").toISOString() }] };
const s2 = raceState(d2.races[1], d2, at("10:12"));
assert.equal(s2.weather.src, "prev_result");
assert.deepEqual(s2.racerIds, [11, 12, 13, 14, 15, 16]);
assert.equal(s2.exTimes[2], null);
assert.equal(raceState(d2.races[0], d2, at("09:55")).weather.src, "missing");

// 既定の読み手: 列・表が無いエラーだけ not_ready、ほかのエラーは throw
// races・書いた印・展示は読めて、朝の予想でエラーになる偽のクライアント
const client = (error) => ({
  from: (table) => {
    const rows = { races: day().races, outer_alert_live: [], exhibition_data: day().exh }[table];
    const q = { then: (ok, ng) => Promise.resolve(rows ? { data: rows, error: null } : { data: null, error }).then(ok, ng) };
    for (const m of ["select", "eq", "in", "order", "range"]) q[m] = () => q;
    return q;
  },
});
assert.deepEqual(await supabaseIo(client({ code: "42703", message: "column x_morning does not exist" })).loadDay(D, at("09:55")), { notReady: "outer_alert_predictions: 42703" });
assert.deepEqual(await supabaseIo(client({ code: "PGRST205", message: "no table" })).loadDay(D, at("09:55")), { notReady: "outer_alert_predictions: PGRST205" });
await assert.rejects(supabaseIo(client({ code: "57014", message: "timeout" })).loadDay(D, at("09:55")), /outer_alert_predictions の取得に失敗/);

console.log("verify-outer-alert-live-run: OK");

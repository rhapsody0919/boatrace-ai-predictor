// 5・6号艇アラートの朝のジョブ（export.js・generate-outer-alert.js・download.js）が、締切の10分前より先のレースだけを書き、行の形の誤りを1行も混ぜず、違うモデルで値を固定しない（plan §1・§3・§4）
// - export: 艇は艇番の順・選手の無い枠を数えない・日目は race_conditions → 節の補い。RPC の返りを結合し、集計を数にそろえ、形が違えば throw
// - generate: 締切まで10分ちょうどは書く・10分未満と時刻の無いレースは外す。6要素でない配列・範囲外の帯・新人の艇の帯・日付の違う race_id は throw
// - download: manifest の名前と sha256 の形を確かめ、中身の sha256 が違えば throw
// 外部接続なし
import assert from "node:assert/strict";
import { buildRaceInputs, chunksOf, mergeHistory } from "../ml/outer_alert/export.js";
import { inputsOf, planWrites, toRow } from "../daily/generate-outer-alert.js";
import { assertSha, modelEntriesOf, sha256 } from "../ml/outer_alert/download.js";

// export: 分け方
assert.deepEqual(chunksOf([1, 2, 3, 4, 5], 2), [[1, 2], [3, 4], [5]]);
assert.deepEqual(chunksOf([], 100), []);

// export: レースの入力
const races = buildRaceInputs({
  raceRows: [
    { race_id: "2026-12-10-02-01", venue_code: 2, race_number: 1, race_grade: "G1", series_day: null, stage_raw: "予選", field_gender: "mixed" },
    { race_id: "2026-12-10-01-01", venue_code: 1, race_number: 1, race_grade: "ippan", series_day: 4, stage_raw: null, field_gender: null },
  ],
  entries: [
    { race_id: "2026-12-10-02-01", boat_number: 2, racer_id: 4002, grade: "A1", win_rate: "6.50", local_win_rate: "0.00", motor_2rate: "38.1", age: 30, branch: "東京" },
    { race_id: "2026-12-10-02-01", boat_number: 1, racer_id: 4001, grade: "B1", win_rate: 5.1, local_win_rate: null, motor_2rate: null, age: null, branch: null },
    { race_id: "2026-12-10-02-01", boat_number: 3, racer_id: null },
  ],
  deadlines: new Map([["2026-12-10-02-01", "08:35:00"]]),
  seriesDayByVenue: new Map([[2, 3], [1, 9]]),
});
assert.deepEqual(races.map((r) => r.race_id), ["2026-12-10-01-01", "2026-12-10-02-01"], "race_id の順");
assert.equal(races[0].sd, 4, "race_conditions の日目を先に");
assert.equal(races[1].sd, 3, "無ければ節から補う");
assert.equal(races[0].deadline, null);
assert.deepEqual(races[0].boats, [], "出走表の無いレースは艇が0（関門は predict.py）");
assert.deepEqual(races[1].boats.map((b) => b.boat), [1, 2], "艇番の順・選手の無い枠を数えない");
assert.deepEqual(races[1].boats[1], { boat: 2, rid: 4002, cls: "A1", nwr: 6.5, lwr: 0, m2: 38.1, age: 30, branch: "東京" }, "0 は 0 のまま（NaN は predict.py）");

// export: RPC の返りの結合
const part = (r) => ({
  first: { [r]: { run: "2020-01-01", female: null } },
  monthly: [{ r, m: "2026-11", out_n: "3", out_in: 1, fin_n: "20", pts: "120" }],
  course: [{ r, m: "2026-11", c: null, n: 2, w1: 0, t3: 1, fl: 1, st_n: 1, st_sum: "0.13" }],
  recent: [{ r, d: "2026-12-08", v: 1, pos: null }],
  rookie_runs: [],
  st_all: [{ r, m: "2019-04", c: 1, st_n: "0", st_sum: null }],
});
const h = mergeHistory([part(4001), part(4002)]);
assert.deepEqual(Object.keys(h.first), ["4001", "4002"]);
assert.equal(h.monthly[1].pts, 120);
assert.equal(h.course[0].st_sum, 0.13);
assert.equal(h.course[0].c, null, "コースの NULL は残す（F・ST の和に要る）");
assert.equal(h.recent[0].pos, null, "着なしは null のまま（0点で数えるのは predict.py）");
assert.deepEqual(h.st_all[0], { r: 4001, m: "2019-04", c: 1, st_n: 0, st_sum: null }, "st_all は st_n = 0 の行も残し、st_sum の null は null のまま");
assert.throws(() => mergeHistory([null]), /形が違う/);
assert.throws(() => mergeHistory([{ first: {}, monthly: [] }]), /course の配列が無い/);
assert.throws(() => mergeHistory([{ ...part(1), st_all: undefined }]), /st_all の配列が無い/, "st_all の無い古い RPC は落とす");

// generate: 行の形
const race = (id, extra = {}) => ({
  race_id: id, racer_ids: [1, 2, 3, 4, 5, 6], p_win: [0.5, 0.2, 0.1, 0.1, 0.05, 0.05], p_top2: [0.7, 0.4, 0.3, 0.3, 0.2, 0.1], p_top3: [0.8, 0.6, 0.5, 0.4, 0.4, 0.3],
  p_top3_rookie: [null, null, null, null, null, null], is_female_race: false, alert5_band: 1, alert6_band: null, p_trifecta: Array(120).fill(1 / 120), ...extra,
});
const ctx = { raceDate: "2026-12-10", modelVersion: "outer_alert_v1", inputs: {} };
const row = toRow(race("2026-12-10-01-01", { alert5_band: undefined }), ctx);
assert.equal(row.model_version, "outer_alert_v1");
assert.equal(row.alert5_band, null, "帯の無い艇も null のキーを書く");
assert.deepEqual(Object.keys(row).sort(), ["alert5_band", "alert6_band", "cond_top", "inputs", "is_female_race", "model_version", "p_top2", "p_top3", "p_top3_rookie", "p_trifecta", "p_win", "race_date", "race_id", "racer_ids"]);
assert.equal(row.p_trifecta.length, 120);
const tri = (patch) => Object.assign(Array(120).fill(1 / 120), patch);
assert.throws(() => toRow(race("2026-12-10-01-01", { p_trifecta: undefined }), ctx), /p_trifecta が120要素/, "無ければ止める（NOT NULL）");
assert.throws(() => toRow(race("2026-12-10-01-01", { p_trifecta: Array(119).fill(1 / 119) }), ctx), /120要素/);
assert.throws(() => toRow(race("2026-12-10-01-01", { p_trifecta: tri({ 0: -0.001, 1: 1 / 120 + 0.001 }) }), ctx), /0〜1 でない/);
assert.throws(() => toRow(race("2026-12-10-01-01", { p_trifecta: tri({ 0: null }) }), ctx), /0〜1 でない/);
assert.throws(() => toRow(race("2026-12-10-01-01", { p_trifecta: tri({ 0: 1 / 120 + 0.0011 }) }), ctx), /和が/);
assert.equal(toRow(race("2026-12-10-01-01", { p_trifecta: tri({ 0: 1 / 120 + 0.0009 }) }), ctx).p_trifecta.length, 120, "和の差 1e-3 以内は通す");
assert.throws(() => toRow(race("2026-12-10-01-01", { top_trifecta: [{ c: [1, 5, 3] }] }), ctx), /top_trifecta は p_trifecta の書き違い/, "取り下げた列の名は止める");
assert.throws(() => toRow(race("2026-12-10-01-01", { trifecta_all: Array(120).fill(1 / 120) }), ctx), /trifecta_all は p_trifecta の書き違い/);
assert.throws(() => toRow(race("2026-12-10-01-01", { trifecta_top: [{ c: [1, 5, 3] }] }), ctx), /書き違い/);
assert.throws(() => toRow(race("2026-12-10-01-01", { top_winners: [{ w: 1, next: [5, 3] }] }), ctx), /top_winners は cond_top の書き違い/);
const cond = [{ first: 1, next: [{ second: 5, p: 0.31, third: [{ boat: 3, p: 0.28 }, { boat: 2, p: 0.25 }] }] }];
assert.deepEqual(toRow(race("2026-12-10-01-01", { cond_top: cond }), ctx).cond_top, cond);
assert.equal(row.cond_top, null, "新人でない1着の候補が0艇なら null");
assert.throws(() => toRow(race("2026-12-10-01-01", { cond_top: [{}, {}, {}, {}] }), ctx), /cond_top が null か1〜3件/);
assert.throws(() => toRow(race("2026-12-11-01-01"), ctx), /日付/);
assert.throws(() => toRow(race("2026-12-10-01-01", { p_top3: [1, 2, 3, 4, 5] }), ctx), /p_top3 が6要素/);
assert.throws(() => toRow(race("2026-12-10-01-01", { p_top2: undefined }), ctx), /p_top2 が6要素/, "p_top2 は必須");
assert.throws(() => toRow(race("2026-12-10-01-01", { alert6_band: 3 }), ctx), /帯/);
assert.throws(() => toRow(race("2026-12-10-01-01", { p_top3_rookie: [null, null, null, null, 0.3, null] }), ctx), /新人の5号艇/);
assert.throws(() => toRow(race("2026-12-10-01-01", { alert5_band: null, alert6_band: 0, p_top3_rookie: [null, null, null, null, null, 0.2] }), ctx), /新人の6号艇/);
assert.throws(() => toRow(race("2026-12-10-01-01", { is_female_race: null }), ctx), /is_female_race/);

// generate: 見込みの元の値（1・5・6号艇。欠けた艇は null）
assert.deepEqual(inputsOf(races[1], "x"), { 1: { cls: "B1", nwr: 5.1, m2: null }, 5: null, 6: null });
assert.throws(() => inputsOf(undefined, "2026-12-10-01-09"), /input.json にレースが無い/);

// generate: 締切の10分前（08:35 の締切に 08:25:00 は書く、08:25:01 は外す）
const predictions = { race_date: "2026-12-10", model_version: "outer_alert_v1", races: [race("2026-12-10-01-01"), race("2026-12-10-01-02"), race("2026-12-10-01-03")] };
const startTimes = new Map([["2026-12-10-01-01", "08:35:00"], ["2026-12-10-01-02", "08:50:00"]]);
const raceInputs = new Map(predictions.races.map((r) => [r.race_id, { boats: [{ boat: 5, cls: "A2", nwr: 6, m2: 40 }] }]));
const at = (hms) => Date.parse(`2026-12-10T${hms}+09:00`);
const ok = planWrites({ predictions, raceInputs, startTimes, nowMs: at("08:25:00") });
assert.deepEqual(ok.rows.map((r) => r.race_id), ["2026-12-10-01-01", "2026-12-10-01-02"]);
assert.deepEqual(ok.rows[0].inputs, { 1: null, 5: { cls: "A2", nwr: 6, m2: 40 }, 6: null });
assert.deepEqual(ok.late, ["2026-12-10-01-03"], "時刻の無いレースは書かない");
assert.deepEqual(planWrites({ predictions, raceInputs, startTimes, nowMs: at("08:25:01") }).late, ["2026-12-10-01-01", "2026-12-10-01-03"]);
assert.throws(() => planWrites({ predictions: { ...predictions, races: [race("2026-12-10-01-01"), race("2026-12-10-01-02", { p_win: [] })] }, raceInputs, startTimes, nowMs: 0 }), /p_win/,
  "1行でも形が違えば全部書かない");
assert.throws(() => planWrites({ predictions: { races: [] }, raceInputs, startTimes, nowMs: 0 }), /model_version/);

// download
const good = "a".repeat(64);
const [entry] = modelEntriesOf({ version: "v1", models: { "outer_alert_v1.txt": { sha256: sha256(Buffer.from("x")) } } });
assert.equal(entry.storagePath, "models/outer_alert/v1/outer_alert_v1.txt");
assert.doesNotThrow(() => assertSha(entry, Buffer.from("x")));
assert.throws(() => assertSha(entry, Buffer.from("y")), /sha256 が manifest と違う/);
assert.throws(() => modelEntriesOf({ version: "v1", models: { "../x.txt": { sha256: good } } }), /不正/);
assert.throws(() => modelEntriesOf({ version: "v1", models: { "a.txt": { sha256: "abc" } } }), /不正/);
assert.throws(() => modelEntriesOf({ version: "v1", models: {} }), /空/);
assert.throws(() => modelEntriesOf({ models: {} }), /version/);

console.log("verify-outer-alert-morning: OK");

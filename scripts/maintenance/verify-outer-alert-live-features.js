// 締切前の再予想（5・6号艇アラート）の特徴量（展示5列・前のレースの気象3列・1着42列・2着56列・3着67列）が研究の Python と完全に同じ値（NaN の位置を含む）になり、欠けの規則（展示6.0〜8.0秒の外・1号艇の欠け・気象なし）を守ること
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  FIRST_STAGE_COLS, MORNING_COLS, WSEC_CODES, exhibitionColumns, firstStageMatrix, lateColumns, previousRaceWeatherColumns,
} from "../../src/pure/outerAlertLiveFeatures.js";
import { stageColumnNames, stageRows } from "../../src/pure/outerAlertLiveStages.js";

const fx = JSON.parse(readFileSync(new URL("../lib/__fixtures__/outerAlertLive/late-cp-features.json", import.meta.url), "utf8"));
const nan = (v) => (v === null ? NaN : v); // 固定データの null は NaN
const same = (a, b, what) => assert.ok(Object.is(a, b), `${what}: 期待 ${b}・実際 ${a}`);
const sameRow = (a, b, what) => {
  assert.equal(a.length, b.length, `${what}: 列の数`);
  a.forEach((v, i) => same(v, b[i], `${what} 列${i}`));
};

// 列名は研究の正本と同じ並び（列の位置で木に入るので、ずれると黙って別の値になる）
assert.deepEqual([...FIRST_STAGE_COLS], fx.meta.cols);
assert.deepEqual(stageColumnNames(1), fx.meta.s2_names);
assert.deepEqual(stageColumnNames(2), fx.meta.s3_names);
assert.deepEqual({ ...WSEC_CODES }, fx.meta.wsec_codes);

const sectorOf = (code) => Object.keys(WSEC_CODES).find((k) => WSEC_CODES[k] === code) ?? null;
const n = MORNING_COLS.length;
let noWeather = 0;
let exPartial = 0;
for (const r of fx.races) {
  const X = r.X.map((row) => row.map(nan));
  // 後段の8列: 固定データの X の ex・ws・wh・wsec から入力を戻して作り直す
  const exTimes = X.map((row) => row[n]);
  const wx = X.every((row) => Number.isNaN(row[n + 5])) ? null
    : { windSpeed: X[0][n + 5], waveHeight: X[0][n + 6], windSector: sectorOf(X[0][n + 7]) };
  if (!wx) noWeather += 1;
  if (exTimes.some(Number.isNaN) && !exTimes.every(Number.isNaN)) exPartial += 1;
  const late = lateColumns(exTimes, wx);
  late.forEach((row, b) => sameRow(row, X[b].slice(n), `${r.race_id} 後段 ${b + 1}号艇`));
  // 朝の34列とつないだ1着の42列
  const first = firstStageMatrix(X.map((row) => row.slice(0, n)), exTimes, wx);
  first.forEach((row, b) => sameRow(row, X[b], `${r.race_id} 1着の段 ${b + 1}号艇`));
  // 2着の段（条件 1号艇）・3着の段（条件 1・2号艇）
  for (const [key, cond] of [["s2", [0]], ["s3", [0, 1]]]) {
    const got = stageRows(X, r.p, cond);
    assert.deepEqual(got.cand.map((b) => b + 1), r[key].cand, `${r.race_id} ${key} 候補`);
    got.rows.forEach((row, i) => sameRow(row, r[key].F[i].map(nan), `${r.race_id} ${key} 候補${r[key].cand[i]}`));
  }
}
assert.equal(fx.races.length, 8);
assert.ok(noWeather >= 1 && exPartial >= 1 && fx.races.some((r) => r.rn === 1), "固定データに 1R・気象なし・展示の欠けの3種が残っている");

// 欠けの規則（固定データに無い入力）
const col = (rows, i) => rows.map((row) => row[i]);
{
  // 6.0〜8.0 秒の外（両端は有効）は欠け。順位・差は残りの艇だけで作る。同値は min の順位
  const t = exhibitionColumns([6.7, 5.9, 6.6, 8.0, 8.01, 6.6]);
  sameRow(col(t, 0), [6.7, NaN, 6.6, 8.0, NaN, 6.6], "範囲の外は欠け");
  sameRow(col(t, 1), [3, NaN, 1, 4, NaN, 1], "同値は min の順位");
  sameRow(col(t, 2), [6.7 - 6.6, NaN, 0, 8.0 - 6.6, NaN, 0], "最小との差");
  const mean = (6.7 + 6.6 + 8.0 + 6.6) / 4;
  assert.ok(Math.abs(t[0][3] - (6.7 - mean)) < 1e-12);
  assert.ok(Number.isNaN(t[1][3]) && Number.isNaN(t[4][3]));
  sameRow(col(t, 4), [0, NaN, 6.6 - 6.7, 8.0 - 6.7, NaN, 6.6 - 6.7], "1号艇との差");
}
{
  // 1号艇が欠けなら ex_minus_b1 は全艇 NaN（ほかの列は残る）。null・NaN・undefined も欠け
  const t = exhibitionColumns([null, 6.5, 6.6, undefined, NaN, 6.9]);
  assert.ok(col(t, 4).every(Number.isNaN));
  sameRow(col(t, 1), [NaN, 1, 2, NaN, NaN, 3], "1号艇が欠けでも順位は残る");
  assert.ok(exhibitionColumns(Array(6).fill(null)).flat().every(Number.isNaN), "全艇が欠けなら全部 NaN");
}
{
  // 気象が無い（1R・R−1 の結果が間に合わない）なら3列とも NaN。風の区分は数（5つ）
  sameRow(previousRaceWeatherColumns(null), [NaN, NaN, NaN], "気象なし");
  sameRow(previousRaceWeatherColumns({ windSpeed: 3, waveHeight: 2, windSector: "head_strong" }), [3, 2, 4], "head_strong");
  assert.deepEqual(Object.keys(WSEC_CODES).map((k) => previousRaceWeatherColumns({ windSpeed: 0, waveHeight: 0, windSector: k })[2]), [0, 1, 2, 3, 4]);
  sameRow(previousRaceWeatherColumns({ windSpeed: 2, waveHeight: null, windSector: null }), [2, NaN, NaN], "区分なし");
}
assert.throws(() => stageRows(fx.races[0].X.map((row) => row.map(nan)), fx.races[0].p, [1, 1]), RangeError, "条件の艇が重なる");
assert.throws(() => exhibitionColumns([6.5]), RangeError);
console.log(`verify-outer-alert-live-features: ${fx.races.length}R の 1着42列・2着56列・3着67列が研究と完全に一致`);

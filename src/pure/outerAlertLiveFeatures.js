/**
 * 5・6号艇アラート（AI予想）を展示の後・締切前に出し直すときの、木に入れる特徴量の組み立て（研究の版 (c')）。
 * 研究の台本と同じ値を返す（正本: stage1-condition-search の exh_model.py:48 の展示の欠け、late_update.py の wx_lag・avail・use_cols、
 * cond_model.py の stage_feats）。値は研究と同じ float64（pandas・numpy の既定）。木の評価（生スコア・確率）はここに無い。
 * 欠けは NaN（LightGBM の欠けと同じ）。
 */

/** 朝の34列（scripts/ml/outer_alert/features.py の M2_COLS と同じ並び。1着の木の先頭の34列） */
export const MORNING_COLS = Object.freeze([
  "boat", "nwr", "nwr_minus_b1", "nwr_rank", "cls", "v", "lwr", "m2", "age", "grade", "sd", "stage", "fixed_course", "female", "rookie",
  "days_since_debut", "maezuke", "form", "n_a1", "b1_cls", "gap_band", "race_maezuke_max_outer", "n_female", "n_rookie", "venue_boat", "rn",
  "home", "c_n", "c_win", "c_top3", "f6", "st6", "sr_pts", "sr_n",
]);

/** 展示の後に足す8列（この順） */
export const LATE_COLS = Object.freeze([
  "ex", "ex_rank", "ex_minus_min", "ex_minus_mean", "ex_minus_b1", "ws_cp", "wh_cp", "wsec_cp",
]);

/** 1着の木の42列 */
export const FIRST_STAGE_COLS = Object.freeze([...MORNING_COLS, ...LATE_COLS]);

/** 風の区分を数にする（数の列で、カテゴリにしない。windSector.js の WIND_SECTORS の5つ） */
export const WSEC_CODES = Object.freeze({ calm_cross: 0, tail: 1, tail_strong: 2, head: 3, head_strong: 4 });

/** 展示タイムの有効な幅（秒、両端を含む）。外は欠け（事前登録） */
export const EXHIBITION_RANGE = Object.freeze({ min: 6.0, max: 8.0 });

const BOATS = 6;
const isNum = (v) => typeof v === "number" && !Number.isNaN(v);

/** Kahan の和（pandas の groupby の mean と同じ足し方。素の和だと最後の桁がずれうる） */
function kahanSum(values) {
  let sum = 0;
  let c = 0;
  for (const v of values) {
    const y = v - c;
    const t = sum + y;
    c = t - sum - y;
    sum = t;
  }
  return sum;
}

/**
 * 6艇の展示タイムから5列。6.0〜8.0秒の外・欠けを NaN にしてから、残りの艇で順位と差を作る。
 * ex_rank は同値を min の順位、1号艇が欠けなら ex_minus_b1 は全艇 NaN。
 * @param {ReadonlyArray<number|null|undefined>} exTimes 艇番1〜6の順の6個
 * @returns {number[][]} 6艇 × [ex, ex_rank, ex_minus_min, ex_minus_mean, ex_minus_b1]
 */
export function exhibitionColumns(exTimes) {
  if (!Array.isArray(exTimes) || exTimes.length !== BOATS) throw new RangeError("展示タイムは6艇分の配列");
  const ex = exTimes.map((v) => (isNum(v) && v >= EXHIBITION_RANGE.min && v <= EXHIBITION_RANGE.max ? v : NaN));
  const valid = ex.filter(isNum);
  const min = valid.length ? Math.min(...valid) : NaN;
  const mean = valid.length ? kahanSum(valid) / valid.length : NaN;
  return ex.map((v) => [
    v,
    isNum(v) ? 1 + valid.filter((u) => u < v).length : NaN,
    v - min,
    v - mean,
    v - ex[0],
  ]);
}

/**
 * R−1 の気象（結果ページか K ファイルの値。締切の4分前までに無ければ呼び手が null を渡す）から3列。1R も null。
 * @param {{ windSpeed?: number|null, waveHeight?: number|null, windSector?: string|null }|null} weather 風速 m・波高 cm・風の区分
 * @returns {number[]} [ws_cp, wh_cp, wsec_cp]
 */
export function previousRaceWeatherColumns(weather) {
  if (!weather) return [NaN, NaN, NaN];
  const sec = weather.windSector != null ? WSEC_CODES[weather.windSector] : undefined;
  return [isNum(weather.windSpeed) ? weather.windSpeed : NaN, isNum(weather.waveHeight) ? weather.waveHeight : NaN, sec ?? NaN];
}

/** 後段の8列（LATE_COLS の順）。6艇 × 8 */
export function lateColumns(exTimes, weather) {
  const wx = previousRaceWeatherColumns(weather);
  return exhibitionColumns(exTimes).map((row) => [...row, ...wx]);
}

/**
 * 1着の木の行列（6艇 × 42列）。
 * @param {number[][]} morning 朝の6艇 × 34列（MORNING_COLS の順。欠けは NaN）
 */
export function firstStageMatrix(morning, exTimes, weather) {
  if (!Array.isArray(morning) || morning.length !== BOATS || morning.some((r) => r.length !== MORNING_COLS.length))
    throw new RangeError(`朝の列は6艇 × ${MORNING_COLS.length}列`);
  const late = lateColumns(exTimes, weather);
  return morning.map((row, i) => [...row, ...late[i]]);
}

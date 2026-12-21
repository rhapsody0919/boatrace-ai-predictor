/**
 * 会場ページの「今節のモーター」の計算（BOA-1744。設計は docs/design/venue-meet-motors/plan.md、
 * 見せ方はオーナーが 2026-12-01 にモック第2版で承認）。
 * 入力は、前節まで（今節の初日より前）の走を機ごとに並べた物。取得はサービスの層が行う。
 * - 3つの率は finishRates（分母の約束は motorFinishRates.js）
 * - 上位・下位5機は率ごとに選び直す。前節までの走数が下限より少ない機は選ばない
 * - 推移は月末ごとの通算。その月末までの通算の走数が下限より少ない月は null（点を描かない）
 */
import { finishRates } from "./motorFinishRates.js";

/** 上位・下位に選ぶ機と、推移の点を描く通算の走数の下限（目安（根拠なし）。オーナー承認 2026-12-01） */
export const MEET_MOTOR_MIN_RUNS = 30;
/** 上位・下位に選ぶ機の数 */
export const MEET_MOTOR_PICK = 5;
/** 率の鍵（表の列・図のタブ） */
export const RATE_KEYS = ["rate1", "rate2", "rate3"];

/**
 * @typedef {{date: string, finish: number|null, counted: boolean}} MotorRun date は YYYY-MM-DD
 * @param {Map<number, MotorRun[]>} runsByMotor 機番 → 前節までの走
 * @returns {Map<number, {runs: number, rate1: number|null, rate2: number|null, rate3: number|null}>}
 */
export function motorRates(runsByMotor) {
  return new Map([...runsByMotor].map(([motor, runs]) => [motor, finishRates(runs)]));
}

/** 起点の月から終わりの月（どちらも YYYY-MM）までの月の並び。起点が後なら空 */
export function monthsBetween(fromMonth, toMonth) {
  const out = [];
  let [y, m] = fromMonth.split("-").map(Number);
  const [ty, tm] = toMonth.split("-").map(Number);
  while (y < ty || (y === ty && m <= tm)) {
    out.push(`${y}-${String(m).padStart(2, "0")}`);
    m += 1;
    if (m === 13) [y, m] = [y + 1, 1];
  }
  return out;
}

/**
 * 月末ごとの通算の率。
 * @param {MotorRun[]} runs
 * @param {string[]} months YYYY-MM の並び（monthsBetween）
 * @param {"rate1"|"rate2"|"rate3"} key
 * @returns {Array<number|null>} months と同じ長さ。その月末までの通算の走数が下限より少ない月は null
 */
export function monthlyCumulative(runs, months, key, minRuns = MEET_MOTOR_MIN_RUNS) {
  return months.map((month) => {
    const r = finishRates(runs.filter((x) => x.date.slice(0, 7) <= month));
    return r.runs < minRuns ? null : r[key];
  });
}

/**
 * 節ごとの通算（オーナー決定 2026-12-18「案E」。決まり motor-trend-window.md「公式の累積を節ごとの点で」）。
 * meetEnds は節の最終日（race_series の end_date、YYYY-MM-DD の昇順）。各節の最終日までの通算を返す。
 * 通算の走数が下限より少ない節は null（点を描かない）。走が節の日程の外にあっても、その日付までの通算には入れる
 * @param {MotorRun[]} runs
 * @param {string[]} meetEnds
 * @param {"rate1"|"rate2"|"rate3"} key
 * @returns {Array<number|null>} meetEnds と同じ長さ
 */
export function meetCumulative(runs, meetEnds, key, minRuns = MEET_MOTOR_MIN_RUNS) {
  return meetEnds.map((end) => {
    const r = finishRates(runs.filter((x) => x.date <= end));
    return r.runs < minRuns ? null : r[key];
  });
}

/** 点のある最初の節の番号（どの機にも点が無ければ -1）。横軸はここから始める（空白の左半分を作らない） */
export function firstPointIndex(seriesList) {
  return seriesList.reduce((best, vals) => {
    const i = vals.findIndex((v) => v !== null);
    return i >= 0 && (best < 0 || i < best) ? i : best;
  }, -1);
}

/**
 * 1つの節の終わりの、機ごとの値の分布。帯は真ん中半分（下から25%〜75%の位置の値）、平均は全機の平均。
 * 値のある機が minMotors より少ないときは null（帯を描かない）。値は画面に出す桁（小数1桁）で丸めない（描くだけ）
 * @param {Array<number|null>} values
 */
export function spreadOf(values, minMotors = 4) {
  const vs = values.filter((v) => v !== null).sort((a, b) => a - b);
  if (vs.length < minMotors) return null;
  const at = (p) => vs[Math.round((vs.length - 1) * p)];
  return { lo: at(0.25), hi: at(0.75), avg: vs.reduce((a, b) => a + b, 0) / vs.length };
}

/**
 * 縦軸の範囲。描く値の最小・最大に pad を足し、step 刻みで外へ丸める（0 から始めない。最大が最小と同じでも幅を持たせる）
 * @param {number[]} values
 */
export function axisRangeOf(values, { pad = 5, step = 10 } = {}) {
  const lo = Math.floor((Math.min(...values) - pad) / step) * step;
  const hi = Math.ceil((Math.max(...values) + pad) / step) * step;
  return { lo, hi: Math.max(hi, lo + step) };
}

/** 画面に出す桁（小数1桁）で丸めた値。同じに見える値を同じ扱いにするため */
const shown = (v) => Math.round(v * 10) / 10;

/**
 * その率の上位・下位の機。走数が下限以上の機だけから選ぶ。
 * 境目（count 番目）と画面で同じ値に見える機は、まとめて入れる（同じ値に印が付いたり付かなかったりしない。
 * number-wording.md「表示上の差を順位として読まない」、ファン評価 2026-12-01）。そのため count より多いことがある。
 * 上位と下位の両方に入る機（選べる機が少ない・値がそろっている）は、どちらからも外す
 * @param {Map<number, {runs: number}>} rates motorRates の返り値
 * @returns {{high: number[], low: number[]}} high は高い順、low は低い順（同じ値の中は機番の昇順）
 */
export function pickHighLow(rates, key, { count = MEET_MOTOR_PICK, minRuns = MEET_MOTOR_MIN_RUNS } = {}) {
  const eligible = [...rates]
    .filter(([, r]) => r.runs >= minRuns && r[key] !== null)
    .map(([motor, r]) => ({ motor, v: shown(r[key]) }));
  // 選べる機が 2×count より少ないときは半分ずつ（上位と下位が重ならないように）
  const n = Math.min(count, Math.floor(eligible.length / 2));
  if (n === 0) return { high: [], low: [] };
  const desc = [...eligible].sort((a, b) => b.v - a.v || a.motor - b.motor);
  const asc = [...eligible].sort((a, b) => a.v - b.v || a.motor - b.motor);
  const high = desc.filter((x) => x.v >= desc[n - 1].v);
  const low = asc.filter((x) => x.v <= asc[n - 1].v);
  const both = new Set(high.filter((x) => low.includes(x)).map((x) => x.motor));
  return {
    high: high.filter((x) => !both.has(x.motor)).map((x) => x.motor),
    low: low.filter((x) => !both.has(x.motor)).map((x) => x.motor),
  };
}

/**
 * 表の行。既定は3つの率のどれかで上位・下位に入った機、all なら全機。並びは2連率の高い順
 * （値の無い機は末尾、同じ値と末尾の中は機番の昇順）。各行に率ごとの印（"high"・"low"・null）を付ける
 * @returns {Array<{motor: number, runs: number, rate1: number|null, rate2: number|null, rate3: number|null,
 *   marks: {rate1: string|null, rate2: string|null, rate3: string|null}}>}
 */
export function tableRows(rates, { all = false, count = MEET_MOTOR_PICK, minRuns = MEET_MOTOR_MIN_RUNS } = {}) {
  const picks = Object.fromEntries(RATE_KEYS.map((k) => [k, pickHighLow(rates, k, { count, minRuns })]));
  const markOf = (motor, k) => {
    if (picks[k].high.includes(motor)) return "high";
    return picks[k].low.includes(motor) ? "low" : null;
  };
  return [...rates]
    .map(([motor, r]) => ({ motor, ...r, marks: Object.fromEntries(RATE_KEYS.map((k) => [k, markOf(motor, k)])) }))
    .filter((row) => all || RATE_KEYS.some((k) => row.marks[k] !== null))
    .sort(
      (a, b) =>
        (a.rate2 === null) - (b.rate2 === null) || (b.rate2 ?? 0) - (a.rate2 ?? 0) || a.motor - b.motor,
    );
}

/** 節を出せるか。走数が下限以上の機が、上位と下位を5機ずつ選べるだけあるか（足りない節は1行だけにする） */
export function hasEnoughMotors(rates, minRuns = MEET_MOTOR_MIN_RUNS) {
  return [...rates.values()].filter((r) => r.runs >= minRuns).length >= 2 * MEET_MOTOR_PICK;
}

/**
 * 説明の文に入れる節の名（race_series の title を全角から半角へ寄せた物。節の見出しと同じ）。無ければ null。
 * 級は入れない: race_series の grade は ippan・null も入り（2026-12-02 の本番で「ippan …」「null …」と出た）、級の札は節の見出しが出す
 */
export function meetNameOf(meet) {
  return meet?.title?.normalize("NFKC").trim() || null;
}

/**
 * 選手どうしの ST の順位表「スタートの速さランキング」の計算（純関数。オーナー承認 2026-12-11 のモック v2）。
 * 元の行は表 racer_st_ranking（1選手1行、件数と合計。docs/design/racer-st-ranking/db-draft.md）。
 * 定義は src/pure/racerStartMetrics.js と同じ（F・L・欠を除き、0.00 も数え、同タイムは同じ順位）。
 * 窓と載せる線は docs/design/racer-st-ranking/analysis/window-n.md（data-scientist の審査）:
 * 欠場を除いた直近90走がそろい、窓の始まりが今日から365日以内。コースの補正はしない。
 */
import { wilsonInterval } from "./wilson.js";

export const RANKING_WINDOW = 90;
export const RANKING_MAX_DAYS = 365;
// 表の rule_version（数え方を変えたら書き手と一緒に上げる。古い版の行は載せない）
export const RANKING_RULE_VERSION = 1;

const Z = 1.96;

/**
 * 指標ごとの値の出し方・良い向き・同じ順位にする桁（画面に出す桁で比べる。出す値が同じなのに順位が違うと読めない）。
 * - top: トップスタート率（0〜1、良いのは高い方、0.1pt の桁）
 * - st: 平均ST（秒、良いのは小さい方、0.001 の桁）
 * - rel: 相手との ST の差（秒、相手の平均 − 自分。良いのは大きい方、0.001 の桁）
 */
export const RANKING_METRICS = Object.freeze({
  top: { better: "max", digits: 3 },
  st: { better: "min", digits: 3 },
  rel: { better: "max", digits: 3 },
});

const num = (v) => (v === null || v === undefined ? NaN : Number(v));

function daysBetween(fromIso, toIso) {
  return Math.round(
    (Date.parse(`${toIso}T00:00:00Z`) - Date.parse(`${fromIso}T00:00:00Z`)) /
      86400000,
  );
}

/**
 * 表に載せる行か。窓の大きさ・数え方の版・90走そろう・窓の始まりが365日以内・順位の付いた走がある
 * @param {object} row racer_st_ranking の行
 * @param {string} today YYYY-MM-DD（JST の今日）
 */
export function isListedRow(row, today) {
  if (num(row.window_size) !== RANKING_WINDOW) return false;
  if (num(row.rule_version) !== RANKING_RULE_VERSION) return false;
  if (!(num(row.window_runs) >= RANKING_WINDOW)) return false;
  if (!(num(row.ranked_runs) > 0)) return false;
  if (typeof row.window_start !== "string") return false;
  return daysBetween(row.window_start.slice(0, 10), today) <= RANKING_MAX_DAYS;
}

/** 平均の95%の幅（正規の近似）。二乗の合計が無い・母数が2未満なら null */
function meanInterval(sum, sumsq, n) {
  if (!(n >= 2) || !Number.isFinite(sumsq)) return null;
  const mean = sum / n;
  const variance = Math.max(0, (sumsq - n * mean * mean) / (n - 1));
  const half = (Z * Math.sqrt(variance)) / Math.sqrt(n);
  return [mean - half, mean + half];
}

/**
 * 1行の3指標と、その95%の幅。
 * @returns {{racerId:number, racerClass:string|null, runs:number, n:number, topCount:number,
 *   top:number, topInterval:[number,number]|null, st:number, stInterval:[number,number]|null,
 *   rel:number|null, relInterval:[number,number]|null, relN:number, course1Count:number, course1Rate:number,
 *   windowStart:string, windowEnd:string}}
 */
export function rankingMetricsOf(row) {
  const n = num(row.ranked_runs);
  const relN = num(row.rel_runs);
  const topCount = num(row.top_count);
  const stSum = num(row.st_sum);
  const relSum = num(row.rel_sum);
  const course1Count = num(row.course1_runs);
  return {
    racerId: num(row.racer_id),
    racerClass: row.racer_class ?? null,
    runs: num(row.window_runs),
    n,
    topCount,
    top: topCount / n,
    topInterval: wilsonInterval(topCount, n),
    st: stSum / n,
    stInterval: meanInterval(stSum, num(row.st_sumsq), n),
    rel: relN > 0 ? relSum / relN : null,
    relInterval: meanInterval(relSum, num(row.rel_sumsq), relN),
    relN,
    course1Count,
    course1Rate: course1Count / n,
    windowStart: String(row.window_start).slice(0, 10),
    windowEnd: String(row.window_end).slice(0, 10),
  };
}

/**
 * 載せる行を指標で並べ、順位を付ける。同じ値（出す桁で丸めた値）は同じ順位（1, 2, 2, 4 …、src/utils/competitionRank.js と同じ付け方）。
 * 同じ順位の中は登録番号の順（並びを DB の行順に依らせない）。値の無い行（相手のいない走だけの rel）は外す。
 * @param {object[]} rows racer_st_ranking の行
 * @param {{metric?: "top"|"st"|"rel", today: string, racerClass?: string|null}} options racerClass で級を絞る（順位は絞った中で付け直す）
 * @returns {Array<ReturnType<typeof rankingMetricsOf> & {rank:number}>}
 */
export function buildStRanking(rows, { metric = "top", today, racerClass = null }) {
  const spec = RANKING_METRICS[metric];
  if (!spec) throw new Error(`知らない指標: ${metric}（top・st・rel のどれか）`);
  const key = (m) => Number(m[metric].toFixed(spec.digits));
  const items = (rows ?? [])
    .filter((r) => isListedRow(r, today))
    .map(rankingMetricsOf)
    .filter((m) => Number.isFinite(m[metric]))
    .filter((m) => racerClass === null || m.racerClass === racerClass)
    .map((m) => ({ m, k: key(m) }));
  const sign = spec.better === "min" ? 1 : -1;
  items.sort((a, b) => sign * (a.k - b.k) || a.m.racerId - b.m.racerId);
  let rank = 0;
  return items.map(({ m, k }, i) => {
    if (i === 0 || k !== items[i - 1].k) rank = i + 1;
    return { ...m, rank };
  });
}

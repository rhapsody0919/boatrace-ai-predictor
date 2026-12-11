/**
 * 選手ページ「スタートの速さ」の札と、STの推移のトップSTの印の計算（純関数。オーナー承認 2026-12-10 のモック v5）。
 *
 * 定義（X の投稿のグランプリ18人の比べと同じ。ただし ST 0.00 を除かない。0.00 は F でも欠けでもない最速のスタート）:
 * - 同じレースの艇のうち、ST が 0 以上 1 未満で、F・L・欠でない艇だけを ST の昇順に並べる。同タイムは同じ順位（SQL の rank()）
 * - トップST＝順位1。相手との差＝相手の ST の平均 − 自分（正は相手より速い）。相手がいないレースは差を出さない
 * - 直近30走＝欠場を除いた新しい順の30走。率・平均の母数は、その中で順位が付いた走
 * 比べる相手は「同じコースの全艇の平均」: 30走の進入コースごとに COURSE_BASELINE を引いて平均する。
 */

// 進入コースごとの全艇の平均（run_facts の直近150日、2026-12-10 に claude_ro で測った。
// scripts/analysis/racer-st-metrics/course-baseline.sql）。1コースと6コースで倍の差があるので、コースをそろえて比べる
export const COURSE_BASELINE = Object.freeze({
  1: { top: 0.3194, rank: 2.92, rel: 0.0137 },
  2: { top: 0.1549, rank: 3.388, rel: 0.0005 },
  3: { top: 0.1992, rank: 3.065, rel: 0.008 },
  4: { top: 0.2021, rank: 3.226, rel: 0.003 },
  5: { top: 0.1728, rank: 3.39, rel: -0.0023 },
  6: { top: 0.147, rank: 3.956, rel: -0.023 },
});
export const COURSE_BASELINE_PERIOD = "2026年7月〜12月";

export const START_METRICS_WINDOW = 30;

const EXCLUDED_MARKS = new Set(["F", "L", "欠"]);

// 順位を付けてよい ST か（F・L・欠の走、ST の無い走、1以上の値は外す）
function rankableSt(row) {
  if (row.is_flying === true) return null;
  if (EXCLUDED_MARKS.has(row.finish_mark)) return null;
  if (row.start_timing === null || row.start_timing === undefined) return null;
  const st = Number(row.start_timing);
  return Number.isFinite(st) && st >= 0 && st < 1 ? st : null;
}

/**
 * 1レースの中の、ある艇の ST の位置。
 * @param {Array<{boat_number:number,start_timing:number|string|null,is_flying?:boolean,finish_mark?:string|null}>} raceRows 同じレースの艇の行
 * @param {number} boatNumber
 * @returns {{rank:number, isTop:boolean, relSt:number|null}|null} その艇の ST が順位を付けられないときは null
 */
export function raceStStanding(raceRows, boatNumber) {
  const field = raceRows
    .map((r) => ({ boat: r.boat_number, st: rankableSt(r) }))
    .filter((r) => r.st !== null);
  const me = field.find((r) => r.boat === boatNumber);
  if (!me) return null;
  const rank = 1 + field.filter((r) => r.st < me.st).length;
  const others = field.filter((r) => r.boat !== boatNumber);
  const relSt =
    others.length > 0
      ? others.reduce((a, r) => a + r.st, 0) / others.length - me.st
      : null;
  return { rank, isTop: rank === 1, relSt };
}

const mean = (xs) =>
  xs.length > 0 ? xs.reduce((a, x) => a + x, 0) / xs.length : null;

/**
 * 直近30走のスタートの3指標と、同じコースの全艇の平均。
 * @param {Array<{raceId:string, finishMark?:string|null, entryCourse?:number|null,
 *   stStanding?:{rank:number,isTop:boolean,relSt:number|null}|null}>} runs 選手の走（順は問わない）
 * @returns {{runs:number, n:number, topCount:number, topRate:number|null, rankAvg:number|null, relAvg:number|null,
 *   base:{top:number|null, rank:number|null, rel:number|null}}}
 */
export function summarizeStartMetrics(runs) {
  const recent = [...runs]
    .filter((r) => r.finishMark !== "欠")
    .sort((a, b) => b.raceId.localeCompare(a.raceId))
    .slice(0, START_METRICS_WINDOW);
  const ranked = recent.filter((r) => r.stStanding);
  const standings = ranked.map((r) => r.stStanding);
  const rels = standings.map((s) => s.relSt).filter((v) => v !== null);
  const baseRows = ranked
    .map((r) => COURSE_BASELINE[r.entryCourse])
    .filter(Boolean);
  const topCount = standings.filter((s) => s.isTop).length;
  return {
    runs: recent.length,
    n: ranked.length,
    topCount,
    topRate: ranked.length > 0 ? topCount / ranked.length : null,
    rankAvg: mean(standings.map((s) => s.rank)),
    relAvg: mean(rels),
    base: {
      top: mean(baseRows.map((b) => b.top)),
      rank: mean(baseRows.map((b) => b.rank)),
      rel: mean(baseRows.map((b) => b.rel)),
    },
  };
}

/**
 * グランプリの特集の「出場18人の比べ」（オーナー 2026-12-04、X の選手の投稿で18人の中で比べる形）の値（純関数）。
 *
 * 値は公式の期別成績の直近3期の合算（選手ページの進入コース別と同じ buildCourseRows）。出してよい範囲は data-scientist の判断（2026-12-05）:
 * - 平均ST（全コース）: 順位を出す（3期の合算で18人の中の順位の90%区間が約6位）。公式の値が小数2桁なので2桁に丸めてから順位を付け、同じ値は同率
 * - 1コースの1着率: 並べるが順位は出さない（選手の間の本当の差が偶然の幅より小さく、順位がほぼ偶然で入れ替わる）。10走未満は率を出さず末尾
 * - 平均の点線は、値のある選手の単純平均（1人ずつを比べるので同じ重み）
 */
import { buildCourseRows } from "./racerOfficialPeriodStats.js";

export const GP_COMPARE_METRICS = Object.freeze({
  st: { label: "平均ST", unit: "", digits: 2, asc: true, ranked: true },
  c1: { label: "進入1コースの1着率", unit: "%", digits: 1, asc: false, ranked: false },
});

const round = (v, digits) => Math.round(v * 10 ** digits) / 10 ** digits;

function valueOf(stats, key) {
  if (!stats) return { value: null, n: 0, firm: false };
  if (key === "c1") {
    const c = stats.courses[0];
    return { value: c.winRate, n: c.entries, firm: c.reliability === "firm" };
  }
  const sum = stats.courses.reduce((a, c) => a + c.stSum, 0);
  const n = stats.courses.reduce((a, c) => a + c.stRuns, 0);
  return { value: n > 0 ? round(sum / n, 2) : null, n, firm: true };
}

/** 良い順で、同じ値は同じ順位（同率）。順位を出さない値は rank が null */
function withRank(sorted, m) {
  return (r) => {
    if (!m.ranked || r.value == null) return { ...r, rank: null, tie: false };
    const same = sorted.filter((o) => o.value === r.value).length;
    const better = sorted.filter((o) => (m.asc ? o.value < r.value : o.value > r.value)).length;
    return { ...r, rank: better + 1, tie: same > 1 };
  };
}

/**
 * @param {Array<Object>} periodRows racer_period_stats の行（選手ごとの getRacerAllPeriodStats に racer_id を付け、開幕より前に終わった期に絞った物。18人分）
 * @param {Array<{toban: number, name: string}>} racers 獲得賞金の順
 * @param {"st"|"c1"} key
 * @returns {{rows: Array<{toban: number, name: string, value: number|null, n: number, firm: boolean, rank: number|null, tie: boolean}>,
 *   avg: number|null, count: number, periods: string[], range: {from: string, to: string}|null}} rows は良い順（値の無い選手は末尾に賞金の順）。periods は合算に使った期の呼び名、range はその集計期間（YYYY/MM/DD）の端
 */
export function grandPrixCompare(periodRows, racers, key) {
  const m = GP_COMPARE_METRICS[key];
  const periods = new Set();
  const ranges = [];
  const list = racers.map(({ toban, name }) => {
    const stats = buildCourseRows(periodRows.filter((r) => r.racer_id === toban));
    stats?.periods.forEach((p) => {
      periods.add(p.label);
      ranges.push(...p.range.split("〜"));
    });
    return { toban, name, ...valueOf(stats, key) };
  });
  const valued = list.filter((r) => r.value != null);
  const sorted = [...valued].sort((a, b) => (m.asc ? a.value - b.value : b.value - a.value));
  const rows = [...sorted, ...list.filter((r) => r.value == null)].map(withRank(sorted, m));
  const avg = valued.length > 0 ? valued.reduce((a, r) => a + r.value, 0) / valued.length : null;
  ranges.sort();
  const range = ranges.length > 0 ? { from: ranges[0], to: ranges.at(-1) } : null;
  return { rows, avg, count: valued.length, periods: [...periods].sort(), range };
}

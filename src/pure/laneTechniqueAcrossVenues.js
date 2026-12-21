/**
 * 決まり手タブの「枠を選んで24会場を並べる」一覧の計算（会場1つの棒と同じ数字を、会場を行にして並べ直す）。
 * 入力は会場ごとの groupWinningTechniqueRows の data（getWinningTechniqueStats の data と同じ形）。
 * 割合は会場1つの画面と同じく winning_technique_stats.percentage をそのまま使う（数え直さない）。
 */
import { SMALL_WIN_COUNT } from "./winningTechniqueSummary.js";

/**
 * @param {Record<number, Record<number, {total_races:number, techniques:Array<{technique:string, count:number, percentage:number}>}>>} byVenue 会場コード → 枠番 → 内訳
 * @param {number} lane 1〜6
 * @returns {Array<{venueCode:number, wins:number, small:boolean, shares:Record<string, number>, counts:Record<string, number>}>} 場コード順。その枠の行が無い会場は入れない
 */
export function laneTechniqueRows(byVenue, lane) {
  return Object.keys(byVenue ?? {})
    .map(Number)
    .sort((a, b) => a - b)
    .filter((venueCode) => byVenue[venueCode]?.[lane])
    .map((venueCode) => {
      const boat = byVenue[venueCode][lane];
      const shares = {};
      const counts = {};
      boat.techniques.forEach((tech) => {
        shares[tech.technique] = tech.percentage;
        counts[tech.technique] = tech.count;
      });
      const wins = boat.total_races ?? 0;
      return { venueCode, wins, small: wins < SMALL_WIN_COUNT, shares, counts };
    });
}

/**
 * 24会場を足した回数の多い決まり手（並びの既定。同数は先に出た物）。行が無ければ null
 * @param {ReturnType<typeof laneTechniqueRows>} rows
 * @param {string[]} techniques 公式の順
 */
export function topTechnique(rows, techniques) {
  let best = null;
  let bestCount = 0;
  techniques.forEach((tech) => {
    const total = rows.reduce((sum, row) => sum + (row.counts[tech] ?? 0), 0);
    if (total > bestCount) {
      best = tech;
      bestCount = total;
    }
  });
  return best;
}

/**
 * 並べ替え。technique が null なら場コード順。決まり手なら割合の高い順で、1着が30回未満の会場は割合を比べず
 * 下にまとめる（場コード順）。同じ割合は場コード順
 * @param {ReturnType<typeof laneTechniqueRows>} rows
 * @param {string|null} technique
 */
export function sortLaneRows(rows, technique) {
  if (!technique) return [...rows].sort((a, b) => a.venueCode - b.venueCode);
  return [...rows].sort((a, b) => {
    if (a.small !== b.small) return a.small ? 1 : -1;
    if (!a.small) {
      const diff = (b.shares[technique] ?? 0) - (a.shares[technique] ?? 0);
      if (diff !== 0) return diff;
    }
    return a.venueCode - b.venueCode;
  });
}

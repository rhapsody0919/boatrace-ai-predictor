// @ts-check
/**
 * 選手ページの「集計中の期」（11/1・5/1 からの成績、2026-12-02 オーナー承認の並びの3）の値（純関数）。
 * 元は racer_term_stats（選手×期×層×グレード×優勝戦か の着のコードごとの件数、ADR-0104）の、集計中の期の行。
 * 勝率・出走の数え方は src/pure/racerCareerStats.js（BOA-1193）の isCareerStart・careerFinishPoints をそのまま使う
 * （グレード別の着順点・優勝戦の加点、F・L1・K1・S1・S2 は出走に数えて0点、L0・K0・S0・00 は出走に数えない）。
 */
import { careerFinishPoints, isCareerStart } from "./racerCareerStats.js";

/** racer_term_stats の列と着のコード */
const CODE_COLUMNS = Object.freeze([
  ["p1", "01"], ["p2", "02"], ["p3", "03"], ["p4", "04"], ["p5", "05"], ["p6", "06"],
  ["f", "F"], ["l0", "L0"], ["l1", "L1"], ["k0", "K0"], ["k1", "K1"],
  ["s0", "S0"], ["s1", "S1"], ["s2", "S2"],
]);

/**
 * 集計中の期の始まりの日（公式の集計期間の区切り 5/1・11/1）。今日を含む集計期間の初日を返す
 * @param {string} today JST の `YYYY-MM-DD`
 * @returns {string}
 */
export function termStartOf(today) {
  const [y, m] = today.split("-").map(Number);
  if (!y || !m) throw new Error(`termStartOf: today が YYYY-MM-DD でない: ${today}`);
  if (m >= 11) return `${y}-11-01`;
  if (m >= 5) return `${y}-05-01`;
  return `${y - 1}-11-01`;
}

/** 集計期間の初日（5/1・11/1）の1つ前の期の初日 */
const prevTermStartOf = (start) => {
  const y = Number(start.slice(0, 4));
  return start.endsWith("-11-01") ? `${y}-05-01` : `${y - 1}-11-01`;
};

/**
 * 公式の最後の期（chartData の range「2026/05/01〜2026/10/31」）より後ろで、当サイトの記録から足す半年（古い順）。
 * 公式の次の半年が今期ならそれだけ。公式がまだ取り込まれていない直前の半年があれば、その半年も足す（欠けたまま今期だけ隣に置かない）。
 * それより離れていれば何も足さない（間が抜ける）。区切りは termStartOf（=basicInfoStats.currentTermStart、期間の決まり #5433・#5471）
 * @param {string|undefined|null} lastRange 公式の最後の期の集計期間
 * @param {string} today JST の `YYYY-MM-DD`
 * @returns {Array<{start: string, current: boolean}>}
 */
export function termsAfterOfficial(lastRange, today) {
  const m = /〜(\d{4})\/(\d{2})\/\d{2}$/.exec(lastRange ?? "");
  if (!m) return [];
  const [y, mo] = [Number(m[1]), Number(m[2])];
  const first = mo === 12 ? `${y + 1}-01-01` : `${y}-${String(mo + 1).padStart(2, "0")}-01`;
  const cur = termStartOf(today);
  if (first === cur) return [{ start: cur, current: true }];
  if (first === prevTermStartOf(cur)) return [{ start: first, current: false }, { start: cur, current: true }];
  return [];
}

/**
 * @typedef {{race_grade: string, is_final: boolean} & Record<string, unknown>} TermRow
 * @param {readonly TermRow[]} rows 1選手の集計中の期の行（kb・main の層をまたいでよい）
 * @returns {{starts: number, first: number, second: number, third: number, f: number, l: number,
 *   winRate: number|null, top2Rate: number|null, gradeUnknown: boolean}}
 *   winRate は小数2桁（careerWinRate と同じ丸め）、top2Rate は%の小数1桁で「小数第2位に四捨五入してから第1位で切り捨て」
 *   （公式の期別成績と同じ。2027年前期の1,618人で、四捨五入だと691人・切り捨てだと49人ずれ、この形で説明がつく。窓口の読み取り 2026-12-02）。出走0なら null。
 *   グレードの分からない走（race_grade = unknown）があると着順点が決まらないので winRate は null（走数・率は出す）
 */
export function termProgress(rows) {
  let points = 0;
  let starts = 0;
  let gradeUnknown = false;
  const count = (col) => rows.reduce((s, r) => s + (Number(r[col]) || 0), 0);
  for (const row of rows) {
    for (const [col, code] of CODE_COLUMNS) {
      const n = Number(row[col]) || 0;
      if (n === 0 || !isCareerStart(code)) continue;
      starts += n;
      if (row.race_grade === "unknown") {
        gradeUnknown = true;
        continue;
      }
      // @ts-ignore race_grade は表の CHECK で SG・G1・G2・G3・ippan・unknown に限られる
      points += (careerFinishPoints(row.race_grade, row.is_final, code) ?? 0) * n;
    }
  }
  const first = count("p1");
  const second = count("p2");
  return {
    starts,
    first,
    second,
    third: count("p3"),
    f: count("f"),
    l: count("l1"),
    winRate:
      starts === 0 || gradeUnknown ? null : Math.floor((points * 200 + starts) / (starts * 2)) / 100,
    top2Rate: starts === 0 ? null : Math.floor(Math.round(((first + second) * 10000) / starts) / 10) / 10,
    gradeUnknown,
  };
}

/**
 * 選手ページの期ごとの推移の図の右端（集計中の期）の値。出走0なら null（段を出さない）。
 * 平均ST は racer_term_stats に無いので出さない（null）。率の丸めは図の側（期別の表と同じ書き方）
 * @param {readonly TermRow[]} rows
 * @returns {{starts: number, values: Record<string, number|null>}|null}
 */
export function termChartValues(rows) {
  const t = termProgress(rows);
  if (t.starts === 0) return null;
  return {
    starts: t.starts,
    values: {
      winRate: t.winRate,
      firstRate: (t.first / t.starts) * 100,
      top2Rate: t.top2Rate,
      top3Rate: ((t.first + t.second + t.third) / t.starts) * 100,
      avgSt: null,
    },
  };
}

// @ts-check
/**
 * 選手ページの「全国順位」の今期（集計中の期）のタブの材料（純関数。オーナー承認 2026-12-21、
 * 案は ~/.config/ryujin/private/racer-term-progress/proposal-2026-12-21.md）。
 * 元は racer_term_stats の集計中の期の行（選手×層×グレード×優勝戦か の着のコードごとの件数）を全選手分。
 * 勝率・出走・2連対率は src/pure/racerTermProgress.js の termProgress をそのまま使う（公式の期別成績と全員一致を確認、2026-12-21）。
 * 返す行は racer_period_stats と同じ列の名前にそろえ、順位の計算（racerRank.js・racerRankView.js）を変えずに使う。
 */
import { termProgress } from "./racerTermProgress.js";

/**
 * A1 の条件（選手級別決定基準 第4条、2025-05 の改正後。official-data-spec 2026-12-21）。
 * 勝率は全選手の上位20%（割合は登録選手の総数に対して）
 */
export const A1_RULE = Object.freeze({
  topShare: 0.2,
  minStarts: 90,
  minTop2Rate: 30,
  minTop3Rate: 40,
  maxAccidentRate: 0.7,
});

const n = (v) => Number(v) || 0;

/**
 * 事故率の目安（事故点÷出走）。事故点は F・L1 が20点（優勝戦は30点）、S2（妨害失格）15点、S1・K1 10点、
 * 期の2本目以降の F に +10点（2025-05-01 からの改正。どの F が優勝戦かは件数から決まらないので +10点で数える）。
 * 不良航法・待機行動違反の2点は表に無いので入らない。だから公式の値以下の目安。
 * 丸めは今の画面の事故率（src/utils/accidentRate.js）と同じ小数第2位の切り捨て。出走0なら null
 * @param {readonly Record<string, unknown>[]} rows 1選手の行
 * @param {number} starts termProgress の出走
 * @returns {number|null}
 */
export function termAccidentRate(rows, starts) {
  if (starts === 0) return null;
  let points = 0;
  let flying = 0;
  for (const r of rows) {
    const final = r.is_final === true;
    flying += n(r.f);
    points += (n(r.f) + n(r.l1)) * (final ? 30 : 20) + n(r.s2) * 15 + (n(r.s1) + n(r.k1)) * 10;
  }
  points += Math.max(0, flying - 1) * 10;
  return Math.floor((points / starts) * 100 + 1e-9) / 100;
}

/**
 * racer_term_stats の全選手の行を、選手1人1行（racer_period_stats と同じ列の名前）にする。出走0の選手は入れない
 * @param {readonly Record<string, unknown>[]} rows racer_id を含む行
 * @returns {Array<{racer_id:number, starts:number, win_rate:number|null, top2_rate:number|null,
 *   top3_rate:number|null, first_count:number, second_count:number, third_count:number, accident_rate:number|null}>}
 */
export function termRankRows(rows) {
  /** @type {Map<number, Record<string, unknown>[]>} */
  const byRacer = new Map();
  for (const r of rows ?? []) {
    const id = Number(r.racer_id);
    if (!Number.isFinite(id)) throw new Error(`termRankRows: racer_id が無い行 ${JSON.stringify(r)}`);
    const list = byRacer.get(id) ?? [];
    list.push(r);
    byRacer.set(id, list);
  }
  const out = [];
  for (const [id, own] of byRacer) {
    // @ts-ignore 行は racer_term_stats の列（race_grade・is_final を持つ）
    const t = termProgress(own);
    if (t.starts === 0) continue;
    out.push({
      racer_id: id,
      starts: t.starts,
      win_rate: t.winRate,
      top2_rate: t.top2Rate,
      // 3連対率は公式の2連対率と同じ丸め（%の小数2桁に四捨五入してから1桁で切り捨て）
      top3_rate: Math.floor(Math.round(((t.first + t.second + t.third) * 10000) / t.starts) / 10) / 10,
      first_count: t.first,
      second_count: t.second,
      third_count: t.third,
      accident_rate: termAccidentRate(own, t.starts),
    });
  }
  return out.sort((a, b) => a.racer_id - b.racer_id);
}

/**
 * 今の「全選手の上位20%の線」の勝率。出走のある全選手（走数の足切りなし）を勝率の高い順に並べ、
 * 上から ceil(20% × 人数) 番目の勝率。期の途中の値で、期の終わりの線とは違う。勝率の無い選手は人数に入れ、並びには入れない
 * （上位の数え方は data-scientist の期の途中の当てはめ 2026-12-21 と同じ、出走のある全選手の割合）
 * @param {ReturnType<typeof termRankRows>} rankRows
 * @returns {number|null} 人数が0・勝率の並びが足りないときは null
 */
export function a1WinRateLine(rankRows) {
  const count = rankRows.length;
  const k = Math.ceil(A1_RULE.topShare * count);
  const rates = rankRows.map((r) => r.win_rate).filter((v) => typeof v === "number").sort((a, b) => b - a);
  return k > 0 && rates.length >= k ? rates[k - 1] : null;
}

/**
 * 今期の終わりの日（4/30・10/31）と、今日から終わりまでの日数
 * @param {string} termStart 今期の初日 `YYYY-11-01` か `YYYY-05-01`
 * @param {string} today JST の `YYYY-MM-DD`
 * @returns {{end: string, days: number}}
 */
export function termEndOf(termStart, today) {
  const [y, m] = termStart.split("-").map(Number);
  if (m !== 11 && m !== 5) throw new Error(`termEndOf: 今期の初日でない ${termStart}`);
  const end = m === 11 ? `${y + 1}-04-30` : `${y}-10-31`;
  const days = Math.round((Date.parse(`${end}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86400000);
  return { end, days };
}

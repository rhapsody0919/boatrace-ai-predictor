/**
 * 2着の段（条件: 1着の艇）・3着の段（条件: 1着と2着の艇）の木の行を作る。研究 cond_model.py の stage_feats（use_pm=True）の移植。
 * 候補は条件の艇を除いた艇（艇番の昇順）。2着の段は 42+14+5＝56列、3着の段は 42+28+7＝67列。
 * 120組の組み立て（seed ごとに候補で割り直して平均）は木の評価と一緒に次の PR。
 */
import { FIRST_STAGE_COLS } from "./outerAlertLiveFeatures.js";

/** 条件の艇との差を作る列（late_update.py の use_cols: 本番の REL ＋ 展示の段は ex） */
export const REL_COLS = Object.freeze(["nwr", "lwr", "m2", "st6", "c_top3", "cls", "ex"]);
const REL_AT = REL_COLS.map((c) => FIRST_STAGE_COLS.indexOf(c));
const BOATS = 6;

/** 並びの順位（1始まり）。大きい順で、同じ値は添字の小さい方が先（numpy の argsort と同じ並び） */
function descendingRanks(values) {
  const order = values.map((v, i) => i).sort((a, b) => values[b] - values[a] || a - b);
  const rank = new Array(values.length);
  order.forEach((at, r) => {
    rank[at] = r + 1;
  });
  return rank;
}

/** 列名（42列の後に続く物）。cond の長さ 1 が2着の段、2 が3着の段 */
export function stageColumnNames(condCount) {
  const tags = ["w", "j"].slice(0, condCount);
  return [
    ...FIRST_STAGE_COLS,
    ...tags.flatMap((t) => [`boat_${t}`, `dboat_${t}`, ...REL_COLS.map((c) => `rel_${c}_${t}`)]),
    "pm", "pm_rest", "pm_rank_rest",
    ...tags.flatMap((t) => [`pm_${t}`, `pm_rank6_${t}`]),
  ];
}

/**
 * @param {number[][]} x 1着の木の行列 6艇 × 42列
 * @param {number[]} p 1着の確率（6艇、レースで和1）
 * @param {number[]} cond 条件の艇の添字（0〜5、2着の段は [w]、3着の段は [w, j]。重ならない）
 * @returns {{ cand: number[], rows: number[][] }} 候補の艇の添字と、候補ごとの行
 */
export function stageRows(x, p, cond) {
  if (cond.length < 1 || cond.length > 2 || new Set(cond).size !== cond.length || cond.some((c) => !Number.isInteger(c) || c < 0 || c >= BOATS))
    throw new RangeError("条件の艇は重ならない0〜5の1つか2つ");
  const cand = [0, 1, 2, 3, 4, 5].filter((b) => !cond.includes(b));
  const rest = Math.max(1 - cond.reduce((s, c) => s + p[c], 0), 1e-9);
  const rankRest = descendingRanks(cand.map((b) => p[b]));
  const rank6 = descendingRanks(p);
  const rows = cand.map((b, i) => [
    ...x[b],
    ...cond.flatMap((c) => [c + 1, b - c, ...REL_AT.map((at) => x[b][at] - x[c][at])]),
    p[b], p[b] / rest, rankRest[i],
    ...cond.flatMap((c) => [p[c], rank6[c]]),
  ]);
  return { cand, rows };
}

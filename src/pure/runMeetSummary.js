/**
 * 選手ページのレース一覧の、節ごとの要約の数え方（純関数、オーナー 2026-12-16「レース一覧は B で進める」）。
 *
 * 節の区切りは表と同じ groupRunsByMeet（同じ会場・同じレース名・日付の差が2日以内）。
 * 表の行（getRecentRaces 系の行）から数えるので、表に出ている走と要約が食い違わない。
 *
 * 数え方（画面の注記と PR 本文にも書く）:
 * - 走数 n: 欠場（absent）を除いた行。欠場は absent に別に数える
 * - 1着・3着内: finishRank が 1 / 1〜3 の走。F・転覆・失格・順位不明（rank が付かない走）は n に入れ、3着内には入れない
 * - 平均着順: finishRank が数の走だけ。外した走の数を rankedOut に出す（F・転覆・失格・4〜6着の順位不明）
 * - 平均ST: startTiming が数で、F でない走。出遅れは行から区別できないので入れている（stN に母数）
 */
import { groupRunsByMeet } from "./basicInfoStatsPeriodMeet.js";

const mean = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
const rate = (k, n) => (n > 0 ? k / n : null);

export function runStats(rows) {
  const runs = (rows ?? []).filter((r) => r.absent !== true);
  const ranks = runs.map((r) => r.finishRank).filter((v) => typeof v === "number");
  const sts = runs
    .filter((r) => r.isFlying !== true && typeof r.startTiming === "number")
    .map((r) => r.startTiming);
  const win = ranks.filter((v) => v === 1).length;
  const top3 = ranks.filter((v) => v <= 3).length;
  return {
    n: runs.length,
    absent: (rows ?? []).length - runs.length,
    win,
    top3,
    winRate: rate(win, runs.length),
    top3Rate: rate(top3, runs.length),
    ranked: ranks.length,
    rankedOut: runs.length - ranks.length,
    avgFinish: mean(ranks),
    stN: sts.length,
    avgSt: mean(sts),
  };
}

// 着順の並び（表と同じ順）。数は着順、欠場は "欠"、公式の記号（F・落・失 など）はそのまま、順位不明は "外"
export function finishSequence(rows) {
  return (rows ?? []).map((r) => {
    if (r.absent === true) return "欠";
    if (typeof r.finishRank === "number") return r.finishRank;
    return r.finishMark ?? "外";
  });
}

/**
 * @param {Array} pageRows 表に出ている行（新しい順）
 * @param {Array} baseRows 選手の同じ期間・条件の全部の行（比べる相手）
 * @returns {{ groups: Array<{ key: string, stats: object, sequence: Array }>, base: object }}
 */
export function summarizeMeets(pageRows, baseRows) {
  return {
    groups: groupRunsByMeet(pageRows).map((g) => ({
      key: `${g.firstDate}-${g.venueCode}-${g.raceTitle}`,
      stats: runStats(g.rows),
      sequence: finishSequence(g.rows),
    })),
    base: runStats(baseRows),
  };
}

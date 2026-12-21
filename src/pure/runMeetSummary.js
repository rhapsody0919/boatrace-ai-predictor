/**
 * 選手ページのレース一覧の、節ごとの要約の数え方（純関数、オーナー 2026-12-16「レース一覧は B で進める」）。
 *
 * 節の区切りは表と同じ groupRunsByMeet（同じ会場・同じレース名・日付の差が2日以内）。
 * 表の行（getRecentRaces 系の行）から数えるので、表に出ている走と要約が食い違わない。
 *
 * 数え方（画面の注記と PR 本文にも書く）:
 * - 走数 n: 表の行の数。欠場も入れる（同じ画面の既存の札 vcData の n・1着率の分母・ページ送りの「全N走」と母数をそろえる。
 *   AGENTS の「同じ画面の件数と割合の母数をそろえる」）。欠場の数は absent に別に出す
 * - 1着・3着内: finishRank が 1 / 1〜3 の走。F・転覆・失格・順位不明（rank が付かない走）は n に入れ、3着内には入れない
 * - 平均着順: finishRank が数の走だけ。外した走の数を rankedOut に出す（欠場・F・転覆・失格・4〜6着の順位不明など）
 * - 平均ST: startTiming が数で、F（isFlying か記号 F）・出遅れ（記号 L。ST に 1.99 等が残る）・欠場を外す。
 *   既存の vcData の平均STと同じ（src/utils/racerVenueBoatStats.js）。stN に母数
 */
import { groupRunsByMeet } from "./basicInfoStatsPeriodMeet.js";

const mean = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
const rate = (k, n) => (n > 0 ? k / n : null);

const isAbsent = (r) => r.absent === true || r.finishMark === "欠";
const isFlying = (r) => r.isFlying === true || r.finishMark === "F";

export function runStats(rows) {
  const runs = rows ?? [];
  const ranks = runs.map((r) => r.finishRank).filter((v) => typeof v === "number");
  const sts = runs
    .filter(
      (r) =>
        !isAbsent(r) &&
        !isFlying(r) &&
        r.finishMark !== "L" &&
        typeof r.startTiming === "number",
    )
    .map((r) => r.startTiming);
  const win = ranks.filter((v) => v === 1).length;
  const top3 = ranks.filter((v) => v <= 3).length;
  return {
    n: runs.length,
    absent: runs.filter(isAbsent).length,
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
    if (isAbsent(r)) return "欠";
    if (typeof r.finishRank === "number") return r.finishRank;
    if (isFlying(r)) return "F";
    return r.finishMark ?? "外";
  });
}

/**
 * @param {Array} pageRows 表に出ている行（新しい順）
 * @param {Array} baseRows 選手の同じ期間・条件の全部の行（比べる相手）
 * @returns {{ groups: Array<{ key: string, stats: object, meetStats: object, sequence: Array, meetTotal: number|null, hasPrev: boolean, hasNext: boolean }>, base: object }}
 */
export function summarizeMeets(pageRows, baseRows) {
  const baseGroups = groupRunsByMeet(baseRows);
  // 節がページの境で割れたとき、節の全部の走の数（要約は表に出ている分だけなので、画面が「全N走のうち」と断る）
  const meetOf = (raceId) => baseGroups.find((g) => g.rows.some((r) => r.raceId === raceId));
  return {
    groups: groupRunsByMeet(pageRows).map((g) => {
      const meet = meetOf(g.rows[0].raceId);
      const last = g.rows[g.rows.length - 1];
      return {
        key: `${g.firstDate}-${g.venueCode}-${g.raceTitle}`,
        stats: runStats(g.rows),
        // 節の成績はページの切れ目に関わらず、その節の全部の走から数える（切れていなければ stats と同じ）
        meetStats: runStats(meet?.rows ?? g.rows),
        sequence: finishSequence(g.rows),
        meetTotal: meet?.rows.length ?? null,
        // 続きの向き。行は新しい順なので、節の最初の行より前（新しい側）が前のページ、最後の行より後ろが次のページ
        hasPrev: meet != null && meet.rows[0].raceId !== g.rows[0].raceId,
        hasNext: meet != null && meet.rows[meet.rows.length - 1].raceId !== last.raceId,
      };
    }),
    base: runStats(baseRows),
  };
}

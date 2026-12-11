/**
 * 前検の順位に「N人中」を添えるときの N を決める（M2 比べる相手と母数、取りまとめ 2026-12-10）。
 * N は今節の比べる表の見出し「前検（N人中）」と同じ meetTotal（表示日までの出走表に載った選手の数、BOA-660・BOA-690）。
 * 初日の朝などは出走表に載った人数が前検の全員より少なく、順位が N を超えうる。そのときは「50人中52位」と
 * 食い違って見えるので N を出さず、順位だけにする（null を返す）。
 * @param {unknown} rank 公式の前検の順位（motor_pretest_stats.pretest_rank）
 * @param {unknown} total 今節の選手の数（meetTotal）
 * @returns {number|null} 添える N。添えないときは null
 */
export function pretestTotalOf(rank, total) {
  const r = Number(rank);
  const n = Number(total);
  if (!Number.isInteger(r) || r < 1 || !Number.isInteger(n) || n < 1) return null;
  return r <= n ? n : null;
}

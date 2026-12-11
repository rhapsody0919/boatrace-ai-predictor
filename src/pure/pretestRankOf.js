/**
 * 前検の順位に「N人中」を添えるときの N を決める（M2 比べる相手と母数、取りまとめ 2026-12-10・12-11）。
 * N は、その順位が付いた公式の前検の表（race/rankingmotor）の人数。表は節の中で毎日写し直されるので
 * （src/utils/pretestRows.js）、その選手の採った行と同じ日の写しの、順位のある行を数える。次の節の行は日付が違うので混ざらない。
 * SG と G2 の併催の節は、公式が開催ごとに2つの表に分けて順位を振る（scripts/lib/motorPretestParser.js）。
 * 行には表の区別が残らないので、併催では N を出さない。順位が N を超えるときも出さない（食い違って見えるため）。
 */

/**
 * 日付ごとの、前検の順位のある行の数（主キーが日付・会場・選手なので、1日の行は選手ごとに1つ）
 * @param {Array<{race_date: string, pretest_rank?: number|null}>|null|undefined} rows 今節の前検の行（会場・節の初日以降）
 * @returns {Record<string, number>}
 */
export function rankedCountByDate(rows) {
  const out = {};
  for (const r of rows ?? []) {
    if (r?.pretest_rank === null || r?.pretest_rank === undefined) continue;
    out[r.race_date] = (out[r.race_date] ?? 0) + 1;
  }
  return out;
}

/**
 * @param {{rank: unknown, date: string|null|undefined, countByDate: Record<string, number>|null|undefined,
 *   joint: boolean}} a rank は公式の前検の順位、date はその選手の採った前検の行の日付、joint は併催の節か
 * @returns {number|null} 添える N。添えないときは null
 */
export function pretestTotalOf({ rank, date, countByDate, joint }) {
  if (joint) return null;
  const r = Number(rank);
  const n = Number(countByDate?.[date]);
  if (!Number.isInteger(r) || r < 1 || !Number.isInteger(n) || n < 1) return null;
  return r <= n ? n : null;
}

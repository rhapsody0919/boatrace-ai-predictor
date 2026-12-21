/**
 * 前検の順位に「N人中」を添えるときの N を決める（M2 比べる相手と母数、取りまとめ 2026-12-10・12-11）。
 * N は、その順位が付いた公式の前検の表（race/rankingmotor）の人数。表は節の中で毎日写し直されるので
 * （src/utils/pretestRows.js）、その選手の採った行と同じ日の写しの、順位のある行を数える。次の節の行は日付が違うので混ざらない。
 * SG と G2 の併催の節は、公式が開催ごとに2つの表に分けて順位を振る（scripts/lib/motorPretestParser.js）。
 * 行には表の区別が残らないので、順位が1つの表として通らない日（併催）と併催と分かっている節では N を出さない。順位が N を超えるときも出さない（食い違って見えるため）。
 */

/**
 * 1日の写しが1つの表か（順位が「自分より速いタイムの人数＋1」に全員一致するか）。併催の節は表ごとに1から振るので
 * 一致しない。開催の判定（seriesBoards）は表示日までのレースで選手をつなぐので初日に外れうるため、行そのもので見る
 * @param {Array<{pretest_time: unknown, pretest_rank: unknown}>} day
 */
function isSingleTable(day) {
  const times = day.map((r) => Number(r.pretest_time));
  if (times.some((t) => !Number.isFinite(t))) return false;
  return day.every((r, i) => Number(r.pretest_rank) === 1 + times.filter((t) => t < times[i]).length);
}

/**
 * 日付ごとの、前検の順位のある行の数（主キーが日付・会場・選手なので、1日の行は選手ごとに1つ）。
 * 1つの表として順位が通らない日（併催の2つの表など）は null
 * @param {Array<{race_date: string, pretest_time?: unknown, pretest_rank?: unknown}>|null|undefined} rows 今節の前検の行
 * @returns {Record<string, number|null>}
 */
export function rankedCountByDate(rows) {
  const byDate = new Map();
  for (const r of rows ?? []) {
    if (r?.pretest_rank === null || r?.pretest_rank === undefined) continue;
    byDate.set(r.race_date, [...(byDate.get(r.race_date) ?? []), r]);
  }
  return Object.fromEntries([...byDate].map(([d, day]) => [d, isSingleTable(day) ? day.length : null]));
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

/**
 * 比べる表の見出し「前検（N人中）」の N。見出しは1つの数しか出せないので、節の最初の写し（初日の前検の表）の人数。
 * 最初の写しが1つの表として通らない（null）か、写しが無ければ null（見出しに人数を出さない）
 * @param {Record<string, number|null>|null|undefined} countByDate rankedCountByDate の結果
 * @returns {number|null}
 */
export function pretestTableTotalOf(countByDate) {
  const first = Object.keys(countByDate ?? {}).sort()[0];
  return first === undefined ? null : (countByDate[first] ?? null);
}

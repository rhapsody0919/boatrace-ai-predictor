// ブラウザの置き場（src/services/core.js の withCache）で、キーの値を何ミリ秒使い回すか。
// 当日の締切前後で変わる物（下の名指し）は60秒。30分だと締切前の30分をほぼ覆う。
// 過去走の集計の重い読みは、当日の race_id のキーでも30分のまま（急増の時の読みを増やさない）。日付の区切りは JST

export const CACHE_TTL = 30 * 60 * 1000;
export const TODAY_CACHE_TTL = 60 * 1000;
// 過去レースの分析データは変わらないので長くする（レース単位の分析は1レースで約0.5MB。egress の削減）
export const PAST_RACE_CACHE_TTL = 7 * 24 * 60 * 60 * 1000;

// 欠場・出走表、展示・進入・部品・体重、オッズ、結果のキー。版（-v2 等）は上がっても当たる
const LIVE_KEY =
  /^((predictions(-light)?|races)-\d{4}|(race-entries-detail|race-entry-official-rates|race-entry-racers|race-entry-weights|race-exhibition-basics|race-exhibition-time-breakdown|original-exhibition|race-motor-maintenance|race-odds-snapshots|race-odds-final|race-result-summary)(-v\d+)?-)/;
// race_id（YYYY-MM-DD-VV-RR）で終わるキー
const TRAILING_RACE_DATE = /(\d{4}-\d{2}-\d{2})-\d{2}-\d{2}(?::.*)?$/;

const jstDate = (ms) =>
  new Date(ms + 9 * 60 * 60 * 1000).toISOString().slice(0, 10);

/**
 * @param {string} key withCache のキー
 * @param {number} storedAt 値を置いた時刻。当日までに置いた値は、日付が変わっても長い時間に延ばさない
 *   （結果の出る前の値が、翌日から7日使い回される）
 * @param {number} now
 * @param {number} [ttl] 呼び手が明示した時間。名指しのキーは当日は60秒を超えない
 */
export function cacheTtlMs(key, storedAt, now, ttl) {
  const text = String(key);
  const today = jstDate(now);
  const keyDate = text.match(/\d{4}-\d{2}-\d{2}/g)?.sort().at(-1);
  // キーの日が来る前か当日に置いた値（中身がまだ変わりうる時に置いた）
  const early = keyDate !== undefined && keyDate >= jstDate(storedAt);
  const raceDate = text.match(TRAILING_RACE_DATE)?.[1];
  const past = raceDate !== undefined && raceDate < today;
  const base = ttl ?? (past ? PAST_RACE_CACHE_TTL : CACHE_TTL);
  if (!early) return base;
  if (LIVE_KEY.test(text) && keyDate <= today)
    return Math.min(base, TODAY_CACHE_TTL);
  return Math.min(base, CACHE_TTL);
}

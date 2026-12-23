/**
 * /my「お気に入り会場の今日」の会場カード（案A、オーナー 2026-12-23）。
 * ☆の会場ごとに、節の名前・グレード・何日目・次のレースと締切までの分・ここまでのイン1着を作る。
 * 状態と次のレースは buildFavoritesFallback と同じ物（中止の判定は呼び手が渡す）。取得は今日のレース（getRaces）の応答だけで、新しい DB の読みは無い。
 * 並びは次の締切が早い順（開催中）→ 終了 → 中止・順延 → 開催なし。同じ状態の中は☆の保存順
 */
import { buildFavoritesFallback } from "./favoriteRuns.js";

const STATE_ORDER = { open: 0, finished: 1, cancelled: 2, closed: 3 };
const toMinutes = (hhmm) => {
  const [h, m] = String(hhmm).split(":").map(Number);
  return Number.isInteger(h) && Number.isInteger(m) ? h * 60 + m : null;
};

/** 締切までの分（HH:MM どうし。nowHHMM が無い・次のレースが無い・過ぎているときは null） */
export function minutesUntil(startTime, nowHHMM) {
  if (!startTime || !nowHHMM) return null;
  const diff = toMinutes(startTime) - toMinutes(nowHHMM);
  return Number.isFinite(diff) && diff >= 0 ? diff : null;
}

/**
 * ここまでのイン（1号艇）の1着。結果が確定したレース（result.rank1 がある。get_today_races が確定後にだけ入れる、docs/db-migration/110）だけを数える。
 * 中止のレースは数えない。結果が1件も届いていなければ total は 0（呼び手は行を出さない）
 */
export function inWinsOf(races, isCancelled) {
  const done = races.filter((race) => !isCancelled(race) && race.result?.rank1 != null);
  return { wins: done.filter((race) => race.result.rank1 === 1).length, total: done.length };
}

/**
 * @param {ReadonlyArray<object>} venuesData venuesFromTodayRaces の結果
 * @param {ReadonlyArray<number>} venueCodes ☆の会場（保存順）
 * @param {string|null} nowHHMM
 * @param {{isCancelled: (race: object) => boolean}} options
 */
export function buildVenueTodayCards(venuesData, venueCodes, nowHHMM, { isCancelled }) {
  const { favVenues } = buildFavoritesFallback(venuesData, venueCodes, nowHHMM, { isCancelled });
  const byCode = new Map(venuesData.map((venue) => [venue.placeCd, venue]));
  const cards = favVenues.map((venue, index) => {
    const races = byCode.get(venue.venueCode)?.races ?? [];
    return {
      ...venue,
      index,
      races,
      grade: races.find((race) => race.raceGrade != null)?.raceGrade ?? null,
      seriesName: races.find((race) => race.raceTitle)?.raceTitle ?? null,
      minutesToNext: venue.state === "open" ? minutesUntil(venue.nextStartTime, nowHHMM) : null,
      inWin: inWinsOf(races, isCancelled),
    };
  });
  return cards.sort(
    (a, b) =>
      STATE_ORDER[a.state] - STATE_ORDER[b.state] ||
      (a.state === "open" ? String(a.nextStartTime).localeCompare(String(b.nextStartTime)) : 0) ||
      a.index - b.index,
  );
}

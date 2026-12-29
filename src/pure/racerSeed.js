/**
 * 選手ページの「種」: サーバーが生の HTML に埋め、React が最初の描画の初期値にする材料（ADR-0114 の 2026-12-29 追記）。
 * createRoot の最初の描画は #root を置き換えるので、本文だけでは取得が遅いときに名前と成績が消える。副作用なし
 */
import { parseRaceId } from "./raceId.js";

/** 種の形の版。読み手は違えば捨てる（配備をまたいで CDN に残った材料のため） */
export const RACER_SEED_VERSION = 1;

/** 種を置く script の id（#root の外。React の最初の描画で消えない） */
export const RACER_SEED_ELEMENT_ID = "racer-seed";

const COURSE_KEYS = ["entries", "p1", "p2", "p3", "avg_st", "f", "l0", "l1", "k0", "k1"];

/** racer_period_stats の列。画面の取得（src/services の getRacerAllPeriodStats）と同じ */
export const RACER_SEED_PERIOD_COLUMNS = [
  "period_year", "period_no", "calc_from", "calc_to", "grade", "win_rate", "top2_rate",
  "starts", "first_count", "second_count", "finals", "wins", "avg_st",
  ...[1, 2, 3, 4, 5, 6].flatMap((c) => COURSE_KEYS.map((k) => `c${c}_${k}`)),
].join(",");

/**
 * @param {{profile: object, grade: string|null, latestRaceId?: string|null, periodRows: object[]}} material
 * @param {string} racerId 登録番号（URL の字のまま）
 */
export function buildRacerSeed({ profile, grade, latestRaceId = null, periodRows }, racerId) {
  return {
    seedV: RACER_SEED_VERSION,
    racerId,
    profile,
    grade,
    latestRaceDate: latestRaceId ? (parseRaceId(latestRaceId)?.date ?? null) : null,
    periodRows,
  };
}

/** script type="application/json" の中に置く字。`<` を全て逃がし、値の中の閉じタグで抜けないようにする */
export const serializeRacerSeed = (seed) => JSON.stringify(seed).replaceAll("<", "\\u003c");

/**
 * 埋められた種を読む。無い・壊れた JSON・版違い・別の選手の種は null（種が無いときと同じ動きにする）
 * @param {string|null|undefined} text
 * @param {string} racerId URL の登録番号
 */
export function parseRacerSeed(text, racerId) {
  if (!text) return null;
  let seed;
  try {
    seed = JSON.parse(text);
  } catch {
    return null; // 壊れた JSON は種なし（画面は今までどおり取得して描く）
  }
  const usable =
    seed?.seedV === RACER_SEED_VERSION &&
    seed.racerId === racerId &&
    typeof seed.profile?.name === "string" &&
    Array.isArray(seed.periodRows);
  return usable ? seed : null;
}

// @ts-check
/**
 * レースの出走6艇の「新人」の札（docs/design/race-rookie-badge/spec.md、オーナー承認 2026-12-08）の判定（純関数）。
 * 新人の定義は outer-boats-alert（docs/design/outer-boats-alert/plan.md §2「画面の新人」）と同じ:
 * 登録番号 5070 以上で、最初の出走の日からこのレースの日まで 730日以内。公式のデビュー日は使わない。
 * 走数は公式の出走の扱い（src/pure/racerCareerStats.js の isCareerStart）で、このレースの日の前日まで。
 */

/** 新人の札の対象になる登録番号の下限（outer-boats-alert の manifest の 5069 の次） */
export const ROOKIE_MIN_RACER_ID = 5070;
/** 最初の出走からの日数の上限（2年） */
export const ROOKIE_WINDOW_DAYS = 730;
/**
 * この日より前のレースには札を出さない。run_facts の起点（2019-04-01）から730日に満たない期間は、
 * 起点より前から走っている選手の「最初の出走」が起点に寄り、新人に見えうるため（wording-editor の審査）
 */
export const ROOKIE_BADGE_FROM = "2021-04-01";
/** 公式の出走に入れる着のコード（isCareerStart が true のもの。L0・K0・S0・00 は入れない） */
export const CAREER_START_CODES = Object.freeze([
  "01", "02", "03", "04", "05", "06", "F", "L1", "K1", "S1", "S2",
]);

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * race_id（`YYYY-MM-DD-VV-RR`）のレースの日。形が違えば null
 * @param {string|null|undefined} raceId
 * @returns {string|null}
 */
export function raceDateOf(raceId) {
  const m = typeof raceId === "string" ? /^(\d{4}-\d{2}-\d{2})-/.exec(raceId) : null;
  return m ? m[1] : null;
}

/**
 * 走数を読む対象の選手（登録番号が下限以上）。レースの日が札を出す日より前なら空
 * @param {readonly (string|number|null|undefined)[]} racerIds
 * @param {string|null} raceDate
 * @returns {string[]} 重複を除いた登録番号の文字列
 */
export function rookieCandidateIds(racerIds, raceDate) {
  if (!raceDate || raceDate < ROOKIE_BADGE_FROM) return [];
  const ids = racerIds
    .filter((id) => id !== null && id !== undefined && id !== "")
    .map((id) => Number(id))
    .filter((id) => Number.isInteger(id) && id >= ROOKIE_MIN_RACER_ID)
    .map(String);
  return [...new Set(ids)];
}

/**
 * 札の中身。新人でなければ null。前日までの出走が0なら starts: 0（画面は「初出走」）
 * @param {{raceDate: string, firstDate: string|null, starts: number}} input
 *   firstDate は前日までの最初の出走の日（無ければ null）、starts は前日までの出走の数
 * @returns {{starts: number}|null}
 */
export function rookieBadgeOf({ raceDate, firstDate, starts }) {
  if (!Number.isInteger(starts) || starts < 0) throw new Error(`rookieBadgeOf: starts が0以上の整数でない: ${starts}`);
  if (starts === 0 || firstDate === null) return { starts: 0 };
  const days = (Date.parse(`${raceDate}T00:00:00Z`) - Date.parse(`${firstDate}T00:00:00Z`)) / DAY_MS;
  if (!Number.isFinite(days)) throw new Error(`rookieBadgeOf: 日付が読めない: ${raceDate}・${firstDate}`);
  return days <= ROOKIE_WINDOW_DAYS ? { starts } : null;
}

/**
 * 「人気と実際の勝ち数」の計算（純関数）。締切時の3連単オッズから艇ごとの1着・3着内の確率を出し、
 * 選手ごとに「実際の数」と「人気どおりなら（確率の合計）」を足す。設計: docs/design/racer-popularity-record/design.md
 * 確率は (1/オッズ)^POPULARITY_GAMMA を組番ごとに取り、数えない艇を含む組を外して合計1にそろえる。
 */

// 組番の確率に掛けるべき乗の係数。変えるときは POPULARITY_RULE_VERSION も上げて全期間を数え直す
export const POPULARITY_GAMMA = 1.08;
export const POPULARITY_RULE_VERSION = 1;

const BOATS = [1, 2, 3, 4, 5, 6];
const TRIFECTA_KEYS = BOATS.flatMap((a) =>
  BOATS.flatMap((b) => BOATS.filter((c) => a !== b && a !== c && b !== c).map((c) => `${a}-${b}-${c}`)),
);

/**
 * 1レースの艇ごとの数。数えないレースは skip に理由を返す。
 * @param {object} race
 * @param {Object<string, number>|null} race.trifecta 3連単120通りのオッズ（race_odds_final.trifecta_all）
 * @param {{rank1: number|null, rank2: number|null, rank3: number|null, is_cancelled?: boolean, race_status?: string|null}|null} race.result
 * @param {number[]} [race.excludedBoats] 返還（F・L・欠場）の艇（race_results.refund_boats）。走に数えず、確率は残りの艇で合わせ直す。
 *   2・3着の欄に残っていてもレースは数え、1着の欄にあるレースは数えない（BOA-1108 と同じ）
 * @param {number[]} [race.unplacedBoats] 走には数えるが着に数えない艇（完走が3艇未満で rank を埋めた非完走の艇）
 * @returns {{skip: "no_result"|"no_race"|"no_odds"|"few_boats"|"refunded_winner"} | {boats: Array<{boat: number, win: 0|1, top3: 0|1, winExp: number, top3Exp: number}>}}
 */
export function racePopularityRecord({ trifecta, result, excludedBoats = [], unplacedBoats = [] }) {
  if (!result || !result.rank1) return { skip: "no_result" };
  if (result.is_cancelled || result.race_status === "no_race") return { skip: "no_race" };
  if (!trifecta || TRIFECTA_KEYS.some((k) => !(k in trifecta))) return { skip: "no_odds" };
  const excluded = new Set(excludedBoats);
  const ranks = [result.rank1, result.rank2, result.rank3];
  const counted = BOATS.filter((b) => !excluded.has(b));
  if (counted.length < 4) return { skip: "few_boats" };
  if (excluded.has(result.rank1)) return { skip: "refunded_winner" };

  // 票の無い組（0・空）は確率0
  const combos = TRIFECTA_KEYS.map((key) => {
    const boats = key.split("-").map(Number);
    const odds = Number(trifecta[key]);
    const weight = odds > 0 && !boats.some((b) => excluded.has(b)) ? (1 / odds) ** POPULARITY_GAMMA : 0;
    return { boats, weight };
  });
  const total = combos.reduce((sum, c) => sum + c.weight, 0);
  if (!(total > 0)) return { skip: "no_odds" };
  const probability = (match) => combos.filter(match).reduce((sum, c) => sum + c.weight, 0) / total;

  const unplaced = new Set(unplacedBoats);
  return {
    boats: counted.map((boat) => ({
      boat,
      win: !unplaced.has(boat) && result.rank1 === boat ? 1 : 0,
      top3: !unplaced.has(boat) && ranks.includes(boat) ? 1 : 0,
      winExp: probability((c) => c.boats[0] === boat),
      top3Exp: probability((c) => c.boats.includes(boat)),
    })),
  };
}

/**
 * 艇ごとの数を選手ごとに足す。
 * @param {Array<{racerId: number, win: number, top3: number, winExp: number, top3Exp: number}>} runs
 * @returns {Map<number, {runs: number, wins: number, top3: number, winExp: number, top3Exp: number}>}
 */
export function sumByRacer(runs) {
  const out = new Map();
  for (const r of runs) {
    const s = out.get(r.racerId) ?? { runs: 0, wins: 0, top3: 0, winExp: 0, top3Exp: 0 };
    out.set(r.racerId, {
      runs: s.runs + 1,
      wins: s.wins + r.win,
      top3: s.top3 + r.top3,
      winExp: s.winExp + r.winExp,
      top3Exp: s.top3Exp + r.top3Exp,
    });
  }
  return out;
}

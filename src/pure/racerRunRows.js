/**
 * 1選手の走ごとの行（推移の図の1走1点と、押したときの枠の中身）を、出走の行・結果・本番ST の行から作る。
 * T-27（展示タイム）・T-24（展示ST と本番ST）を日平均から走ごとの実際の値へ作り直す
 * （オーナー 2026-11-30「事実として、時系列で表現できるものは表現したい。」）。
 * race_id は "YYYY-MM-DD-VV-RR"。result の rank1〜rank6 は「その着の艇番」。
 */

/** その艇の着順（1〜6着にいなければ null） */
export function finishRankOf(result, boat) {
  for (let k = 1; k <= 6; k++) if (result?.[`rank${k}`] === boat) return k;
  return null;
}

/**
 * @param {Array<{race_id: string, boat_number: number}>} entries 出走の行
 * @param {{results?: Array<object>, starts?: Array<object>}} rows race_results と race_start_timings の行
 * @returns {Array<{raceId: string, date: string, venueCode: number, raceNo: number, boatNumber: number,
 *   entryCourse: number|null, finishRank: number|null, finishMark: string|null,
 *   startTiming: number|null, isFlying: boolean}>} race_id の古い順（本番ST は押した枠の「ST」に出す）
 */
export function runRowsOf(entries, { results = [], starts = [] } = {}) {
  const resultBy = new Map(results.map((r) => [r.race_id, r]));
  const startBy = new Map(starts.map((s) => [`${s.race_id}-${s.boat_number}`, s]));
  return [...entries]
    .sort((a, b) => a.race_id.localeCompare(b.race_id))
    .map((e) => {
      const s = startBy.get(`${e.race_id}-${e.boat_number}`);
      return {
        raceId: e.race_id,
        date: e.race_id.slice(0, 10),
        venueCode: Number(e.race_id.slice(11, 13)),
        raceNo: Number(e.race_id.slice(14, 16)),
        boatNumber: e.boat_number,
        entryCourse: s?.entry_course ?? null,
        finishRank: finishRankOf(resultBy.get(e.race_id), e.boat_number),
        finishMark: s?.finish_mark ?? (s?.is_flying ? "F" : null),
        startTiming: s?.start_timing == null ? null : Number(s.start_timing),
        isFlying: s?.is_flying === true,
      };
    });
}

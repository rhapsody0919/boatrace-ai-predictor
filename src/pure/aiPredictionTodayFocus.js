/**
 * /ai-prediction の「今日の注目」: AI予想タブで1着の見込みが高いレースの上位N件（承認モック 12/18 の「今日の注目」）。
 * 材料は listPicks（src/pure/todayAiPicks.js）の結果。本命＝1着の見込みが最も高い艇（同じ値は艇番の小さい方）。
 * 上位は「朝の見込みの高さ」だけで決める（締切前かどうかでは選ばない）。結果が出た行には着を付ける（外れも隠さない。返還のあったレースも着を付ける）。
 * 欠場・中止はレースの結果の後に分かるので、結果が入ると一覧から外れ、次のレースが繰り上がることがある（/today の一覧と同じ）。
 */

/**
 * @param {ReturnType<typeof import("./todayAiPicks.js").listPicks>} items 締切の早い順
 * @param {Map<string, Map<number, number>>} finishByRace race_id→艇番→着（結果の確定したレース全部。返還のあったレースも含む。完走しなかった艇は Map に無い）
 * @param {number} [n]
 * @returns {{race_id: string, venue_code: number, race_number: number, start_time: string|null, boat: number, shown: string, finished: boolean, rank: number|null}[]} 見込みの高い順（同じなら締切の早い順）
 */
export function focusPicks(items, finishByRace, n = 5) {
  return items
    .map((it, i) => ({ it, i, win: Number(it.shown[it.fav - 1]) })) // 表示の%と同じ値で並べる（同じレースの中の同値で小数1桁に変わる行がある）
    .sort((a, b) => b.win - a.win || a.i - b.i)
    .slice(0, n)
    .map(({ it }) => {
      const finish = finishByRace.get(it.race_id);
      return {
        race_id: it.race_id,
        venue_code: it.venue_code,
        race_number: it.race_number,
        start_time: it.start_time,
        boat: it.fav,
        shown: it.shown[it.fav - 1],
        finished: finish !== undefined,
        rank: finish?.get(it.fav) ?? null,
      };
    });
}

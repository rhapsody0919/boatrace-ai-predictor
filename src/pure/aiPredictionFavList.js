/**
 * /ai-prediction の「昨日の本命の着順（全レース）」の行を作る（純関数）。
 * 本命＝AI予想タブで1着の見込みが最も高い艇（同じ値は艇番の小さい方。src/pure/todayAiPicks.js の listPicks の fav）。
 * 結果（着順）が確定したレースだけを並べる。結果の無いレースは行にしない（「着なし」と区別するため）。
 * 上のまとめ（outer_alert_daily.picks）と母数をそろえるため、朝の集計と同じ条件で除く（isCountedResult。scripts/daily/generate-rookie-daily.js の isExcluded と同じ）。
 * それでも、朝の集計の後に結果が確定したレースがあると、件数が少し違うことがある。
 */

/** race_results の行を数えるか: 返還艇（refund_boats が空でない）と、1〜3着が揃わないレースは数えない。isExcluded の結果の条件と同じ（NULL の refund_boats は未判定なので除かない） */
export function isCountedResult(row) {
  if (Array.isArray(row.refund_boats) && row.refund_boats.length > 0) return false;
  return row.rank1 != null && row.rank2 != null && row.rank3 != null;
}

/**
 * @param {ReturnType<typeof import("./todayAiPicks.js").listPicks>} items 本命と1着の見込みつきのレース（締切の早い順）
 * @param {Map<string, Map<number, number>>} finishByRace race_id→艇番→着（完走しなかった艇は Map に無い。結果の無いレースは入っていない）
 * @param {Map<string, Map<number, {name: string, grade: string|null}>>} entries race_id→艇番→選手名・級
 * @returns {{race_id: string, venue_code: number, race_number: number, start_time: string|null, boat: number, name: string, grade: string|null, shown: string, rank: number|null}[]}
 */
export function favRows(items, finishByRace, entries) {
  return items
    .filter((it) => finishByRace.has(it.race_id))
    .map((it) => {
      const entry = entries.get(it.race_id)?.get(it.fav);
      return {
        race_id: it.race_id,
        venue_code: it.venue_code,
        race_number: it.race_number,
        start_time: it.start_time,
        boat: it.fav,
        name: entry?.name ?? "",
        grade: entry?.grade ?? null,
        shown: it.shown[it.fav - 1],
        rank: finishByRace.get(it.race_id).get(it.fav) ?? null,
      };
    });
}

/** 着ごとの件数（4着以下と着なしは「4着以下」にまとめる）。1着の件数は、まとめの「本命が1着だった回数」と同じ母数の同じ数になる（結果の確定が朝の集計の後のレースを除く） */
export function rankTally(rows) {
  const t = { 1: 0, 2: 0, 3: 0, rest: 0 };
  for (const r of rows) {
    if (r.rank !== null && r.rank <= 3) t[r.rank] += 1;
    else t.rest += 1;
  }
  return t;
}

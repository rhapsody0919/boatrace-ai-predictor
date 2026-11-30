/**
 * 今節の平均着順点（得点率）を、選手ごとに「その日の終わりの時点」で日ごとに並べる（純関数、R-205）。
 * 思考アシストの深掘りで、6艇の今節の点を日ごとの線にするのに使う。
 *
 * 材料は今節タブと同じ `getMeetScoreboard` の entries（表示中のレースより前の走）。
 * 点の数え方は `computeSeriesScore`（種別ごとの配点・予選の終わりで止める・欠場を数えない）をそのまま使う。
 * 公式の得点率一覧（officialByRacer）と前夜の減点は日ごとに復元できないので使わない（当社の計算）。
 * 表示中のレースの日の走は含めない（深掘りの「前日まで」とそろえる）。予選の後の日は並べない
 *
 * @param {{entries?: Array<{raceId: string, racerId: number}>, prelimEndRaceId?: string|null}|null} board
 * @param {Array<number>} racerIds 線を引く選手
 * @param {string} raceDate 表示中のレースの日（`YYYY-MM-DD`）。この日より前の日だけを並べる
 * @returns {{days: Array<string>, byRacer: Map<number, Array<number|null>>}}
 *   days は古い順。byRacer の値は days と同じ並びの得点率（まだ走っていない日は null）
 */
import { computeSeriesScore } from "./seriesPoints.js";

export function seriesDailyRates(board, racerIds, raceDate) {
  const entries = Array.isArray(board?.entries) ? board.entries : [];
  const prelimEndRaceId = board?.prelimEndRaceId ?? null;
  const dayOf = (e) => e.raceId.slice(0, 10);
  // 予選の後の日は並べない（得点率は予選の終わりで止まるので、線が水平に伸びて「準優でも変わらなかった」と読める）
  const prelimEndDay = prelimEndRaceId ? prelimEndRaceId.slice(0, 10) : null;
  const days = [...new Set(entries.map(dayOf))]
    .filter((d) => d < raceDate && (!prelimEndDay || d <= prelimEndDay))
    .sort();
  const byRacer = new Map(
    (racerIds ?? []).map((id) => {
      const runs = entries.filter((e) => e.racerId === id);
      return [
        id,
        days.map(
          (d) =>
            computeSeriesScore(
              runs.filter((e) => dayOf(e) <= d),
              { prelimEndRaceId },
            ).rate,
        ),
      ];
    }),
  );
  return { days, byRacer };
}

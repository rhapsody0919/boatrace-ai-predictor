/**
 * 今節の順位（当サイトの計算）を、選手ごとに「その日の終わりの時点」で日ごとに並べる（純関数、/my のレースボードの R3a）。
 * docs/design/my-dashboard/race-board.md §3「今節の順位は」の決まりを守る。
 *
 * - 材料は `seriesDailyRates` と同じ `getMeetScoreboard` の entries（表示中のレースより前の走）と prelimEndRaceId。
 *   率は `computeSeriesScore` の得点率。公式の得点率・減点・途中帰郷の今の値は使わない（日ごとに復元できない）
 * - 母集団は、その日までに率が付いた選手。併催（`seriesRacerIds` がある時）は表示の6艇の開催の選手だけ
 * - 途中帰郷は `withdrawnByAbsence` と同じ定義（手元で最後の日に走らず、前の日まで走った選手）。最後に走った日の
 *   翌日から母集団から外す（その日までは順位に入る）
 * - 順位は率の高い順。同じ率は同じ順位（1, 2, 2, 4）。まだ率の無い選手は null
 * - 並べる日は `seriesDailyRates` と同じ（表示中のレースの日より前・予選の終わりの日まで）
 *
 * @param {{entries?: Array<{raceId: string, racerId: number}>, prelimEndRaceId?: string|null, seriesRacerIds?: Array<number>|null}|null} board
 * @param {Array<number>} racerIds 線を引く選手（6艇）
 * @param {string} raceDate 表示中のレースの日（`YYYY-MM-DD`）
 * @returns {{days: Array<string>, sizes: Array<number>, byRacer: Map<number, Array<number|null>>}}
 *   days は古い順。sizes はその日の母集団の人数（「N人中」）。byRacer の値は days と同じ並びの順位
 */
import { computeSeriesScore, withdrawnByAbsence } from "./seriesPoints.js";

const dayOf = (e) => e.raceId.slice(0, 10);

export function seriesDailyRanks(board, racerIds, raceDate) {
  const series = Array.isArray(board?.seriesRacerIds) ? new Set(board.seriesRacerIds) : null;
  const entries = (Array.isArray(board?.entries) ? board.entries : []).filter(
    (e) => e.racerId != null && (!series || series.has(e.racerId)),
  );
  const prelimEndRaceId = board?.prelimEndRaceId ?? null;
  const prelimEndDay = prelimEndRaceId ? prelimEndRaceId.slice(0, 10) : null;
  const allDays = [...new Set(entries.map(dayOf))].sort();
  const days = allDays.filter((d) => d < raceDate && (!prelimEndDay || d <= prelimEndDay));

  // 途中帰郷: 手元の最後の日（表示中のレースの日の前の走を含む）で判定し、最後に走った日を覚える
  const lastDay = allDays.at(-1);
  const lastRunDay = new Map();
  for (const e of entries) if ((lastRunDay.get(e.racerId) ?? "") < dayOf(e)) lastRunDay.set(e.racerId, dayOf(e));
  const withdrawn = new Set(
    lastDay ? withdrawnByAbsence(entries.map((e) => ({ race_id: e.raceId, racer_id: e.racerId })), lastDay) : [],
  );

  const runsOf = new Map();
  for (const e of entries) runsOf.set(e.racerId, [...(runsOf.get(e.racerId) ?? []), e]);

  const sizes = [];
  const rankByDay = days.map((d) => {
    const rates = new Map();
    for (const [id, runs] of runsOf) {
      if (withdrawn.has(id) && lastRunDay.get(id) < d) continue;
      const { rate } = computeSeriesScore(runs.filter((e) => dayOf(e) <= d), { prelimEndRaceId });
      if (rate != null) rates.set(id, rate);
    }
    sizes.push(rates.size);
    const sorted = [...rates.values()];
    return new Map([...rates].map(([id, rate]) => [id, 1 + sorted.filter((r) => r > rate).length]));
  });

  const byRacer = new Map((racerIds ?? []).map((id) => [id, rankByDay.map((ranks) => ranks.get(id) ?? null)]));
  return { days, sizes, byRacer };
}

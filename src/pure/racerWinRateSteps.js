/**
 * 選手の勝率の推移を公式の期ごとの段で出すための形（2026-11-24 オーナー決定「勝率は期ごとの段」）。
 * 値は公式の期別成績（racer_period_stats、fan）の勝率。横の札は算出期間（成績を取った期間）で書く。
 * 公式の「Y年前期・後期」は級を使う期の名前で、算出期間とは半年ずれるため札に使わない。
 * 出走表の全国勝率は期の値ではない（直近の成績から算出した値）ので、段に混ぜない。
 *
 * 期は「レース日より前に終わった期」の直近5つ（getRacerPeriodStats が取る範囲）。
 * 直前に終わった期をまだ取り込んでいないとき（latestImported が false）はその期を外し、残りの4つを出して
 * pending に外した期を入れる（PeriodBox の前期と同じ判定。src/pure/basicInfoStatsPeriodMeet.js）。
 */
import {
  periodsEndedBefore,
  RECENT_PERIOD_COUNT,
} from "./basicInfoStatsPeriodMeet.js";

/**
 * 選手の期別成績（racer_period_stats）から取る列。getRacerPeriodStats の select と、periodColumns が読む列をそろえる。
 * grade はその期の成績で決まった級（V-29・V-34 の期ごとの級）
 */
export const PERIOD_STATS_COLUMNS = Object.freeze([
  "racer_id",
  "period_year",
  "period_no",
  "calc_from",
  "calc_to",
  "win_rate",
  "top2_rate",
  "avg_st",
  "starts",
  "finals",
  "wins",
  "grade",
  // 3連対率は列が無いので、1・2着の回数とコース別の3着の回数から出す（racerOfficialPeriodStats と同じ式）
  "first_count",
  "second_count",
  "c1_p3",
  "c2_p3",
  "c3_p3",
  "c4_p3",
  "c5_p3",
  "c6_p3",
]);

/**
 * @param {{rows: Array<Object>, latestImported?: boolean}|null|undefined} result getRacerPeriodStats の戻り値
 * @param {Array<number>} racerIds 6艇の登録番号
 * @param {string} raceDate `YYYY-MM-DD`
 * @returns {{periods: Array<{calcFrom: string, calcTo: string}>,
 *            byRacer: Map<number, Array<{winRate: number, starts: number|null}|null>>,
 *            pending: {calcFrom: string, calcTo: string}|null}|null}
 *   periods は古い順。byRacer の各配列は periods と同じ並びで、記録の無い期（出走0・休み・登録前）は null。
 *   取得前・取得できない（rows が無い）ときは null
 */
export function winRateSteps(result, racerIds, raceDate) {
  if (!Array.isArray(result?.rows)) return null;
  const all = periodsEndedBefore(raceDate, RECENT_PERIOD_COUNT + 1);
  if (all.length === 0) return null;
  const notYet = result.latestImported === false;
  const shown = (notYet ? all.slice(1) : all).slice().reverse();
  const byRacer = new Map(
    racerIds.filter(Boolean).map((id) => [
      id,
      shown.map((p) => {
        const row = result.rows.find(
          (r) =>
            r.racer_id === id &&
            r.period_year === p.periodYear &&
            r.period_no === p.periodNo,
        );
        // 出走0の期は win_rate が NULL（fanPeriodRows）。段を描かない
        return row && row.win_rate !== null && row.win_rate !== undefined
          ? { winRate: Number(row.win_rate), starts: row.starts ?? null }
          : null;
      }),
    ]),
  );
  return {
    periods: shown.map(({ calcFrom, calcTo }) => ({ calcFrom, calcTo })),
    byRacer,
    pending: notYet
      ? { calcFrom: all[0].calcFrom, calcTo: all[0].calcTo }
      : null,
  };
}

/**
 * 段の札の2行の部品（例 24/05〜10月、年をまたぐ期は 24/11〜25/04。visual-designer 11/25）。
 * 文字（「〜」「月」）は呼び手が訳の文で付ける
 * @param {{calcFrom: string, calcTo: string}} period
 * @returns {{from: string, to: string, month: number|null}} month は同じ年に終わる期の終わりの月（to は使わない）
 */
export function stepLabelParts({ calcFrom, calcTo }) {
  const ym = (d) => `${d.slice(2, 4)}/${d.slice(5, 7)}`;
  const sameYear = calcFrom.slice(0, 4) === calcTo.slice(0, 4);
  return {
    from: ym(calcFrom),
    to: ym(calcTo),
    month: sameYear ? Number(calcTo.slice(5, 7)) : null,
  };
}

const numOrNull = (v) =>
  v === null || v === undefined || v === "" ? null : Number(v);

/**
 * 1人の選手の直近の期を、古い順に勝率・2連率・平均ST・優出・優勝・出走で並べる（R-10「期の段」）。
 * 期の選び方は winRateSteps と同じ（直前の期を取り込む前はその期を外す）。
 * @param {{rows: Array<Object>, latestImported?: boolean}|null|undefined} result getRacerPeriodStats の戻り値
 * @param {number} racerId
 * @param {string} raceDate `YYYY-MM-DD`
 * @returns {Array<{calcFrom: string, calcTo: string, starts: number|null, winRate: number|null,
 *   top2Rate: number|null, avgSt: number|null, finals: number|null, wins: number|null, grade: string|null}|null>|null}
 *   記録の無い期は calcFrom・calcTo だけ持ち、値は null。取得前・取得できないときは null。
 *   grade はその期の成績で決まった級（適用は算出期間の終わりの2か月後から半年。docs/knowledge/data-definitions.md）
 */
/** 3連対率（%、小数1桁の切り捨て）。コース別の3着の列が全部 NULL の期は3着の回数が分からないので null */
function top3RateOf(row, starts) {
  const thirds = [1, 2, 3, 4, 5, 6].map((c) => numOrNull(row[`c${c}_p3`]));
  const first = numOrNull(row.first_count);
  const second = numOrNull(row.second_count);
  if (thirds.every((v) => v === null) || first === null || second === null)
    return null;
  const sum = first + second + thirds.reduce((a, v) => a + (v ?? 0), 0);
  // 公式の見せ方に合わせて小数1桁の切り捨て（2連率と同じ。浮動小数の誤差で 57.999… にならないよう小さな値を足す）
  return Math.floor((sum * 1000) / starts + 1e-9) / 10;
}

export function periodColumns(result, racerId, raceDate) {
  if (!Array.isArray(result?.rows) || !racerId) return null;
  const all = periodsEndedBefore(raceDate, RECENT_PERIOD_COUNT + 1);
  if (all.length === 0) return null;
  const shown = (result.latestImported === false ? all.slice(1) : all)
    .slice()
    .reverse();
  return shown.map((p) => {
    const row = result.rows.find(
      (r) =>
        r.racer_id === racerId &&
        r.period_year === p.periodYear &&
        r.period_no === p.periodNo,
    );
    const starts = numOrNull(row?.starts);
    // 出走0の期は率・平均STを出さない（公式も「-」）
    const ran = starts !== null && starts > 0;
    return {
      calcFrom: p.calcFrom,
      calcTo: p.calcTo,
      starts,
      winRate: ran ? numOrNull(row.win_rate) : null,
      top2Rate: ran ? numOrNull(row.top2_rate) : null,
      avgSt: ran ? numOrNull(row.avg_st) : null,
      top3Rate: ran ? top3RateOf(row, starts) : null,
      finals: row ? numOrNull(row.finals) : null,
      wins: row ? numOrNull(row.wins) : null,
      grade: row?.grade ?? null,
    };
  });
}

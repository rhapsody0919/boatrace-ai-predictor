/**
 * 出走表の基本情報の「勝率の推移」に、今期の途中（当サイトの集計、racer_term_stats）を点線で足してよいレースか（案B）。
 * 集計は毎晩で「前日まで」。過去のレースに出すと、そのレースより後の成績が混ざる（AGENTS「そのレースの時点で
 * 分からない値を事前の判定に使わない」）ので、出走前のレース（レース日が今日以降）で、レース日が今期の中にあるときだけ出す。
 */
import { termChartValues, termsAfterOfficial, termStartOf } from "./racerTermProgress.js";

const DAY_MS = 24 * 60 * 60 * 1000;

/** `YYYY-MM-DD` の前日（暦の計算だけ。時刻・時差は使わない） */
export function dayBefore(date) {
  const t = Date.parse(`${date}T00:00:00Z`);
  if (Number.isNaN(t)) throw new Error(`dayBefore: date が YYYY-MM-DD でない: ${date}`);
  return new Date(t - DAY_MS).toISOString().slice(0, 10);
}

/**
 * 集計の最後の日（前日）。期の初日（まだ1日分も集計されていない）なら null
 * @param {string} termStart `YYYY-MM-01`
 * @param {string} today JST の `YYYY-MM-DD`
 * @returns {string|null}
 */
export function lastAggregatedDay(termStart, today) {
  const last = dayBefore(today);
  return last >= termStart ? last : null;
}

/**
 * 点線に使う今期の初日。出してはいけないレースなら null
 * - レース日が今日より前（過去のレース）: その後の成績が混ざるので出さない
 * - レース日が今期の外（次の期の日）: 今期の途中ではないので出さない
 * - 今日が期の初日: 集計がまだ無い
 * 戻すとき、集計の最後の日は必ずレース日より前（lastAggregatedDay < raceDate）
 * @param {string} raceDate `YYYY-MM-DD`
 * @param {string} today JST の `YYYY-MM-DD`
 * @returns {string|null}
 */
export function midTermStartForRace(raceDate, today) {
  if (raceDate < today) return null;
  const start = termStartOf(today);
  if (termStartOf(raceDate) !== start) return null;
  return lastAggregatedDay(start, today) === null ? null : start;
}

/**
 * 公式の最後の段（shown の最後の期の終わり）より後ろに足す半年（古い順）。出してはいけないレースなら空。
 * 直前の半年を公式がまだ取り込んでいないとき（段から外れている）は、その半年（current: false）も足す
 * @param {string|undefined} lastCalcTo 公式の最後の段の期の終わり `YYYY-MM-DD`
 * @param {string} raceDate
 * @param {string} today
 * @returns {Array<{start: string, current: boolean}>}
 */
export function midTermsForRace(lastCalcTo, raceDate, today) {
  if (!lastCalcTo || midTermStartForRace(raceDate, today) === null) return [];
  return termsAfterOfficial(`〜${lastCalcTo.replaceAll("-", "/")}`, today);
}

/** 期の初日の半年の終わり（5/1 始まりは 10/31、11/1 始まりは翌年 4/30） */
const halfEnd = (start) => {
  const y = Number(start.slice(0, 4));
  return start.endsWith("-05-01") ? `${y}-10-31` : `${y + 1}-04-30`;
};

/**
 * 足す半年を、公式の段（periods・各艇の steps）と同じ形にする。段に mid: true を付け、描き分けに使う
 * @param {ReadonlyArray<{start: string, current: boolean}>} terms midTermsForRace の戻り値
 * @param {ReadonlyMap<string, Readonly<Record<string, object[]>>>} rowsOf 期の初日 → 登録番号（文字列）→ racer_term_stats の行（素のオブジェクト。取得の関数が JSON で保存されても壊れない形）
 * @param {ReadonlyArray<number>} racerIds
 * @param {string} today
 * @returns {{periods: Array<{calcFrom: string, calcTo: string, mid: "current"|"prev"}>,
 *   byRacer: Map<number, Array<{winRate: number, starts: number, mid: true}|null>>}}
 */
export function midSteps(terms, rowsOf, racerIds, today) {
  const periods = terms.map((t) => ({
    calcFrom: t.start,
    calcTo: t.current ? (lastAggregatedDay(t.start, today) ?? today) : halfEnd(t.start),
    mid: t.current ? "current" : "prev",
  }));
  const byRacer = new Map(
    racerIds.map((id) => [
      id,
      terms.map((t) => {
        const v = termChartValues(rowsOf.get(t.start)?.[id] ?? []);
        return v && v.values.winRate != null ? { winRate: v.values.winRate, starts: v.starts, mid: true } : null;
      }),
    ]),
  );
  return { periods, byRacer };
}

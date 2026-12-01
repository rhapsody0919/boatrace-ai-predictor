/**
 * グランプリの特集（/grandprix）の、出場18人の公式の期ごとの成績の推移（オーナー 2026-12-01「特集に足す」）。
 * 値は公式の期別成績（racer_period_stats、getRacerPeriodStats の直近の期）を periodColumns で古い順に並べた物。
 * 描くのは src/components/meet/GrandPrixPeriodTrend.jsx（一覧）と GrandPrixPeriodOverlay.jsx（18人を重ねた線）。
 */
import { periodColumns } from "./racerWinRateSteps.js";
import { periodsEndedBefore } from "./basicInfoStatsPeriodMeet.js";

/** 指標。step は縦の目盛り、digits は値の桁、unit は値の後ろに付ける字 */
export const GP_TREND_METRICS = Object.freeze({
  winRate: { label: "全国勝率", step: 1, digits: 2, unit: "" },
  top2Rate: { label: "2連対率", step: 10, digits: 1, unit: "%" },
});

/**
 * 18人の期ごとの値と、18人の平均・最後の期の値・その前の期との差。
 * @param {{rows: Array<Object>, latestImported?: boolean}} result getRacerPeriodStats の戻り値
 * @param {Array<{toban: number, name: string}>} racers 獲得賞金の順
 * @param {string} asOf `YYYY-MM-DD`。この日より前に終わった期を使う
 * @param {"winRate"|"top2Rate"} key
 * @returns {{periods: Array<{calcFrom: string, calcTo: string}>, avg: Array<number|null>,
 *   lo: number, hi: number, racers: Array<Object>}|null} 取得前・期が無いときは null
 */
export function grandPrixPeriodTrend(result, racers, asOf, key) {
  const rows = racers.map((r) => {
    const cols = periodColumns(result, r.toban, asOf) ?? [];
    // 一覧の値と差は、並べた期の最後の期に限る（その期に記録が無い人は前の期の値で埋めない。列の札の期と食い違う）
    const i = cols.length - 1;
    const last = cols[i]?.[key] == null ? null : cols[i];
    const prev = i < 1 ? null : (cols[i - 1]?.[key] ?? null);
    return {
      ...r,
      cols,
      last: last && {
        calcFrom: last.calcFrom,
        calcTo: last.calcTo,
        v: last[key],
        starts: last.starts,
      },
      // 差は、最後の期とその前の期の両方に記録があるときだけ
      diff: last && prev != null ? Number((last[key] - prev).toFixed(2)) : null,
    };
  });
  const periods = (rows.find((r) => r.cols.length)?.cols ?? []).map(
    ({ calcFrom, calcTo }) => ({ calcFrom, calcTo }),
  );
  if (periods.length === 0) return null;
  const avg = periods.map((_, j) => {
    const vs = rows.map((r) => r.cols[j]?.[key]).filter((v) => v != null);
    return vs.length ? vs.reduce((a, b) => a + b, 0) / vs.length : null;
  });
  const vals = rows
    .flatMap((r) => r.cols.map((c) => c?.[key]))
    .filter((v) => v != null);
  const { step } = GP_TREND_METRICS[key];
  const lo = vals.length ? Math.floor(Math.min(...vals) / step) * step : 0;
  const hi = vals.length
    ? Math.max(Math.ceil(Math.max(...vals) / step) * step, lo + step)
    : step;
  // 直前に終わった期をまだ取り込んでいないとき、外した期（periodColumns と同じ判定）
  const pending =
    result?.latestImported === false
      ? (periodsEndedBefore(asOf, 1)[0] ?? null)
      : null;
  return { periods, avg, lo, hi, racers: rows, pending };
}

/** 前の期より高い人・低い人の人数（差の出せる人だけ。同じ値の人は除く） */
export function countUpDown(racers) {
  return {
    up: racers.filter((r) => r.diff > 0).length,
    down: racers.filter((r) => r.diff < 0).length,
  };
}

/**
 * 重ねた図の右端の名札の縦位置。y の順に並べ、gap より近ければ下へずらし、下にはみ出したら全体を上へ戻す
 * @param {Array<{id: number, y: number}>} ends 線の最後の点
 * @returns {Map<number, number>} id → 名札の y
 */
export function stackLabels(ends, gap, top, bottom) {
  const sorted = [...ends].sort((a, b) => a.y - b.y);
  const ys = [];
  sorted.forEach((e, i) => ys.push(Math.max(e.y, i ? ys[i - 1] + gap : top)));
  const over = (ys.at(-1) ?? bottom) - bottom;
  for (let i = ys.length - 1; over > 0 && i >= 0; i -= 1) {
    const limit = i === ys.length - 1 ? bottom : ys[i + 1] - gap;
    ys[i] = Math.min(ys[i], limit);
  }
  return new Map(sorted.map((e, i) => [e.id, ys[i]]));
}

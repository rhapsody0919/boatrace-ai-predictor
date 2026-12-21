/**
 * ミニ出走表の6艇の期ごとの線（V-29・V-34、オーナー 2026-12-01 案B）の並べ方と座標の計算。描くのは
 * src/components/race/RaceCardPeriodLines.jsx。値は periodColumns（公式の期別成績の直近5期、古い順）。
 */
import { periodColumns } from "./racerWinRateSteps.js";

/** 指標ごとの縦軸の刻みと向き。平均ST は小さいほど上に描く。全国2連率は % の公式値（V-32、オーナー 2026-12-03 案1） */
export const PERIOD_LINE_METRICS = Object.freeze({
  winRate: { digits: 2, step: 1, invert: false },
  top2Rate: { digits: 1, step: 10, invert: false },
  top3Rate: { digits: 1, step: 10, invert: false },
  avgSt: { digits: 2, step: 0.02, invert: true },
});

/**
 * 6艇の期ごとの列。期別成績が1期も無い艇（新人等）は lines に入れず missing に艇番を入れる。
 * @param {{rows: Array<Object>, latestImported?: boolean}} result getRacerPeriodStats の戻り値
 * @param {Array<{number: number, racerId: number}>} players 艇番の順
 * @param {string} raceDate `YYYY-MM-DD`
 * @returns {{lines: Array<{boat: number, cols: Array<Object>}>, missing: Array<number>, periods: Array<Object>}}
 */
export function periodLinesOf(result, players, raceDate) {
  const all = players.map((p) => ({
    boat: p.number,
    cols: periodColumns(result, p.racerId, raceDate),
  }));
  const lines = all.filter((l) =>
    l.cols?.some((c) => c.winRate != null || c.grade),
  );
  return {
    lines,
    missing: all.filter((l) => !lines.includes(l)).map((l) => l.boat),
    periods: lines[0]?.cols ?? [],
  };
}

/**
 * 縦の座標と目盛り。上下に目盛り半分の余白を取る（値の幅いっぱいだと 0.01 の差が大きな上下に見える。
 * ファン評価 12/01、docs/knowledge/fan-reactions.md）
 * @returns {{y: (v: number) => number, ticks: Array<number>}}
 */
export function periodLineScale(lines, key, top, height) {
  const vals = lines
    .flatMap((l) => l.cols.map((c) => c?.[key]))
    .filter((v) => v != null);
  const { step, invert } = PERIOD_LINE_METRICS[key];
  const lo = Math.floor(Math.min(...vals) / step) * step;
  const hi = Math.ceil(Math.max(...vals) / step) * step || lo + step;
  const span = hi - lo + step;
  const y = (v) => {
    const t = (v - lo + step / 2) / span;
    return top + height * (invert ? t : 1 - t);
  };
  const ticks = [];
  for (let g = lo; g <= hi + step / 2; g += step)
    ticks.push(Number(g.toFixed(2)));
  return { y, ticks };
}

/** 艇ごとに点と線を横へ少しずらす幅（同じ値の点が重なり、どの艇の点か分からなかった。ファン評価 12/01） */
export const nudgeOf = (boat) => (boat - 3.5) * 2.2;

/** 記録のある期が続く所だけを "x,y" の並びにする（記録の無い期で線を切る） */
export function periodLineSegments(cols, key, x, y) {
  const segs = [];
  let cur = [];
  cols.forEach((c, i) => {
    if (c?.[key] == null) {
      if (cur.length) segs.push(cur);
      cur = [];
    } else cur.push(`${x(i)},${y(c[key])}`);
  });
  if (cur.length) segs.push(cur);
  return segs;
}

/**
 * 右端の札（艇番と、記録のある最後の期の値）。上から並べ、前の札と gap より近ければ下へずらす
 * @returns {Array<{boat: number, i: number, v: number, px: number, py: number, yy: number}>}
 */
export function periodLineEnds(lines, key, x, y, gap = 13) {
  const ends = lines
    .map((l) => {
      const i = l.cols.findLastIndex((c) => c?.[key] != null);
      return i < 0 ? null : { boat: l.boat, i, v: l.cols[i][key] };
    })
    .filter(Boolean)
    .sort((a, b) => y(a.v) - y(b.v));
  let prev = -Infinity;
  return ends.map((e) => {
    const yy = Math.max(y(e.v), prev + gap);
    prev = yy;
    return { ...e, px: x(e.i) + nudgeOf(e.boat), py: y(e.v), yy };
  });
}

/** その期の級が、記録のある前の期の級から変わったか（記録の無い期を挟んでも、その前の級と比べる） */
export function gradeChangedAt(cols, i) {
  const now = cols[i]?.grade;
  const before = cols.slice(0, i).findLast((c) => c?.grade)?.grade;
  return Boolean(now && before && now !== before);
}

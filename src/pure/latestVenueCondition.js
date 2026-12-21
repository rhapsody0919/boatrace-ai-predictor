/**
 * 会場×日の直前情報（race_conditions）のうち、最後に観測した物を選ぶ（会場の特徴のレーン、オーナー承認 2026-12-05）。
 *
 * 会場ページの「この日の水面傾向」の「今」の段と、マイボードの上乗せ（my-dashboard のレーン）が同じ物を使う。
 * - 選ぶのは風速か波高のどちらかがある行だけ（直前情報の前のレースは行が無いか値が空）
 * - 並びは観測の時刻（weather_observed_at）が新しい順、同じ時刻（公式が同じ観測を続けて載せる）や時刻の無い行はレース番号の大きい順。
 *   時刻のある行は、時刻の無い行より新しいとみなす（時刻の無い行は古い取り込みの物）
 * - 風の区分は src/pure/windSector.js の windSectorOf（era=main。DB の風向は公式の画面の矢印の番号）
 * - 1件も無ければ null（直前情報の前・開催の無い日は「今」の段を出さない）
 */
import { windSectorOf } from "./windSector.js";

const isNum = (v) => typeof v === "number" && Number.isFinite(v);

/**
 * @param {{ raceNumber: number, windDirection?: string|null, windSpeed?: number|null, waveHeight?: number|null, observedAt?: string|null }[]} rows
 *   その会場・その日の直前情報（1レース1行）。observedAt は ISO の文字列（比べるため Date に直す）
 * @param {number|string} venueCode
 * @param {number} [lastRaceNumber] その日の最終レースの番号（省けば12）。選んだ行が最終レースなら isLastRace が true
 * @returns {{ raceNumber: number, observedAt: string|null, windDirection: string|null, windSpeed: number|null,
 *   waveHeight: number|null, sector: string|null, isLastRace: boolean } | null}
 */
export function latestVenueCondition(rows, venueCode, lastRaceNumber = 12) {
  const time = (r) => {
    const ms = r.observedAt ? Date.parse(r.observedAt) : NaN;
    return Number.isFinite(ms) ? ms : -Infinity;
  };
  const usable = (rows ?? []).filter((r) => isNum(r?.raceNumber) && (isNum(r.windSpeed) || isNum(r.waveHeight)));
  if (usable.length === 0) return null;
  // 時刻の無い行どうし（−∞ − −∞ = NaN）でも比べられるよう、引き算でなく大小で比べる
  const latest = usable.reduce((best, r) => {
    const a = time(r);
    const b = time(best);
    return a > b || (a === b && r.raceNumber > best.raceNumber) ? r : best;
  });
  const windSpeed = isNum(latest.windSpeed) ? latest.windSpeed : null;
  return {
    raceNumber: latest.raceNumber,
    observedAt: latest.observedAt ?? null,
    windDirection: latest.windDirection ?? null,
    windSpeed,
    waveHeight: isNum(latest.waveHeight) ? latest.waveHeight : null,
    sector: windSectorOf({
      era: "main",
      venueCode: Number(venueCode),
      direction: latest.windDirection ?? null,
      speed: windSpeed,
      hasCondition: true,
    }),
    isLastRace: latest.raceNumber === lastRaceNumber,
  };
}

/**
 * 会場ページの「この日の水面傾向」の 1R〜12R の帯（会場の特徴のレーン、オーナー承認 2026-12-05）。行は「風」「波」「1着」の3つ。
 *
 * - 風: 向きの種類（追い風 tail・向かい風 head・横風 cross・無風 calm）と風速。種類は src/pure/windSector.js の windSectorOf（era=main）で、
 *   風速によらず向きだけで決める（1m の風でも矢印を出す。区分の線の「1m以下は弱い・横風」は風の表の数え方で、帯は観測の見せ方）。
 *   無風（風向「無風」か風速0）は calm
 * - 波: cm。棒は 10cm で頭打ち（barHeight は 0〜1）
 * - 1着: 確定したレースの1着の艇番（getVenueDaySummary の byRace の rank1）。まだのレースは null
 * - 直前情報の無いレースは風・波が null（「·」で出す）
 */
import { windSectorOf } from "./windSector.js";

export const WAVE_BAR_CAP_CM = 10;

const isNum = (v) => typeof v === "number" && Number.isFinite(v);

const KIND_OF_SECTOR = { tail: "tail", tail_strong: "tail", head: "head", head_strong: "head", calm_cross: "cross" };

/** 風向と風速 → 向きの種類。分からなければ null */
export function windKindOf(venueCode, direction, speed) {
  if (direction === "無風" || speed === 0) return "calm";
  if (!direction) return null;
  // 向きだけを見るため、区分の線（2m）の上の風速で区分を引く
  const sector = windSectorOf({ era: "main", venueCode: Number(venueCode), direction, speed: 2, hasCondition: true });
  return KIND_OF_SECTOR[sector] ?? null;
}

/**
 * @param {{ raceNumbers: number[], conditions: {raceNumber: number, windDirection: string|null, windSpeed: number|null, waveHeight: number|null}[],
 *   winners: Map<number, number>|Record<number, number>, venueCode: number|string }} input
 *   raceNumbers はその日のレース番号（並びは昇順に直す）。winners はレース番号 → 1着の艇番
 * @returns {{ raceNumber: number, wind: {kind: string|null, speed: number|null} | null, wave: {cm: number, barHeight: number} | null, winner: number|null }[]}
 */
export function venueDayStrip({ raceNumbers, conditions, winners, venueCode }) {
  const byRace = new Map((conditions ?? []).map((c) => [c.raceNumber, c]));
  const winnerOf = (n) => (winners instanceof Map ? winners.get(n) : winners?.[n]) ?? null;
  return [...new Set(raceNumbers ?? [])]
    .filter(isNum)
    .sort((a, b) => a - b)
    .map((raceNumber) => {
      const c = byRace.get(raceNumber);
      const speed = isNum(c?.windSpeed) ? c.windSpeed : null;
      const kind = c ? windKindOf(venueCode, c.windDirection, speed) : null;
      const cm = isNum(c?.waveHeight) ? c.waveHeight : null;
      return {
        raceNumber,
        wind: kind || speed != null ? { kind, speed } : null,
        wave: cm != null ? { cm, barHeight: Math.min(Math.max(cm, 0), WAVE_BAR_CAP_CM) / WAVE_BAR_CAP_CM } : null,
        winner: winnerOf(raceNumber),
      };
    });
}

/**
 * 「1号艇の1着」の数（今の nigeRate＝1号艇かつ決まり手が逃げ、を帯の1着の札とそろえて言い換える。オーナー承認 2026-12-05）。
 * 母数は同じ取得の raceCount（getVenueDaySummary の byRace は、raceCount に数えたレース＝不成立と1着なしを除いた確定レースだけを持つ）。
 * byRace のキーは race_id、値の rank1 は1着の艇番
 * @returns {{ wins: number, races: number }}
 */
export function boat1WinsOf(byRace) {
  const rows = Object.values(byRace ?? {});
  return { wins: rows.filter((r) => r?.rank1 === 1).length, races: rows.length };
}

/** byRace（race_id → {rank1}）を帯の winners（レース番号 → 1着の艇番）に直す。race_id の末尾2桁がレース番号 */
export function winnersOf(byRace) {
  return new Map(Object.entries(byRace ?? {}).flatMap(([id, r]) => (r?.rank1 ? [[Number(id.slice(-2)), r.rank1]] : [])));
}

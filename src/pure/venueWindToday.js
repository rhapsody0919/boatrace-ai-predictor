/**
 * 会場ページの風の表（#wind）に、今日の風を上乗せする値を組む（会場の特徴のレーン。形は見本 v3、オーナー 2026-12-06「方位つきで作って」）。
 *
 * - 今日の風は latestVenueCondition（最後に観測した直前情報）の風。区分はその sector（windSectorOf、era=main）
 * - 向きの種類（追い風・向かい風・横風・無風）は venueDayStrip の windKindOf（「この日の水面傾向」の「今」と同じ呼び名）
 * - 方位は本当の方位（DB の風向は公式の画面の矢印の番号。矢印の番号 r = (k + offset) mod 16 なので k = r − offset）
 * - 表の行は venueWindRows の行をそのまま使う（線・参考値・色の判定を2か所で持たない）
 * - 区分が分からない（風速が無い・2m以上で向きが分からない）・表の行が無ければ null（今日の2行ごと出さない）
 */
import { VENUE_ARROW_OFFSET } from "./windSector.js";
import { windKindOf } from "./venueDayStrip.js";

// 直前情報の風向の名（公式の画面の矢印の番号の名）と、本当の方位の訳のキー（beforeInfo.windDirection.*）。並びは同じ
const ARROW_NAMES = Object.freeze([
  "北", "北北東", "北東", "東北東", "東", "東南東", "南東", "南南東",
  "南", "南南西", "南西", "西南西", "西", "西北西", "北西", "北北西",
]);
const COMPASS_KEYS = Object.freeze(["n", "nne", "ne", "ene", "e", "ese", "se", "sse", "s", "ssw", "sw", "wsw", "w", "wnw", "nw", "nnw"]);

/** 直前情報の風向 → 本当の方位の訳のキー。16方位の名でない（無風など）・会場が分からなければ null */
export function compassKeyOf(venueCode, direction) {
  const r = ARROW_NAMES.indexOf(direction);
  const offset = VENUE_ARROW_OFFSET[Number(venueCode)];
  if (r < 0 || offset == null) return null;
  return COMPASS_KEYS[(((r - offset) % 16) + 16) % 16];
}

/**
 * @param {ReturnType<typeof import("./latestVenueCondition.js").latestVenueCondition>} latest 今日の最後の直前情報（無ければ null）
 * @param {ReturnType<typeof import("./venueWindRows.js").venueWindRows>} view 風の表の行（無ければ null）
 * @param {number|string} venueCode
 * @returns {{ raceNumber: number, kind: "tail"|"head"|"cross"|"calm"|null, speed: number|null, compass: string|null,
 *   sector: string, row: object, isLastRace: boolean } | null}
 */
export function venueWindToday(latest, view, venueCode) {
  if (!latest?.sector || !view) return null;
  const row = view.rows.find((r) => r.key === latest.sector);
  if (!row) return null;
  return {
    raceNumber: latest.raceNumber,
    kind: windKindOf(venueCode, latest.windDirection, latest.windSpeed),
    speed: latest.windSpeed,
    compass: compassKeyOf(venueCode, latest.windDirection),
    sector: latest.sector,
    row,
    isLastRace: Boolean(latest.isLastRace),
  };
}

/**
 * 答えの1文の種類。判定の語（高い・低い）は、差が偶然の幅を超えた区分（参考値でない・dir が high か low）だけ
 * @returns {"few"|"high"|"low"|"plain"}
 */
export function windTodayLeadKind(row) {
  if (row.hidden) return "few";
  if (!row.reference && (row.dir === "high" || row.dir === "low")) return row.dir;
  return "plain";
}

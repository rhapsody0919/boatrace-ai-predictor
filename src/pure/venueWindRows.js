/**
 * 会場ページの特徴の節「風の向きと強さで、1コースの1着率は変わる？」の行を組む（会場の特徴のレーン、オーナー承認 2026-12-05）。
 *
 * 値は分析ツールの「風とイン逃げ率」と同じ静的な集計（public/data/weather-in-escape.json の venues[code].bins。
 * scripts/analysis/analyze-weather-in-escape.js が作る）。新しい DB の読みは足さない。
 * - 行は向かい風・強 → 向かい風 → 弱い・横風 → 追い風 → 追い風・強 の5つ（分析ツールと同じ並び）
 * - 300レース未満の区分は出さない。1,000レース未満は参考値（分析ツールの会場の欄と同じ線）
 * - 差は集計の diff（同じ会場の平均との差、丸める前の値から計算済み）をそのまま使う
 * - 色の判定は judgeRateVsBaseline。基準はその区分を除いた会場の残りの率（区分は会場の平均に含まれるので、
 *   平均と比べると独立でない）。24会場×5区分を同じ画面で並べないので線は Z_LINE
 */
import { judgeRateVsBaseline, Z_LINE } from "./compareBaseline.js";

/** 節の id。記事・「この日の水面傾向」のリンクの行き先（/venue/<code>#wind） */
export const VENUE_WIND_SECTION_ID = "wind";

export const VENUE_WIND_BIN_KEYS = Object.freeze([
  "head_strong",
  "head",
  "calm_cross",
  "tail",
  "tail_strong",
]);

/** 出さない線と参考値の線（分析ツール WeatherInEscapeChart の会場の欄と同じ） */
export const WIND_HIDE_BELOW = 300;
export const WIND_REFERENCE_BELOW = 1000;

const isNum = (v) => typeof v === "number" && Number.isFinite(v);

// その区分を除いた会場の残りの1着率（%）。勝ちの数は率×件数から戻す（率は小数1桁に丸めた値なので近似）
function restRate(venue, bin) {
  const restN = venue.n - bin.n;
  if (!(restN > 0)) return null;
  const restWins = (venue.rate / 100) * venue.n - (bin.rate / 100) * bin.n;
  return (restWins / restN) * 100;
}

/**
 * @param {unknown} data public/data/weather-in-escape.json の中身
 * @param {string|number} venueCode
 * @returns {{ venueRate: number, venueN: number, period: {from: string, to: string},
 *   rows: {key: string, n: number, rate: number, diff: number, dir: "high"|"low"|"unclear"|"few"|null, reference: boolean}[] } | null}
 *   会場の行が無い・出せる区分が1つも無ければ null（節を出さない）
 */
export function venueWindRows(data, venueCode) {
  const venue = data?.venues?.[String(Number(venueCode))];
  if (!venue || !isNum(venue.n) || !isNum(venue.rate) || !data.period) return null;
  const rows = VENUE_WIND_BIN_KEYS.flatMap((key) => {
    const bin = venue.bins?.[key];
    if (!bin || !isNum(bin.n) || !isNum(bin.rate) || !isNum(bin.diff)) return [];
    if (bin.n < WIND_HIDE_BELOW) return [];
    const reference = bin.n < WIND_REFERENCE_BELOW;
    const judged = reference
      ? { dir: "few" }
      : judgeRateVsBaseline({ rate: bin.rate, baseline: restRate(venue, bin), n: bin.n, zLine: Z_LINE });
    return [{ key, n: bin.n, rate: bin.rate, diff: bin.diff, dir: judged?.dir ?? null, reference }];
  });
  if (rows.length === 0) return null;
  return { venueRate: venue.rate, venueN: venue.n, period: data.period, rows };
}

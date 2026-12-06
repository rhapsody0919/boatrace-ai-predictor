/**
 * 会場ページの特徴の節「風の向きと強さで、1コースの1着率は変わる？」の行を組む（会場の特徴のレーン、オーナー承認 2026-12-05）。
 *
 * 値は分析ツールの「風と1コースの1着率」と同じ静的な集計（public/data/weather-in-escape.json の venues[code].bins。
 * scripts/analysis/analyze-weather-in-escape.js が作る）。新しい DB の読みは足さない。
 * - 行は向かい風・強 → 向かい風 → 弱い・横風 → 追い風 → 追い風・強 の5つ（分析ツールと同じ並び）
 * - 300レース未満の区分は値を出さず件数だけ（hidden）。1,000レース未満は参考値（分析ツールの会場の欄と同じ線）
 * - 差は集計の diff（同じ会場の平均との差、丸める前の値から計算済み）をそのまま使う
 * - 色の判定は judgeRateVsBaseline。基準は会場の平均、n は n_b·N/(N−n_b)（区分と区分の外の2標本の z と同じ大きさ。
 *   区分は会場の平均に含まれるので素の n では独立でない）。会場×日のブロック・ブートストラップと色付きのセルが一致した
 *   （data-scientist 2026-12-06、風 74/74）。1ページに出るのは1会場だけなので線は Z_LINE
 */
import { judgeRateVsBaseline, Z_LINE } from "./compareBaseline.js";
import { VENUE_ARROW_OFFSET } from "./windSector.js";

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

// 区分と区分の外の2標本の z に合わせた n。区分が会場の全部なら判定しない（null）
function twoSampleN(venueN, binN) {
  const rest = venueN - binN;
  return rest > 0 ? (binN * venueN) / rest : null;
}

// 会場の区分の行（風と波で同じ）。300未満は値を出さず件数だけの行にする（黙って消すと「データが無い」と「影響が無い」が
// 区別できない。ファン評価 12/6）。1,000未満は参考値で色を付けない
// zeroAsHidden: 区分の鍵が無い（0レース）を件数0の行にする（波で、6cm以上がほぼ立たない会場をそれと読めるように。ファン評価 12/6）
function binRows(venue, keys, { zeroAsHidden = false } = {}) {
  return keys.flatMap((key) => {
    const bin = venue.bins?.[key];
    if (!bin && zeroAsHidden) return [{ key, n: 0, hidden: true }];
    if (!bin || !isNum(bin.n) || !isNum(bin.rate) || !isNum(bin.diff)) return [];
    if (bin.n < WIND_HIDE_BELOW) return [{ key, n: bin.n, hidden: true }];
    const reference = bin.n < WIND_REFERENCE_BELOW;
    const n = twoSampleN(venue.n, bin.n);
    const judged = reference
      ? { dir: "few" }
      : n == null
        ? null
        : judgeRateVsBaseline({ rate: bin.rate, baseline: venue.rate, n, zLine: Z_LINE });
    return [{ key, n: bin.n, rate: bin.rate, diff: bin.diff, dir: judged?.dir ?? null, reference, hidden: false }];
  });
}

const venueOf = (table, venueCode) => {
  const venue = table?.[String(Number(venueCode))];
  return venue && isNum(venue.n) && isNum(venue.rate) ? venue : null;
};

/**
 * @param {unknown} data public/data/weather-in-escape.json の中身
 * @param {string|number} venueCode
 * @returns {{ venueRate: number, venueN: number, period: {from: string, to: string},
 *   rows: ({key: string, n: number, hidden: true} | {key: string, n: number, rate: number, diff: number, dir: "high"|"low"|"unclear"|"few"|null, reference: boolean, hidden: false})[] } | null}
 *   会場の行が無い・値を出せる区分が1つも無ければ null（節を出さない）
 */
export function venueWindRows(data, venueCode) {
  const venue = venueOf(data?.venues, venueCode);
  if (!venue || !data.period) return null;
  const rows = binRows(venue, VENUE_WIND_BIN_KEYS);
  if (!rows.some((r) => !r.hidden)) return null;
  return { venueRate: venue.rate, venueN: venue.n, period: data.period, rows };
}

/** 波の表の区分（10cm以上は出さない。results.md §4） */
export const VENUE_WAVE_BIN_KEYS = Object.freeze(["w0_2", "w3_5", "w6_9"]);
/** 値を出せる区分がこれ未満の会場は波の表ごと出さない（1区分だけだと会場の平均とほぼ同じ物を比べる。目安、根拠なし。results.md §4） */
export const WAVE_MIN_SHOWN_BINS = 2;

// 表を出さない会場の理由の数: 0〜9cm のレースが集まった区分とその割合、表の外（10cm以上）のレース数と割合（%、小数1桁）。
// 江戸川は 0〜9cm が全部 3〜5cm だが、全体の36%は10cm以上なので、「1区分に集まる」だけを言うと事実と逆に読める（ファン評価 12/6 の P1）
function omittedOf(venue, rows) {
  const shown = rows.reduce((sum, r) => sum + r.n, 0);
  const top = rows.reduce((a, b) => (b.n > a.n ? b : a));
  const pct = (k, n) => (n > 0 ? Math.round((k / n) * 1000) / 10 : 0);
  return {
    omitted: true,
    topKey: top.key,
    topShare: pct(top.n, shown),
    outsideN: venue.n - shown,
    outsideShare: pct(venue.n - shown, venue.n),
  };
}

/**
 * 波の高さの区分ごとの1コースの1着率（全レース＝風を問わない。data.waveVenues、results.md §4 の事後の評価）。
 * 会場の平均は風の表と同じ値。行の作り方・線・色の判定は風の表と同じ
 * @returns {ReturnType<typeof venueWindRows> | ReturnType<typeof omittedOf>} 値を出せる区分が2つ未満なら omittedOf（江戸川・平和島・住之江。
 *   黙って消すと取得漏れに見えるので、出さない理由の1行を件数から組む）。会場の行が無ければ null
 */
export function venueWaveRows(data, venueCode) {
  const venue = venueOf(data?.waveVenues, venueCode);
  if (!venue || !data.period) return null;
  const rows = binRows(venue, VENUE_WAVE_BIN_KEYS, { zeroAsHidden: true });
  if (rows.filter((r) => !r.hidden).length < WAVE_MIN_SHOWN_BINS) return omittedOf(venue, rows);
  return { venueRate: venue.rate, venueN: venue.n, period: data.period, rows };
}

// 本当の方位（北から時計回り）の訳のキー（beforeInfo.windDirection.*。直前情報の風向と同じ呼び名）
const COMPASS_KEYS = Object.freeze(["n", "nne", "ne", "ene", "e", "ese", "se", "sse", "s", "ssw", "sw", "wsw", "w", "wnw", "nw", "nnw"]);

// 本当の方位の番号 i の、追い風からの角度の大きさ（度）。windSector.js の kb と同じ（矢印の番号 r = (i + offset) mod 16）
function tailAngle(i, offset) {
  const deg = (((i + offset) % 16) - 4) * 22.5;
  return Math.abs(deg > 180 ? deg - 360 : deg);
}

// 輪の上で続く番号の集まりを、時計回りの始まりと終わりにする
function arcOf(indices) {
  const set = new Set(indices);
  const start = indices.find((i) => !set.has((i + 15) % 16));
  const end = indices.find((i) => !set.has((i + 1) % 16));
  return { from: COMPASS_KEYS[start], to: COMPASS_KEYS[end] };
}

/**
 * 直前情報の風向（本当の方位）のうち、この会場で追い風・向かい風に当たる範囲（ファン評価 12/6 の P1: 方位から区分を引けない）。
 * 区分の線は windSectorOf と同じ（追い風から ±45° 以内が追い風、135° 以上が向かい風、ほかは横風）
 * @returns {{ tail: {from: string, to: string}, head: {from: string, to: string} } | null} キーは COMPASS_KEYS
 */
export function venueWindCompass(venueCode) {
  const offset = VENUE_ARROW_OFFSET[Number(venueCode)];
  if (offset == null) return null;
  const all = COMPASS_KEYS.map((_, i) => i);
  return {
    tail: arcOf(all.filter((i) => tailAngle(i, offset) <= 45)),
    head: arcOf(all.filter((i) => tailAngle(i, offset) >= 135)),
  };
}

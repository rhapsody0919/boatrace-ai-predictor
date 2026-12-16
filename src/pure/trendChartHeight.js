/**
 * /my の部品の推移の図（fit）の高さ。幅 650px までは幅の0.4倍（170〜260）、それより広いと幅 1px につき 0.15px ずつ伸ばし、360 で止める
 * （全幅の部品で図が横長に潰れ、線の傾きが緩く見えるのを防ぐ。案1.5 の C、オーナー 2026-12-16「横幅を長くした時に、中の部品がどうなるか」）。
 * 純関数。base は幅が狭いときの最低の高さ
 */
export const TREND_H_KNEE = 260;
export const TREND_H_MAX = 360;
const SLOPE = 0.4;
const SLOPE_WIDE = 0.15;

export function trendChartHeight(width, base) {
  const linear = Math.round(width * SLOPE);
  if (linear <= TREND_H_KNEE) return Math.max(base, linear);
  const kneeWidth = TREND_H_KNEE / SLOPE;
  return Math.min(TREND_H_MAX, TREND_H_KNEE + Math.round((width - kneeWidth) * SLOPE_WIDE));
}

/** 高さが固定の図（モーター2連率の推移など）を /my の広い部品で伸ばす。幅 650px までは base のまま、以降は幅1pxにつき0.15px、360 で止める */
export function wideChartHeight(width, base) {
  if (width <= TREND_H_KNEE / SLOPE) return base;
  return Math.min(TREND_H_MAX, Math.max(base, base + Math.round((width - TREND_H_KNEE / SLOPE) * SLOPE_WIDE)));
}

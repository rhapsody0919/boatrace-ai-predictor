/** RacerBoatReturnRateChart の純な計算（表示用の文字列） */

/** 率のセルの表示。null のときだけ noData（元の !== null の判定のまま） */
export function formatReturnRate(rate, noDataLabel) {
  return rate !== null ? `${rate.toFixed(0)}%` : noDataLabel;
}

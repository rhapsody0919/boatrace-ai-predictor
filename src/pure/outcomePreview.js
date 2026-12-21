/**
 * AI予想タブの出目分布の参考表（「{n}号艇が1着の場合の出現パターン」）の分母。
 * 分子と同じ outcome_distribution の、その号艇が1着の組の回数の和（＝分析ツールの出目分布の見出しの M レース、
 * TrifectaGrid.jsx の races と同じ数え方）。上位10件に切る前の全組で取る（切った後だと率が上に偏る）。
 * 前は winning_technique_stats.total_races（決まり手のあるレース）を使い、取れないと会場の全レースの分母へ黙って戻っていた
 * （definition-unify inventory §5・Q4、E-14）
 * @param {ReadonlyArray<{count: number}>|null|undefined} patterns その号艇が1着の全組
 * @returns {number|null} 組が無ければ null
 */
export function boatWinsOf(patterns) {
  if (!Array.isArray(patterns) || patterns.length === 0) return null;
  const n = patterns.reduce((sum, p) => sum + (Number(p.count) || 0), 0);
  return n > 0 ? n : null;
}

/** 参考表の1行の率（%）。分母が無ければ null（全レースの分母へ戻さない） */
export function patternRate(pattern, boatWins) {
  return boatWins ? (pattern.count / boatWins) * 100 : null;
}

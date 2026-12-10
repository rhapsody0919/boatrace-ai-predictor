/**
 * AI予想タブの 3連単120通りの見込み（outer_alert_predictions.p_trifecta、C1 の v2）を画面の形にする純粋関数。
 * p_trifecta は辞書順の120個（DB の添字1＝1-2-3 … 120＝6-5-4、JS の配列では0から）で、和は1（docs/db-migration/230）。
 * 1着・2着の6×6（モック版15、オーナー承認 2026-12-10）は3着を足した値で、cond_top の木の値と一致する（新しく推定しない）。
 */

/** 辞書順の120通り [1着, 2着, 3着]（艇番は1〜6） */
export const TRIFECTA_ORDER = Object.freeze(
  [1, 2, 3, 4, 5, 6].flatMap((i) =>
    [1, 2, 3, 4, 5, 6].flatMap((j) =>
      j === i ? [] : [1, 2, 3, 4, 5, 6].filter((k) => k !== i && k !== j).map((k) => Object.freeze([i, j, k])),
    ),
  ),
);

/** 1着 i・2着 j・3着 k の添字（0〜119）。同じ艇や範囲の外は RangeError */
export function trifectaIndex(i, j, k) {
  const at = TRIFECTA_ORDER.findIndex(([a, b, c]) => a === i && b === j && c === k);
  if (at < 0) throw new RangeError(`3連単の組が不正: ${i}-${j}-${k}`);
  return at;
}

function assertTrifecta(p) {
  if (!Array.isArray(p) || p.length !== 120 || p.some((x) => typeof x !== "number" || !(x >= 0)))
    throw new RangeError("p_trifecta は0以上の数の120個の配列でない");
}

/** 1着・2着の見込みの6×6。m[i-1][j-1] = P(1着 i, 2着 j)、対角は null */
export function firstSecondMatrix(p) {
  assertTrifecta(p);
  const m = Array.from({ length: 6 }, (_, a) => Array.from({ length: 6 }, (_, b) => (a === b ? null : 0)));
  TRIFECTA_ORDER.forEach(([i, j], n) => {
    m[i - 1][j - 1] += p[n];
  });
  return m;
}

/** 1着 i・2着 j が決まったときの3着の見込み（残り4艇、高い順。和は1）。その組の見込みが0なら p は null */
export function thirdGiven(p, i, j) {
  assertTrifecta(p);
  const rows = [1, 2, 3, 4, 5, 6].filter((k) => k !== i && k !== j).map((k) => ({ boat: k, raw: p[trifectaIndex(i, j, k)] }));
  const sum = rows.reduce((s, r) => s + r.raw, 0);
  return rows
    .map(({ boat, raw }) => ({ boat, p: sum > 0 ? raw / sum : null }))
    .sort((x, y) => (y.p ?? 0) - (x.p ?? 0) || x.boat - y.boat);
}

/** 120通りを見込みの高い順に（同じ値は辞書順） */
export function rankedTrifecta(p) {
  assertTrifecta(p);
  return TRIFECTA_ORDER.map((combo, n) => ({ combo, p: p[n] })).sort((x, y) => y.p - x.p);
}

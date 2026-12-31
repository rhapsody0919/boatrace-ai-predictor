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

/** 120通りを見込みの高い順に（同じ値は辞書順）。欠場の艇を含む組は外す */
export function rankedTrifecta(p, absent = new Set()) {
  assertTrifecta(p);
  return TRIFECTA_ORDER.map((combo, n) => ({ combo, p: p[n] }))
    .filter(({ combo }) => !combo.some((b) => absent.has(b)))
    .sort((x, y) => y.p - x.p);
}

/**
 * 6艇の値のうち最大の艇番（1〜6）。同じ値は艇番の小さい方（画面の太字と、日ごとの集計の「本命」が同じ選び方になるように、ここ1本にする）
 * @param {number[]} values 6要素、添字0が1号艇
 */
export function argmaxBoat(values) {
  if (!Array.isArray(values) || values.length !== 6 || values.some((x) => typeof x !== "number" || Number.isNaN(x)))
    throw new RangeError("6艇の数の配列でない");
  return values.reduce((best, v, n) => (v > values[best - 1] ? n + 1 : best), 1);
}

/** 1着・2着の見込みが最大の1組 [1着, 2着]。同じ値は辞書順で先の組（画面の初期選択と日ごとの集計で共通） */
export function topExacta(p, absent = new Set()) {
  const m = firstSecondMatrix(p);
  const pairs = TRIFECTA_ORDER.filter(([i, j]) => !absent.has(i) && !absent.has(j));
  return pairs.reduce(
    (best, [i, j]) => (m[i - 1][j - 1] > m[best[0] - 1][best[1] - 1] ? [i, j] : best),
    [pairs[0][0], pairs[0][1]],
  );
}

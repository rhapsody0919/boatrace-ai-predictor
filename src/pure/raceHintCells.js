/**
 * 龍神ヒント（BOA-1814）の静的な値の読み戻し。JSON は「軸の一覧＋数の並び」で詰めてある（作るのは
 * scripts/analysis/race-hint/build.mjs）。キーは 種類|軸1|軸2…、値は [レース数, 1着の数]。
 */

/** kinds = { 種類: { axes: [[軸の値…]…], v: [n, x, n, x…], single? } }。single は n=x の数だけ持つ。n=0 は欠け */
export function unpackCells(kinds) {
  const cells = {};
  for (const [kind, { axes, v, single }] of Object.entries(kinds)) {
    const keys = axes.reduce(
      (list, values) => list.flatMap((k) => values.map((x) => `${k}|${x}`)),
      [kind],
    );
    const width = single ? 1 : 2;
    keys.forEach((key, i) => {
      const n = v[i * width];
      if (n) cells[key] = [n, single ? n : v[i * width + 1]];
    });
  }
  return cells;
}

/**
 * 画面と一言の関数が使う形。packed は cells.json、breakdown は loss.json（∨を開いた後に足す。無ければ内訳は出ない）
 */
export function readRaceHint(packed, breakdown = null) {
  return {
    cells: { meta: packed.meta, cells: unpackCells(packed.kinds) },
    wind: packed.wind,
    top: packed.top,
    loss: breakdown && unpackCells(breakdown.kinds),
  };
}

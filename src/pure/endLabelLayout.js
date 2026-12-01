/**
 * 推移の図の右端の札（系列の名と最後の値）を縦に並べる。図の種類によらず共通（推移の図の共通の凡例、2026-12-01）。
 * 値の位置の順に上から置き、前の札と gap より近ければ下へずらす。下端を越えたら下から押し返す。
 * group が変わる所は groupGap だけ余計にあける（上位と下位を分けて並べる図のため）。
 */

/**
 * @param {Array<{y: number, group?: string}>} items y は線の最後の点の縦の位置
 * @param {{gap?: number, top?: number, bottom?: number, groupGap?: number}} [opts]
 * @returns {Array<object>} items の各要素に札の縦の位置 yy を足し、上から順に並べた物
 */
export function endLabelLayout(
  items,
  { gap = 14, top = -Infinity, bottom = Infinity, groupGap = 0 } = {},
) {
  const sorted = [...items].sort((a, b) => a.y - b.y);
  const space = (a, b) => gap + (a.group !== b.group ? groupGap : 0);
  const out = [];
  sorted.forEach((it, k) => {
    const floor = k === 0 ? top : out[k - 1].yy + space(out[k - 1], it);
    out.push({ ...it, yy: Math.max(it.y, floor) });
  });
  for (let k = out.length - 1; k >= 0; k -= 1) {
    const ceil =
      k === out.length - 1 ? bottom : out[k + 1].yy - space(out[k], out[k + 1]);
    out[k].yy = Math.min(out[k].yy, ceil);
  }
  return out;
}

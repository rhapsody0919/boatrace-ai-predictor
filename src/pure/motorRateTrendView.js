/**
 * モーター調子の1基の率の推移の図（MotorRateTrendChart）の点と縦軸（オーナー 2026-12-01「案A で作り直す」、BOA-1743）。
 * 公式の2連率・3連率の累計は節の初日に前の節までの値へ切り替わり、節の途中は変わらない。日ごとに点を打つと
 * 同じ値の段が並んでうるさいので、値が前の日と同じ日を落とし、節ごとに1点（節の初日）にする。
 */

/**
 * @param {Array<object>} rows 推移の行（古い順。date と各指標の値）
 * @param {string[]} keys 比べる指標の名
 * @returns {Array<object>} 値がどれか前の行と違う行だけ（先頭は必ず残す）
 */
export function meetPoints(rows, keys) {
  return rows.filter(
    (row, i) => i === 0 || keys.some((k) => row[k] !== rows[i - 1][k]),
  );
}

/**
 * 縦軸の範囲と目盛り。0〜100 の中で、値の幅に上下3点の余白を足し、目盛りの倍数で切る。
 * 幅が50点を超えたら20刻み、それ以外は10刻み（visual-designer 12/01。375px で目盛りが7本を超えない）
 * @param {number[]} values 図に出す全部の値
 * @returns {{lo: number, hi: number, ticks: number[]}}
 */
export function rateAxis(values) {
  const min = Math.min(...values) - 3;
  const max = Math.max(...values) + 3;
  const step = max - min > 50 ? 20 : 10;
  const lo = Math.max(0, Math.floor(min / step) * step);
  const hi = Math.min(100, Math.max(lo + step, Math.ceil(max / step) * step));
  const ticks = [];
  for (let v = lo; v <= hi; v += step) ticks.push(v);
  return { lo, hi, ticks };
}

/**
 * 点の丸を打つ番号。隣の丸と minGap より近ければ間の丸を落とす（節が多いモーター）。最後の点は必ず打つ
 * @param {number[]} xs 各点の横の位置（小さい順）
 * @param {number} minGap 丸の間の最小の幅
 * @returns {Set<number>}
 */
export function dotIndexes(xs, minGap) {
  const out = new Set();
  let prev = -Infinity;
  xs.forEach((x, i) => {
    if (i === xs.length - 1 || x - prev >= minGap) {
      out.add(i);
      prev = x;
    }
  });
  return out;
}

/**
 * 日ごとの点の図（展示タイム）の横軸の目盛りを打つ番号。月の変わった最初の点に打ち、隣の目盛りと minGap より近ければ落とす。
 * 先頭の点は必ず打つ（点が多い図で、行の番号の真ん中の1つだけでは時期が読めない。ファン評価 12/7）
 * @param {string[]} dates 各点の日（MM-DD、古い順）
 * @param {number[]} xs 各点の横の位置（小さい順）
 * @param {number} minGap 目盛りの間の最小の幅
 * @returns {number[]}
 */
export function monthTickIndexes(dates, xs, minGap) {
  const out = [];
  dates.forEach((d, i) => {
    const first = i === 0 || d.slice(0, 2) !== dates[i - 1].slice(0, 2);
    if (first && (out.length === 0 || xs[i] - xs[out[out.length - 1]] >= minGap)) out.push(i);
  });
  return out;
}

/**
 * アナロジー・ファインダーのレースごとの寄与度（BOA-271 FR-1b、ADR 案（#1134「レースごとの寄与度」））: LightGBM の
 * `Booster.dump_model()` の JSON から、生スコアの推論と TreeSHAP（pred_contrib と同じ値）を出す純粋関数。
 *
 * LightGBM（src/io/tree.cpp・include/LightGBM/tree.h）の移植。試作は
 * scripts/analysis/analogy-finder-perrace/treeshap.mjs。Python の pred_contrib との一致は
 * scripts/ml/analogy/treeshap-parity.js（学習ジョブの品質ゲート）と verify-analogy-treeshap.js（CI）で固定している。
 *
 * 入力の特徴量は float32 の値（Math.fround 済み）を double で持つ配列。欠損は NaN。
 * 対応しているのは1クラスの木（binary 等）だけで、線形木・多クラスは compileModel が拒否する。
 */

import {
  compileModel,
  predictRaw,
  decision,
  nodeCount,
} from "../pure/lgbmTreeEval.js";

// 従来の呼び手が変わらず import できるよう、木の評価器は再エクスポートする
export { compileModel, predictRaw };

// ---- TreeSHAP（tree.cpp の ExtendPath・UnwindPath・UnwoundPathSum・TreeSHAP）
// path は平坦な配列で、1要素4枠（feature_index, zero_fraction, one_fraction, pweight）
const W = 4;

function extendPath(P, base, d, zero, one, fi) {
  const k = (base + d) * W;
  P[k] = fi;
  P[k + 1] = zero;
  P[k + 2] = one;
  P[k + 3] = d === 0 ? 1 : 0;
  for (let i = d - 1; i >= 0; i--) {
    const a = (base + i) * W;
    P[a + W + 3] += (one * P[a + 3] * (i + 1)) / (d + 1);
    P[a + 3] = (zero * P[a + 3] * (d - i)) / (d + 1);
  }
}

function unwindPath(P, base, d, pi) {
  const one = P[(base + pi) * W + 2];
  const zero = P[(base + pi) * W + 1];
  let next = P[(base + d) * W + 3];
  for (let i = d - 1; i >= 0; i--) {
    const a = (base + i) * W + 3;
    if (one !== 0) {
      const tmp = P[a];
      P[a] = (next * (d + 1)) / ((i + 1) * one);
      next = tmp - (P[a] * zero * (d - i)) / (d + 1);
    } else {
      P[a] = (P[a] * (d + 1)) / (zero * (d - i));
    }
  }
  for (let i = pi; i < d; i++) {
    const a = (base + i) * W;
    P[a] = P[a + W];
    P[a + 1] = P[a + W + 1];
    P[a + 2] = P[a + W + 2];
  }
}

function unwoundPathSum(P, base, d, pi) {
  const one = P[(base + pi) * W + 2];
  const zero = P[(base + pi) * W + 1];
  let next = P[(base + d) * W + 3];
  let total = 0;
  for (let i = d - 1; i >= 0; i--) {
    if (one !== 0) {
      const tmp = (next * (d + 1)) / ((i + 1) * one);
      total += tmp;
      next = P[(base + i) * W + 3] - tmp * zero * ((d - i) / (d + 1));
    } else {
      total += P[(base + i) * W + 3] / zero / ((d - i) / (d + 1));
    }
  }
  return total;
}

function treeShap(t, x, phi, node, depth, P, parentBase, pZero, pOne, pFeat) {
  let d = depth;
  const base = parentBase + d; // 親の path を自分の領域へ写す
  if (d > 0) P.copyWithin(base * W, parentBase * W, (parentBase + d) * W);
  extendPath(P, base, d, pZero, pOne, pFeat);

  if (node < 0) {
    const v = t.leafValue[~node];
    for (let i = 1; i <= d; i++) {
      const w = unwoundPathSum(P, base, d, i);
      const a = (base + i) * W;
      phi[P[a]] += w * (P[a + 2] - P[a + 1]) * v;
    }
    return;
  }

  const hot = decision(t, x, node);
  const cold = hot === t.left[node] ? t.right[node] : t.left[node];
  const w = nodeCount(t, node);
  const hotZero = nodeCount(t, hot) / w;
  const coldZero = nodeCount(t, cold) / w;
  const sf = t.feat[node];
  let inZero = 1;
  let inOne = 1;
  let pi = 0;
  for (; pi <= d; pi++) if (P[(base + pi) * W] === sf) break;
  if (pi !== d + 1) {
    inZero = P[(base + pi) * W + 1];
    inOne = P[(base + pi) * W + 2];
    unwindPath(P, base, d, pi);
    d -= 1;
  }
  treeShap(t, x, phi, hot, d + 1, P, base, hotZero * inZero, inOne, sf);
  treeShap(t, x, phi, cold, d + 1, P, base, coldZero * inZero, 0, sf);
}

/**
 * 1艇ぶんの寄与度。pred_contrib と同じ並び（特徴量ごとの値、最後が期待値）で長さ numFeatures+1。
 * 合計は predictRaw と（浮動小数の誤差の範囲で）一致する。
 */
export function contributions(model, x) {
  const nf = model.numFeatures;
  const phi = new Float64Array(nf + 1);
  for (const t of model.trees) {
    phi[nf] += t.expected;
    if (t.single) continue;
    const m = t.maxDepth + 2;
    const P = new Float64Array(((m * (m + 1)) / 2) * W + W * 16);
    treeShap(t, x, phi, 0, 0, P, 0, 1, 1, -1);
  }
  return phi;
}

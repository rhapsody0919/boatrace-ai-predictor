/**
 * LightGBM の `Booster.dump_model()` の JSON を評価する純粋関数（木の変換 compileModel と生スコアの推論 predictRaw）。
 * src/utils/analogyTreeShap.js（TreeSHAP）から移した。Node 側（scripts/lib・api）からも使えるよう src/pure に置く。
 *
 * LightGBM（src/io/tree.cpp・include/LightGBM/tree.h）の移植。入力の特徴量は float32 の値（Math.fround 済み）を
 * double で持つ配列。欠損は NaN。対応しているのは1クラスの木（binary 等）だけで、線形木・多クラスは compileModel が拒否する。
 */

/** LightGBM の kZeroThreshold（missing_type が Zero の分岐で 0 とみなす幅） */
const ZERO_THRESHOLD = 1e-35;

const isLeaf = (n) => n.leaf_value !== undefined;

function compileTree(root) {
  const feat = [];
  const thr = [];
  const cats = [];
  const defaultLeft = [];
  const missing = [];
  const left = [];
  const right = [];
  const count = [];
  // 葉は ~index で表す。LightGBM の ExpectedValue は leaf_index の順に足すので、その順で持つ
  const leafValue = [];
  const leafCount = [];
  let maxDepth = 0;

  const walk = (n, depth) => {
    if (isLeaf(n)) {
      const idx = n.leaf_index ?? leafValue.length;
      leafValue[idx] = n.leaf_value;
      leafCount[idx] = n.leaf_count;
      maxDepth = Math.max(maxDepth, depth);
      return ~idx;
    }
    const i = feat.length;
    const isCat = n.decision_type === "==";
    if (!isCat && n.decision_type !== "<=") {
      throw new Error(
        `analogyTreeShap: 未対応の分岐 decision_type=${n.decision_type}`,
      );
    }
    feat.push(n.split_feature);
    count.push(n.internal_count);
    thr.push(isCat ? 0 : Number(n.threshold));
    cats.push(
      isCat ? new Set(String(n.threshold).split("||").map(Number)) : null,
    );
    defaultLeft.push(n.default_left);
    missing.push(n.missing_type);
    left.push(0);
    right.push(0);
    left[i] = walk(n.left_child, depth + 1);
    right[i] = walk(n.right_child, depth + 1);
    return i;
  };

  if (isLeaf(root)) {
    return {
      single: true,
      leafValue: [root.leaf_value],
      expected: root.leaf_value,
    };
  }
  walk(root, 0);
  const total = count[0];
  let expected = 0;
  for (let i = 0; i < leafValue.length; i++) {
    expected += (leafCount[i] / total) * leafValue[i];
  }
  return {
    single: false,
    feat,
    thr,
    cats,
    defaultLeft,
    missing,
    left,
    right,
    count,
    leafValue,
    leafCount,
    maxDepth,
    expected,
  };
}

/**
 * dump_model() の JSON（オブジェクト）を推論用に変換する。
 * @returns {{trees: object[], numFeatures: number, featureNames: string[], objective: string}}
 */
export function compileModel(dump) {
  if (!dump || !Array.isArray(dump.tree_info)) {
    throw new Error(
      "analogyTreeShap: dump_model の JSON ではありません（tree_info がない）",
    );
  }
  if ((dump.num_tree_per_iteration ?? 1) !== 1 || (dump.num_class ?? 1) !== 1) {
    throw new Error(
      `analogyTreeShap: 多クラスのモデルには対応していません（num_class=${dump.num_class}）`,
    );
  }
  if (dump.average_output) {
    throw new Error(
      "analogyTreeShap: average_output（random forest）のモデルには対応していません",
    );
  }
  if (dump.tree_info.some((t) => t.is_linear)) {
    throw new Error("analogyTreeShap: 線形木のモデルには対応していません");
  }
  return {
    trees: dump.tree_info.map((t) => compileTree(t.tree_structure)),
    numFeatures: dump.max_feature_idx + 1,
    featureNames: dump.feature_names ?? [],
    objective: String(dump.objective ?? ""),
  };
}

const isMissingValue = (f) => f === null || f === undefined || Number.isNaN(f);

// tree.h の CategoricalDecision と同じ向き
function categoricalDecision(t, node, f, nan) {
  if (nan) return t.right[node];
  const iv = Math.trunc(f);
  if (iv < 0) return t.right[node];
  return t.cats[node].has(iv) ? t.left[node] : t.right[node];
}

// tree.h の NumericalDecision と同じ向き
function numericalDecision(t, node, f0, nan) {
  const miss = t.missing[node];
  const f = nan && miss !== "NaN" ? 0 : f0;
  if (
    (miss === "Zero" && f >= -ZERO_THRESHOLD && f <= ZERO_THRESHOLD) ||
    (miss === "NaN" && nan)
  ) {
    return t.defaultLeft[node] ? t.left[node] : t.right[node];
  }
  return f <= t.thr[node] ? t.left[node] : t.right[node];
}

export function decision(t, x, node) {
  const f = x[t.feat[node]];
  const nan = isMissingValue(f);
  return t.cats[node]
    ? categoricalDecision(t, node, f, nan)
    : numericalDecision(t, node, f, nan);
}

export const nodeCount = (t, n) => (n >= 0 ? t.count[n] : t.leafCount[~n]);

/** 生スコア（binary なら logit）。pred_contrib の合計と同じ値になる */
export function predictRaw(model, x) {
  let s = 0;
  for (const t of model.trees) {
    if (t.single) {
      s += t.leafValue[0];
      continue;
    }
    let n = 0;
    while (n >= 0) n = decision(t, x, n);
    s += t.leafValue[~n];
  }
  return s;
}

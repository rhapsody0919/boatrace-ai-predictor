"""段1b 手法 B（正直な木）の選びの段。2019〜2022 だけを読む。

買い目ごとに、年を交互に2分（{2019,2021}・{2020,2022}）。一方で回帰木（目的＝1レースの回収）を作り、
訓練での葉の回収が閾値以上の葉だけを買い、他方で測る（入れ替えて両方）。深さ・閾値は持ち越しの回収で選ぶ。最終は 2019〜2022 全部で作り直す。
  <venv>/bin/python scripts/analysis/stage1-condition-search/stage1b_b.py
出力: RES_DIR/b_select.json（設定の数・買い目ごとの持ち越しの回収）、b_final.pkl（最終の木と選んだ葉）
"""
import json
import os
import pickle
import sys

import numpy as np
import pandas as pd
from sklearn.tree import DecisionTreeRegressor, export_text

sys.path.insert(0, os.path.dirname(__file__))
from stage1b_common import RES_DIR, build_bets, cluster_se, half_width, load_table, min_leaf, tree_features  # noqa: E402

DEPTHS = [2, 3, 4, 5]
THRS = [100, 105, 110]
FOLDS = [({2019, 2021}, {2020, 2022}), ({2020, 2022}, {2019, 2021})]


def leaf_rule(tree, X, leaves):
    return export_text(tree, feature_names=list(X.columns), max_depth=10)


def main():
    os.makedirs(RES_DIR, exist_ok=True)
    T = load_table(sel_only=True)
    N = len(T)
    X = tree_features(T)
    bets = build_bets(T)
    year, block = T["year"].to_numpy(), T["block"].to_numpy()
    n_settings = 0
    result, finals = {}, {}
    for bet, (ret, k, valid) in bets.items():
        y = ret / k
        ml = min_leaf(bet)
        best = None
        for d in DEPTHS:
            # 各深さで2つの木（入れ替え）
            leafstat = []
            for tr_y, te_y in FOLDS:
                tr = np.isin(year, list(tr_y)) & valid
                te = np.isin(year, list(te_y)) & valid
                tree = DecisionTreeRegressor(max_depth=d, min_samples_leaf=ml, random_state=0).fit(X[tr], y[tr])
                ltr, lte = tree.apply(X[tr]), tree.apply(X[te])
                ids = np.unique(ltr)
                roi_tr = {i: y[tr][ltr == i].mean() for i in ids}
                leafstat.append((roi_tr, te, lte))
            for thr in THRS:
                n_settings += 1
                sel = np.zeros(N, bool)
                for roi_tr, te, lte in leafstat:
                    good = [i for i, r in roi_tr.items() if r >= thr]
                    m = np.zeros(N, bool)
                    idx = np.where(te)[0]
                    m[idx[np.isin(lte, good)]] = True
                    sel |= m
                if sel.sum() < ml:
                    continue
                roi, se, n = cluster_se(ret, k, block, sel)
                yr = {int(yy): float(ret[sel & (year == yy)].sum() / (k * max((sel & (year == yy)).sum(), 1))) for yy in (2019, 2020, 2021, 2022)}
                rec = dict(depth=d, thr=thr, n=int(n), roi=float(roi), se=float(se), by_year={a: round(b, 1) for a, b in yr.items()})
                if best is None or rec["roi"] > best["roi"]:
                    best = rec
        if best is None:
            result[bet] = {"best": None}
            continue
        best["hw"] = float(half_width(best["se"], best["n"], N)[0])
        # 最終: 2019〜2022 全部で作り直し、訓練での葉の回収が閾値以上の葉
        m = valid
        tree = DecisionTreeRegressor(max_depth=best["depth"], min_samples_leaf=ml, random_state=0).fit(X[m], y[m])
        lv = tree.apply(X[m])
        good = [int(i) for i in np.unique(lv) if y[m][lv == i].mean() >= best["thr"]]
        best["final_leaves"] = len(good)
        best["final_in_sample_roi"] = float(ret[m][np.isin(lv, good)].sum() / (k * np.isin(lv, good).sum())) if good else None
        best["final_in_sample_n"] = int(np.isin(lv, good).sum())
        finals[bet] = {"tree": tree, "good": good, "depth": best["depth"], "thr": best["thr"]}
        best["rules"] = export_text(tree, feature_names=list(X.columns))
        result[bet] = {"best": best}
        print(f"{bet}: 深さ{best['depth']} 閾値{best['thr']} 持ち越し n={best['n']} 回収 {best['roi']:.1f} (SE {best['se']:.1f}) 半分の幅 {best['hw']:.1f} 年 {best['by_year']}", flush=True)
    result["_n_settings"] = n_settings
    json.dump(result, open(f"{RES_DIR}/b_select.json", "w"), ensure_ascii=False, indent=1, default=float)
    pickle.dump(finals, open(f"{RES_DIR}/b_final.pkl", "wb"))
    print("設定数", n_settings)


if __name__ == "__main__":
    main()

"""段1b 手法 A の h56m（モデルを使う H56 の代理）。2020〜2022 の予測だけ（2023 は読まない）。
h56m＝1号艇が勝率1位かつ A2以上（人気が1号艇に集まる）のレースを、改善のモデル（preds.pkl の p_full）の「5か6が3着内に入る確率」が上位3分の1か、で分けた3水準。
  <venv>/bin/python scripts/analysis/stage1-condition-search/stage1b_a_model.py
出力: RES_DIR/a_model.json
"""
import json
import os
import sys

import numpy as np
import pandas as pd

sys.path.insert(0, os.path.dirname(__file__))
from stage1b_a import cell_table  # noqa: E402
from stage1b_common import OUT_DIR, RES_DIR, build_bets, half_width, load_table  # noqa: E402
from train_eval import PERMS, trifecta_probs  # noqa: E402


def m56_prob(P):
    T = trifecta_probs(P, 0.6, 0.5)
    mem = np.zeros((len(P), 6))
    for pos in range(3):
        for b in range(6):
            mem[:, b] += T[:, PERMS[:, pos] == b].sum(1)
    return mem[:, 4] + mem[:, 5] - 0  # 5と6の3着内の確率の和（目安）


def main():
    T = load_table(sel_only=True)
    pr = pd.read_pickle(f"{OUT_DIR}/preds.pkl")
    pr = pr[pr["year"] <= 2022].set_index("race_id")
    T = T[T["race_id"].isin(pr.index)].reset_index(drop=True)
    P = np.stack(pr.loc[T["race_id"], "p_full"].to_numpy())
    P = P / P.sum(1, keepdims=True)
    T["m56"] = m56_prob(P)
    cut = float(np.quantile(T["m56"], 2 / 3))
    crowd = (T["nwr_rank1"].to_numpy() == 1) & (T["clsn1"].to_numpy() >= 3)
    codes = np.where(crowd & (T["m56"] >= cut), 0, np.where(crowd, 1, 2))
    names = ["1号艇に集まる×56絡み確率が上位3分の1", "1号艇に集まる×それ以外", "集まらない"]
    bets = build_bets(T)
    nb = int(T["block"].max()) + 1
    block = T["block"].to_numpy()
    rows = []
    for bet, (ret, k, valid) in bets.items():
        n, roi, se = cell_table(ret, k, valid, block, nb, codes, 3)
        for ci in range(3):
            hw = half_width(se[ci], n[ci], len(T))[0]
            rows.append(dict(level=names[ci], bet=bet, n=int(n[ci]), roi=round(roi[ci], 2), se=round(se[ci], 2), hw=round(hw, 2)))
    R = pd.DataFrame(rows)
    out = {"cut": cut, "races": len(T), "cells": len(R), "n_roi_ge100": int((R.roi >= 100).sum()),
           "top": R.sort_values("roi", ascending=False).head(8).to_dict("records"),
           "crowd_top_cells": R[R.level.str.contains("上位3分の1")].to_dict("records")}
    json.dump(out, open(f"{RES_DIR}/a_model.json", "w"), ensure_ascii=False, indent=1, default=float)
    print(R[R.level.str.contains("上位3分の1")].to_string())
    print(R.sort_values("roi", ascending=False).head(8).to_string())


if __name__ == "__main__":
    main()

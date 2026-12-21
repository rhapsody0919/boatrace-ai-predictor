"""新人が混じるレースで「新人が3着以内に入るか」を、登録のモデルと素朴（新人の全国勝率）で比べる。

  <venv>/bin/python scripts/analysis/stage1-condition-search/rookie_top3.py
新人＝デビュー（2019-04 以降に初めて出た日）から N 日以内。N は 365・730・2190（6年）を並べる。
"""
import os
import sys

import numpy as np
import pandas as pd

sys.path.insert(0, os.path.dirname(__file__))
from alert import prep  # noqa: E402
from hitrate import OUT, auc, boot, prec20  # noqa: E402
from train_eval import PERMS  # noqa: E402


def top3_prob(T):
    """(R,120) → 艇ごとの3着内の確率 (R,6)"""
    return np.stack([T[:, (PERMS == b).any(1)].sum(1) for b in range(6)], 1)


def run(name, d, a, b):
    f = pd.read_pickle(f"{OUT}/features-all.pkl")
    f = f[(f["d"] >= a) & (f["d"] <= b)]
    dsd = f.pivot(index="race_id", columns="boat", values="days_since_debut").reindex(d["df"].index).to_numpy()
    nwr = d["nwr"]; p3 = top3_prob(d["T"])
    top3 = np.argsort(np.where(d["pos"] > 0, d["pos"], 99), axis=1)[:, :3]
    in3 = np.zeros_like(p3, bool)
    np.put_along_axis(in3, top3, True, 1)
    for N in (365, 730, 2190):
        rk = np.nan_to_num(dsd, nan=1e9) <= N
        m = rk.any(1)
        y = (in3 & rk)[m].any(1)
        ms = 1 - np.prod(np.where(rk, 1 - p3, 1), 1)[m]  # 新人のどれかが3着内（独立の近似）
        ns = np.where(rk, nwr, -1).max(1)[m]
        blk = d["blocks"][m]
        lo, hi = boot(lambda i: auc(ms[i], y[i]) - auc(ns[i], y[i]), blk, 300)
        print(f"{name} 新人={N}日以内: 混じるレース {m.sum()}（{m.mean():.1%}）、新人が3着内 {y.mean():.1%}｜"
              f"AUC モデル {auc(ms, y):.3f} 対 素朴 {auc(ns, y):.3f}（差 [{lo:+.3f}, {hi:+.3f}]）｜"
              f"上位20% モデル {prec20(ms, y):.1%} 対 素朴 {prec20(ns, y):.1%}")
        # 艇ごとの較正（新人の艇だけ）
        pp, yy = p3[rk & m[:, None]], in3[rk & m[:, None]]
        q = pd.qcut(pp, 5, labels=False, duplicates="drop")
        cal = pd.DataFrame({"q": q, "p": pp, "y": yy}).groupby("q").agg(p=("p", "mean"), y=("y", "mean"))
        print("   新人の艇の較正（5分位 予測→実際）: " + "  ".join(f"{r.p:.2f}→{r.y:.2f}" for r in cal.itertuples()))


if __name__ == "__main__":
    run("探索", prep("2020-01-01", "2023-12-31", "preds.pkl"), "2020-01-01", "2023-12-31")
    run("本体", prep("2025-12-03", "2026-12-05", "preds-2025-12-03-2026-12-05.pkl"), "2025-12-03", "2026-12-05")

"""5号艇・6号艇を別々に: その艇が3着内に入る見込みのアラート（線は探索の期の分位、本体の期で測る）。

  <venv>/bin/python scripts/analysis/stage1-condition-search/per_boat_alert.py
"""
import os
import sys

import numpy as np
import pandas as pd

sys.path.insert(0, os.path.dirname(__file__))
from alert import prep  # noqa: E402
from hitrate import auc, boot  # noqa: E402
from rookie_top3 import top3_prob  # noqa: E402


def main():
    ex = prep("2020-01-01", "2023-12-31", "preds.pkl")
    mn = prep("2025-12-03", "2026-12-05", "preds-2025-12-03-2026-12-05.pkl")
    for d in (ex, mn):
        d["p3"] = top3_prob(d["T"])
        top3 = np.argsort(np.where(d["pos"] > 0, d["pos"], 99), axis=1)[:, :3]
        d["in3"] = np.zeros((len(top3), 6), bool)
        np.put_along_axis(d["in3"], top3, True, 1)
    for b in (4, 5):
        y, s, n = mn["in3"][:, b], mn["p3"][:, b], mn["nwr"][:, b]
        lo, hi = boot(lambda i: auc(s[i], y[i]) - auc(n[i], y[i]), mn["blocks"], 300)
        print(f"\n== {b + 1}号艇が3着内（全レース {y.mean():.1%}）AUC モデル {auc(s, y):.3f} 対 素朴（その艇の全国勝率）{auc(n, y):.3f}（差 [{lo:+.3f}, {hi:+.3f}]）")
        for rate in (0.05, 0.10, 0.20):
            thr, nthr = np.quantile(ex["p3"][:, b], 1 - rate), np.quantile(ex["nwr"][:, b], 1 - rate)
            for g in ("全体", "女子戦", "ルーキー戦"):
                m = np.ones(len(y), bool) if g == "全体" else mn["female" if g == "女子戦" else "rookie"]
                a, na = (s >= thr) & m, (n >= nthr) & m
                if a.sum() < 30:
                    continue
                print(f"  線 {rate:.0%}（≥{thr:.3f}）{g}: {a.sum()}/{m.sum()}R（{a.sum() / m.sum():.1%}）で {y[a].mean():.1%}（全体 {y[m].mean():.1%}）｜素朴の同じ線 {na.sum()}R で {y[na].mean():.1%}")
        q = pd.qcut(s, 10, labels=False, duplicates="drop")
        cal = pd.DataFrame({"q": q, "p": s, "y": y}).groupby("q").agg(p=("p", "mean"), y=("y", "mean"))
        print("  較正（10分位 予測→実際）: " + "  ".join(f"{r.p:.2f}→{r.y:.2f}" for r in cal.itertuples()))


if __name__ == "__main__":
    main()

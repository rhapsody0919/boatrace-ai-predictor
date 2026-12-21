"""5・6号艇アラート（上位5%の線）の帯の較正（確認の期・本体の期）と、日ごと・窓ごとの的中のぶれ。記述だけ。

  <venv>/bin/python scripts/analysis/stage1-condition-search/alert_band_daily.py
出力: 標準出力と OUT/alert-bands.json（線・帯の境目・帯ごとの予測と実際・1日と窓のぶれ）。
帯の境目と帯の実績は、本番の manifest に写す値（docs/design/outer-boats-alert/plan.md §3）。
"""
import json
import os
import sys

import numpy as np
import pandas as pd

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from alert import prep  # noqa: E402
from hitrate import OUT  # noqa: E402
from rookie_top3 import top3_prob  # noqa: E402


def add(d):
    d["p3"] = top3_prob(d["T"])
    top3 = np.argsort(np.where(d["pos"] > 0, d["pos"], 99), axis=1)[:, :3]
    d["in3"] = np.zeros((len(top3), 6), bool)
    np.put_along_axis(d["in3"], top3, True, 1)
    return d


def period(name, d, thr, out):
    days = pd.to_datetime(d["df"]["d"].astype(str).str[:10]).to_numpy()
    res = dict(races=len(d["df"]), days=int(len(np.unique(days))), boats={})
    print(f"\n== {name} {res['races']}R 日数 {res['days']}")
    rows = []
    for b in (4, 5):
        s, y = d["p3"][:, b], d["in3"][:, b]
        a = s >= thr[b]
        q = pd.qcut(s[a], 3, labels=False)
        edges = np.quantile(s[a], [1 / 3, 2 / 3])
        bands = [dict(n=int((q == k).sum()), top3=int(y[a][q == k].sum()), pred=float(s[a][q == k].mean()),
                      actual=float(y[a][q == k].mean())) for k in range(3)]
        res["boats"][b + 1] = dict(alerts=int(a.sum()), pred=float(s[a].mean()), actual=float(y[a].mean()), base=float(y.mean()),
                                   band_edges=[float(e) for e in edges], bands=bands)
        print(f" {b + 1}号艇 アラート {a.sum()}R 予測平均 {s[a].mean():.3f} 実際 {y[a].mean():.3f}｜普段の率 {y.mean():.3f}"
              f"｜帯の境目 {edges[0]:.4f}・{edges[1]:.4f}")
        for k, x in enumerate(bands):
            print(f"   帯{k} n={x['n']} 予測 {x['pred']:.3f}→実際 {x['actual']:.3f}（{x['top3']}件）")
        rows.append(pd.DataFrame({"day": days[a], "y": y[a], "b": b + 1}))
    al = pd.concat(rows)
    g = pd.DataFrame(index=pd.DatetimeIndex(np.unique(days))).join(al.groupby("day").agg(n=("y", "size"), m=("y", "sum"))).fillna(0)
    g["r"] = g.m / g.n.replace(0, np.nan)
    res["daily"] = dict(n_mean=float(g.n.mean()), n_p05=float(g.n.quantile(.05)), n_p95=float(g.n.quantile(.95)), zero_days=int((g.n == 0).sum()),
                        rate_p05=float(g.r.quantile(.05)), rate_p95=float(g.r.quantile(.95)))
    print(f" 1日の件数: 平均 {g.n.mean():.1f}・5-95% {g.n.quantile(.05):.0f}-{g.n.quantile(.95):.0f}・0件の日 {(g.n == 0).sum()}"
          f"｜1日の率 5-95% {g.r.quantile(.05):.3f}-{g.r.quantile(.95):.3f}")
    res["windows"] = {}
    for w in (7, 14, 30):
        x = (g.m.rolling(w).sum() / g.n.rolling(w).sum()).dropna()
        res["windows"][w] = dict(n_mean=float(g.n.rolling(w).sum().mean()), rate_p05=float(x.quantile(.05)), rate_p95=float(x.quantile(.95)))
        print(f" {w}日の窓: 件数 平均 {g.n.rolling(w).sum().mean():.0f}｜率 5-95% {x.quantile(.05):.3f}-{x.quantile(.95):.3f}")
    out[name] = res


def main():
    ex = add(prep("2020-01-01", "2023-12-31", "preds.pkl"))
    thr = {b: float(np.quantile(ex["p3"][:, b], 0.95)) for b in (4, 5)}
    print("線", {b + 1: round(t, 4) for b, t in thr.items()})
    out = dict(threshold={b + 1: t for b, t in thr.items()}, threshold_period="2020-01-01〜2023-12-31（上位5%）")
    period("確認の期 2024-01-01〜2025-12-02", add(prep("2024-01-01", "2025-12-02", "preds-2024-01-01-2025-12-02.pkl")), thr, out)
    period("本体の期 2025-12-03〜2026-12-05", add(prep("2025-12-03", "2026-12-05", "preds-2025-12-03-2026-12-05.pkl")), thr, out)
    json.dump(out, open(f"{OUT}/alert-bands.json", "w"), ensure_ascii=False, indent=1)


if __name__ == "__main__":
    main()

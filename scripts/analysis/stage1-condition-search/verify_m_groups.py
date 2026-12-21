"""V9 集団・V10 帯の幅・V11 新人とアラート（事前登録 ~/.config/ryujin/private/ai-prediction/2026-12-09/verify-m-prereg.md、本体の期の記述）。

V9  M−FULL の1着 log loss を、格・節の段・会場・女子戦・新人を含むレースごとに。日×場の塊の幅を Bonferroni（集団の数）で広げる
V10 5号艇・6号艇アラートの帯ごとの率の 95% の幅（日×場の塊）
V11 アラートの艇が新人（デビュー730日以内）の件数と率。その艇を成長モデルで数え直すと線を下回る件数（rookie-growth の M 版の予測があれば）
入力: more-preds-main.pkl・features-all.pkl・remeasure-m.json。出力: 標準出力と OUT_DIR/verify-m-groups.json
  <venv>/bin/python scripts/analysis/stage1-condition-search/verify_m_groups.py
"""
import json
import os
import sys

import numpy as np
import pandas as pd
from scipy.stats import norm

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from hitrate import boot  # noqa: E402
from register import LAMBDA  # noqa: E402
from remeasure_m import OUT_DIR, valid_races  # noqa: E402
from rookie_top3 import top3_prob  # noqa: E402
from train_eval import race_matrix, trifecta_probs  # noqa: E402

ROOKIE_DAYS = 730


def main():
    rm = json.load(open(f"{OUT_DIR}/remeasure-m.json"))
    line = {int(k): v for k, v in rm["line"].items()}
    edges = {int(k): v for k, v in rm["band_edges_2023"].items()}
    t = pd.read_pickle(f"{OUT_DIR}/more-preds-main.pkl")
    t = t[t["race_id"].isin(valid_races(t))]
    feat = pd.read_pickle(f"{OUT_DIR}/features-all.pkl")
    feat = feat[feat["race_id"].isin(t["race_id"].unique())]
    ids = t.pivot(index="race_id", columns="boat", values="p_M").index
    Pm, Pf = race_matrix(t, "p_M"), race_matrix(t, "p_FULL")
    pos = t.pivot(index="race_id", columns="boat", values="pos").reindex(index=ids, columns=range(1, 7)).to_numpy()
    meta = feat.groupby("race_id")[["grade", "stage", "v", "fg", "d", "fixed_course"]].first().reindex(ids)
    dsd = feat.pivot(index="race_id", columns="boat", values="days_since_debut").reindex(index=ids, columns=range(1, 7)).to_numpy()
    rook = (dsd >= 0) & (dsd <= ROOKIE_DAYS)
    blk = (meta["d"].astype(str) + "_" + meta["v"].astype(str)).to_numpy()
    w = pos.argmin(1)
    r = np.arange(len(w))
    d = -np.log(np.clip(Pm[r, w], 1e-9, 1)) + np.log(np.clip(Pf[r, w], 1e-9, 1))

    groups = {}
    for col, lab in (("grade", "格"), ("stage", "節の段"), ("v", "会場")):
        for k in sorted(meta[col].dropna().unique()):
            groups[f"{lab}={k}"] = (meta[col] == k).to_numpy()
    groups["女子戦"] = (meta["fg"] == "female").to_numpy()
    groups["進入固定"] = (meta["fixed_course"] == 1).to_numpy()
    groups["新人を含む"] = rook.any(1)
    groups["新人が5・6号艇"] = rook[:, 4] | rook[:, 5]
    z = norm.ppf(1 - 0.025 / len(groups))
    res = {}
    worse = []
    for k, m in groups.items():
        if m.sum() < 200:
            continue
        x, b = d[m], blk[m]
        ub, inv = np.unique(b, return_inverse=True)
        s = np.bincount(inv, x)
        n = np.bincount(inv)
        se = np.sqrt(len(ub) / (len(ub) - 1) * ((s - n * x.mean()) ** 2).sum()) / len(x)  # 塊の頑健な標準誤差
        lo, hi = x.mean() - z * se, x.mean() + z * se
        res[k] = dict(races=int(m.sum()), diff=float(x.mean()), ci=[float(lo), float(hi)])
        if lo > 0:
            worse.append(k)
    print(f"V9 M−FULL 1着 log loss（Bonferroni {len(groups)} 集団、z={z:.2f}）")
    for k, v in res.items():
        print(f"  {k} {v['races']}R {v['diff']:+.4f}［{v['ci'][0]:+.4f}, {v['ci'][1]:+.4f}］")
    print(f"  M が幅ごと悪い集団: {worse or 'なし'}｜点推定が正の集団: {[k for k, v in res.items() if v['diff'] > 0] or 'なし'}")

    P3 = top3_prob(trifecta_probs(Pm, *LAMBDA))
    bands, rk = {}, {}
    for b in (5, 6):
        a = P3[:, b - 1] >= line[b]
        y = (pos[:, b - 1] <= 3).astype(float)
        g = np.digitize(P3[:, b - 1], edges[b])
        bands[b] = []
        for k in range(3):
            m = a & (g == k)
            lo, hi = boot(lambda i, yy=y[m]: yy[i].mean(), blk[m])
            bands[b].append(dict(n=int(m.sum()), rate=float(y[m].mean()), ci=[float(lo), float(hi)]))
        ra = a & rook[:, b - 1]
        rk[b] = dict(alerts=int(a.sum()), rookie=int(ra.sum()), share=float(ra.sum() / a.sum()), rate_rookie=float(y[ra].mean()) if ra.sum() else None,
                     rate_other=float(y[a & ~rook[:, b - 1]].mean()))
        print(f"V10 {b}号艇 帯: " + "　".join(f"{x['n']}R {x['rate']:.1%}［{x['ci'][0]:.1%}, {x['ci'][1]:.1%}］" for x in bands[b]))
        print(f"V11 {b}号艇 アラート {rk[b]['alerts']}R のうち新人 {rk[b]['rookie']}R（{rk[b]['share']:.1%}）率 新人 "
              f"{rk[b]['rate_rookie'] if rk[b]['rate_rookie'] is None else format(rk[b]['rate_rookie'], '.1%')}・新人でない {rk[b]['rate_other']:.1%}")
    json.dump(dict(groups=res, worse=worse, bands=bands, rookie=rk), open(f"{OUT_DIR}/verify-m-groups.json", "w"), ensure_ascii=False, indent=1)


if __name__ == "__main__":
    main()

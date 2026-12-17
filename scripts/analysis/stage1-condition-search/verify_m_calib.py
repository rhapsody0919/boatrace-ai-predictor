"""V12 6艇の3着内の較正（事前登録 ~/.config/ryujin/private/ai-prediction/2026-12-09/verify-m-prereg.md）。

spec の FR-4 は6艇の3着内の%を出す。M の3着内の見込みは端が縮む（12/8 の審査 P1）。
候補 a 何もしない / b 艇ごとの isotonic / c 艇ごとの Platt（logit の1次） / d 1着の温度＋艇の切片（joshi_m の形）を当ててから Henery–Stern
2020〜2022 の期の外の予測（伸ばす窓）で当て、2023 の6艇の3着内の log loss の和で選ぶ（同点は単純な方）。選んだ物を 2020〜2023 で当て直し、本体の期で10分位を記述
入力: m-preds-explore.pkl・more-preds-main.pkl。出力: 標準出力と OUT_DIR/verify-m-calib.json
  <venv>/bin/python scripts/analysis/stage1-condition-search/verify_m_calib.py
"""
import json
import os
import sys

import numpy as np
import pandas as pd
from scipy.optimize import minimize
from sklearn.isotonic import IsotonicRegression

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from joshi_m import fit_recal  # noqa: E402
from register import LAMBDA  # noqa: E402
from remeasure_m import OUT_DIR, valid_races  # noqa: E402
from rookie_top3 import top3_prob  # noqa: E402
from train_eval import race_matrix, trifecta_probs  # noqa: E402

ORDER = ["a", "c", "d", "b"]  # 単純な順（同点のとき前を選ぶ）
EPS = 1e-6


def frame(t):
    t = t[t["race_id"].isin(valid_races(t))]
    ids = t.pivot(index="race_id", columns="boat", values="p_M").index
    P = race_matrix(t, "p_M")
    pos = t.pivot(index="race_id", columns="boat", values="pos").reindex(index=ids, columns=range(1, 7)).to_numpy()
    return dict(P=P, P3=top3_prob(trifecta_probs(P, *LAMBDA)), Y=pos <= 3, W=pos.argmin(1))


def logit(p):
    p = np.clip(p, EPS, 1 - EPS)
    return np.log(p / (1 - p))


def fit_platt(x, y):
    z = logit(x)
    f = lambda th: -np.mean(y * np.log(1 / (1 + np.exp(-(th[0] + th[1] * z))) + EPS) + (1 - y) * np.log(1 - 1 / (1 + np.exp(-(th[0] + th[1] * z))) + EPS))  # noqa: E731
    th = minimize(f, np.array([0.0, 1.0]), method="BFGS").x
    return lambda q: 1 / (1 + np.exp(-(th[0] + th[1] * logit(q)))), th


def fit_all(tr):
    out = {"a": lambda fr: fr["P3"]}
    iso = [IsotonicRegression(out_of_bounds="clip", y_min=EPS, y_max=1 - EPS).fit(tr["P3"][:, b], tr["Y"][:, b]) for b in range(6)]
    out["b"] = lambda fr: np.stack([iso[b].predict(fr["P3"][:, b]) for b in range(6)], 1)
    pl = [fit_platt(tr["P3"][:, b], tr["Y"][:, b])[0] for b in range(6)]
    out["c"] = lambda fr: np.stack([pl[b](fr["P3"][:, b]) for b in range(6)], 1)
    rc, _ = fit_recal(tr["P"], tr["W"])
    out["d"] = lambda fr: top3_prob(trifecta_probs(rc(fr["P"]), *LAMBDA))
    return out


def ll3(Q, Y):
    Q = np.clip(Q, EPS, 1 - EPS)
    return float(-(Y * np.log(Q) + (1 - Y) * np.log(1 - Q)).mean(0).sum())


def deciles(q, y):
    e = np.quantile(q, np.linspace(0.1, 0.9, 9))
    g = np.digitize(q, e)
    return [[float(q[g == i].mean()), float(y[g == i].mean()), int((g == i).sum())] for i in range(10)]


def cat(frs):
    return {k: np.concatenate([f[k] for f in frs]) for k in frs[0]}


def main():
    ex = pd.read_pickle(f"{OUT_DIR}/m-preds-explore.pkl")
    yr = {y: frame(ex[(ex["d"] >= f"{y}-01-01") & (ex["d"] < f"{y + 1}-01-01")]) for y in (2020, 2021, 2022, 2023)}
    mn_all = pd.read_pickle(f"{OUT_DIR}/more-preds-main.pkl")
    mn = frame(mn_all)
    fits = fit_all(cat([yr[2020], yr[2021], yr[2022]]))
    sel = {k: ll3(f(yr[2023]), yr[2023]["Y"]) for k, f in fits.items()}
    best = min(ORDER, key=lambda k: (round(sel[k], 4), ORDER.index(k)))
    print("2023 の6艇の3着内 log loss の和: " + "・".join(f"{k} {sel[k]:.4f}" for k in ORDER) + f" → 選ぶ {best}")
    fin = fit_all(cat([yr[y] for y in (2020, 2021, 2022, 2023)]))
    out = dict(select_2023=sel, chosen=best, main={})
    for k in ("a", best):
        Q = fin[k](mn)
        out["main"][k] = dict(ll3=ll3(Q, mn["Y"]), sum_mean=float(Q.sum(1).mean()), dec={b + 1: deciles(Q[:, b], mn["Y"][:, b]) for b in range(6)})
        print(f"本体の期 {k}: 6艇の3着内 log loss の和 {out['main'][k]['ll3']:.4f}｜6艇の和の平均 {out['main'][k]['sum_mean']:.3f}")
        for b in (1, 5, 6):
            d = out["main"][k]["dec"][b]
            print(f"  {b}号艇 10分位 予測/実際: " + "　".join(f"{p:.3f}/{a:.3f}" for p, a, _ in d))
        worst = max(abs(p - a) for b in range(1, 7) for p, a, _ in out["main"][k]["dec"][b][-1:])
        out["main"][k]["top_decile_max_gap"] = float(worst)
        print(f"  上位10分位の予測と実際の差の最大（6艇）{worst * 100:.1f}pt")
    json.dump(out, open(f"{OUT_DIR}/verify-m-calib.json", "w"), ensure_ascii=False, indent=1)


if __name__ == "__main__":
    main()

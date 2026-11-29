"""k-course-st-rest-days の共通: 分け方・基準のモデル・対数損失・日ごとのブートストラップ（scripts/analysis/k-course-st-rest-days/common.py）。
基準のモデルは racer-form-window の analyze2.py と同じ形（艇番・艇番ごとの勝率とモーター2連率・2連率・級）。B ファイルに3連率が無いので3連率は入れない
"""
import numpy as np, pandas as pd
from sklearn.linear_model import LogisticRegression
OUTC = ["win", "top2", "top3"]
SOURCE = "~/boatrace-archive-backup/kb-archive/parsed（公式の K・B ファイルの写し kb-day/v1、2020-02-01〜2026-09-30。本番 DB には繋いでいない）"
# 主: racer-form-window と同じ期間。副: 1年前の同じ季節（効き目が年で変わらないかの確かめ）
FOLDS = {"2026": {"base": ("2026-03-01", "2026-05-31"), "train": ("2026-06-01", "2026-07-31"), "test": ("2026-08-01", "2026-09-14")},
         "2025": {"base": ("2025-03-01", "2025-05-31"), "train": ("2025-06-01", "2025-07-31"), "test": ("2025-08-01", "2025-09-14")}}
def inr(s, p): return (s >= p[0]) & (s <= p[1])
def prepare_base(rows, fold):
    f = FOLDS[fold]
    d = rows[inr(rows.race_date, (f["base"][0], f["test"][1]))].copy()
    for c in ["win_rate", "global_2rate", "motor_2rate"]:
        d[c] = pd.to_numeric(d[c], errors="coerce")
    d = d.dropna(subset=["win_rate", "global_2rate", "motor_2rate", "grade"]).copy()
    B = pd.get_dummies(d.boat_number.astype(int), prefix="b").astype(float)
    G = pd.get_dummies(d.grade, prefix="g").astype(float).reindex(columns=["g_A1", "g_A2", "g_B1", "g_B2"], fill_value=0.0)
    X = pd.concat([B, G], axis=1)
    for b in range(1, 7):
        X[f"wr_b{b}"] = d.win_rate * B[f"b_{b}"]; X[f"mo_b{b}"] = d.motor_2rate / 100 * B[f"b_{b}"]
    X["r2"] = d.global_2rate / 100
    fit = inr(d.race_date, f["base"])
    for o in OUTC:
        m = LogisticRegression(C=1e4, max_iter=3000).fit(X[fit], d.loc[fit, o])
        d[f"p_{o}"] = m.predict_proba(X)[:, 1]; d[f"lp_{o}"] = np.log(d[f"p_{o}"] / (1 - d[f"p_{o}"]))
    tr = inr(d.race_date, f["train"]); te = inr(d.race_date, f["test"])
    return d, B, tr, te
def ll(y, p):
    p = np.clip(p, 1e-6, 1 - 1e-6); return -(y * np.log(p) + (1 - y) * np.log(1 - p))
def boot_day(vals, days, rng, reps=1000):
    s = pd.DataFrame({"d": np.asarray(vals, float), "k": np.asarray(days)}).dropna().groupby("k").d.agg(["sum", "count"])
    idx = rng.integers(0, len(s), (reps, len(s))); v = s["sum"].values[idx].sum(1) / s["count"].values[idx].sum(1)
    return [round(float(np.percentile(v, 2.5)), 7), round(float(np.percentile(v, 97.5)), 7)]
def mci(vals, days, rng):
    v = np.asarray(vals, float); return {"v": round(float(np.nanmean(v)), 7), "ci95": boot_day(v, days, rng), "n": int(np.isfinite(v).sum())}

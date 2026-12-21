"""段2の探索の期（2020〜2023 の学習に使っていない予測）の評価: 1着・3連単の log loss の基準との差、λ、較正、買い方ごとの回収。

確認の期（2024-01-01〜）は読まない。区間は日×場を塊にした bootstrap。
  <venv>/bin/python scripts/analysis/stage1-condition-search/evaluate.py
"""
import itertools
import json
import os
import sys

import numpy as np
import pandas as pd

sys.path.insert(0, os.path.dirname(__file__))
from train_eval import CUTOFF, PERMS, trifecta_probs  # noqa: E402

OUT_DIR = os.environ.get("OUT_DIR", os.path.expanduser("~/.config/ryujin/private/ai-prediction/stage1"))
STAKE = 100
RNG = np.random.default_rng(7)
COMBOS = ["-".join(str(b + 1) for b in t) for t in PERMS]


def block_ci(values: np.ndarray, blocks: np.ndarray, stakes: np.ndarray | None = None, n=1000):
    """比（Σvalues/Σstakes）の点と、塊の bootstrap の 95% 区間"""
    stakes = np.ones_like(values) if stakes is None else stakes
    ub, inv = np.unique(blocks, return_inverse=True)
    v = np.bincount(inv, values, len(ub))
    s = np.bincount(inv, stakes, len(ub))
    idx = RNG.integers(0, len(ub), (n, len(ub)))
    boot = v[idx].sum(axis=1) / s[idx].sum(axis=1)
    return v.sum() / s.sum(), np.percentile(boot, 2.5), np.percentile(boot, 97.5)


def load():
    preds = pd.read_pickle(f"{OUT_DIR}/preds.pkl")
    races = pd.DataFrame(json.load(open(f"{OUT_DIR}/races.json")))
    races = races[pd.to_datetime(races["d"]) < CUTOFF].set_index("race_id")
    df = preds.join(races, on="race_id", how="inner")
    df = df[df["fo"].map(lambda f: f is not None and len(f) >= 3)]
    return df.reset_index(drop=True)


def bets(df: pd.DataFrame, P: np.ndarray, l2: float, l3: float):
    """1レースごとの (賭け金, 払戻) を買い方ごとに"""
    T = trifecta_probs(P, l2, l3)
    top3 = np.zeros_like(P)
    for c in range(3):
        np.add.at(top3, (np.arange(len(P))[:, None].repeat(120, 1), PERMS[None, :, c].repeat(len(P), 0)), T)
    order = np.argsort(-T, axis=1)
    res = {}
    rf = df["rf"].map(lambda x: set(x or [])).to_numpy()
    fo, pw, c3, p3, p3f = df["fo"].to_numpy(), df["pw"].to_numpy(), df["c3"].to_numpy(), df["p3"].to_numpy(), df["p3f"].to_numpy()
    top1 = P.argmax(axis=1) + 1
    win = np.array([STAKE if b in r else (pw[i] if b == fo[i][0] else 0) for i, (b, r) in enumerate(zip(top1, rf))], float)
    res["単勝 1番手"] = (np.full(len(df), STAKE, float), win, top1 != 1)
    lane1 = np.array([STAKE if 1 in r else (pw[i] if fo[i][0] == 1 else 0) for i, r in enumerate(rf)], float)
    res["基準 1号艇の単勝"] = (np.full(len(df), STAKE, float), lane1, None)
    for n in (8, 10, 12):
        pay = np.zeros(len(df))
        for i in range(len(df)):
            for k in order[i, :n]:
                combo = PERMS[k] + 1
                if any(b in rf[i] for b in combo) or pd.isna(p3[i]):
                    pay[i] += STAKE
                elif COMBOS[k] == c3[i]:
                    pay[i] += p3[i]
        res[f"3連単 上位{n}"] = (np.full(len(df), n * STAKE, float), pay, None)
    box = np.argsort(-top3, axis=1)[:, :4] + 1
    pay = np.zeros(len(df))
    for i in range(len(df)):
        b4 = set(box[i])
        for trio in [tuple(sorted(t)) for t in itertools.combinations(sorted(b4), 3)]:
            if any(b in rf[i] for b in trio) or pd.isna(p3f[i]):
                pay[i] += STAKE
            elif set(trio) == set(fo[i][:3]):
                pay[i] += p3f[i]
    res["3連複 4艇ボックス"] = (np.full(len(df), 4 * STAKE, float), pay, None)
    return res, T, top3


def main():
    df = load()
    blocks = (df["d"] + "-" + df["v"].astype(str)).to_numpy()
    Pb, Pf = np.stack(df["p_base"]), np.stack(df["p_full"])
    w = np.array([f[0] - 1 if f[0] else 0 for f in df["fo"]])
    eps = 1e-12
    print(f"races={len(df)} 年ごと={df['year'].value_counts().sort_index().to_dict()}")
    # 1着の log loss の差（改善 − 基準。負が良い）
    d1 = -np.log(Pf[np.arange(len(df)), w] + eps) + np.log(Pb[np.arange(len(df)), w] + eps)
    print("1着 log loss 差（改善−基準）", [round(x, 4) for x in block_ci(d1, blocks)])
    # λ: 2023 で 3連単の順の log loss が最小
    idx = {c: n for n, c in enumerate(COMBOS)}
    actual = np.array([idx.get("-".join(map(str, f[:3])), -1) for f in df["fo"]])
    ok = actual >= 0
    m23 = ok & (df["year"] == 2023).to_numpy()
    best = None
    for l2 in np.arange(0.5, 1.55, 0.1):
        for l3 in np.arange(0.5, 1.55, 0.1):
            T = trifecta_probs(Pf[m23], l2, l3)
            ll = -np.log(T[np.arange(m23.sum()), actual[m23]] + eps).mean()
            if best is None or ll < best[0]:
                best = (ll, round(l2, 1), round(l3, 1))
    T1 = trifecta_probs(Pf[m23], 1, 1)
    print(f"λ（2023）: λ2={best[1]} λ3={best[2]} 3連単 log loss {best[0]:.4f}（λ=1 は {-np.log(T1[np.arange(m23.sum()), actual[m23]] + eps).mean():.4f}）")
    l2, l3 = best[1], best[2]
    for name, P in (("基準", Pb), ("改善", Pf)):
        T = trifecta_probs(P[ok], l2, l3)
        print(f"3連単 log loss {name}: {-np.log(T[np.arange(ok.sum()), actual[ok]] + eps).mean():.4f}")
    Tb, Tf = trifecta_probs(Pb[ok], l2, l3), trifecta_probs(Pf[ok], l2, l3)
    d3 = -np.log(Tf[np.arange(ok.sum()), actual[ok]] + eps) + np.log(Tb[np.arange(ok.sum()), actual[ok]] + eps)
    print("3連単 log loss 差（改善−基準）", [round(x, 4) for x in block_ci(d3, blocks[ok])])
    # 較正（改善、1着の確率の10分位）
    flat_p, flat_y = Pf.ravel(), (np.arange(6)[None, :] == w[:, None]).ravel()
    q = pd.qcut(flat_p, 10, duplicates="drop")
    print("較正", pd.DataFrame({"p": flat_p, "y": flat_y}).groupby(q, observed=True).mean().round(3).to_dict("records"))
    # 買い方ごとの回収（2020〜2023 を合わせて、と年ごと）
    for name, P in (("基準", Pb), ("改善", Pf)):
        res, _, _ = bets(df, P, l2, l3)
        for k, (st, pay, sub) in res.items():
            if name == "基準" and k == "基準 1号艇の単勝":
                continue
            roi, lo, hi = block_ci(pay, blocks, st)
            hit = (pay > 0).mean()
            trig = ((pay > 0) & (pay < st)).sum()
            years = {y: round(pay[df["year"] == y].sum() / st[df["year"] == y].sum() * 100, 1) for y in (2020, 2021, 2022, 2023)}
            extra = ""
            if sub is not None:
                extra = f" 1号艇以外 {sub.mean() * 100:.1f}%、その部分の回収 {pay[sub].sum() / st[sub].sum() * 100:.1f}%"
            print(f"{name} {k}: 回収 {roi * 100:.1f}［{lo * 100:.1f}, {hi * 100:.1f}］ 払戻あり {hit * 100:.1f}% トリガミ {trig / max((pay > 0).sum(), 1) * 100:.1f}%（当たりの中）・{trig / len(pay) * 100:.1f}%（全体） 年ごと {years}{extra}")


if __name__ == "__main__":
    main()

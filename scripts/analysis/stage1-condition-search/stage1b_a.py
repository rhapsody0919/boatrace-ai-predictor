"""段1b 手法 A（セルの格子）の選びの段。2019〜2022 だけを読む（2023 は読まない）。

要約（1つ、または2つの組）× 買い目 19 本。経験ベイズの縮め・BH・半分の幅の条件・年ごとの回収で、2023 へ送る上位5本を選ぶ。
  <venv>/bin/python scripts/analysis/stage1-condition-search/stage1b_a.py
出力: RES_DIR/a_cells.csv（全セル）・a_select.json（見たセル数・BH・送る5本）
"""
import itertools
import json
import os
import sys

import numpy as np
import pandas as pd
from scipy.stats import norm

sys.path.insert(0, os.path.dirname(__file__))
from stage1b_common import *  # noqa: E402,F401,F403
from stage1b_common import PAIR_KEYS, RES_DIR, build_bets, half_width, load_table, make_summaries  # noqa: E402

NMIN = 1000


def cell_table(ret, k, valid, block, nb, codes, ncell):
    """セルごとの n・点・塊の SE。codes は -1 を含む整数"""
    m = (codes >= 0) & valid
    c, r, b = codes[m], ret[m], block[m]
    n = np.bincount(c, minlength=ncell).astype(float)
    sr = np.bincount(c, r, ncell)
    roi = np.where(n > 0, sr / (k * np.maximum(n, 1)), np.nan)
    key = c * nb + b
    rb = np.bincount(key, r, ncell * nb).reshape(ncell, nb)
    nbk = np.bincount(key, minlength=ncell * nb).reshape(ncell, nb)
    dev = rb - (roi[:, None] * k) * nbk
    se = np.sqrt((dev ** 2).sum(1)) / (k * np.maximum(n, 1))
    return n, roi, se


def main():
    os.makedirs(RES_DIR, exist_ok=True)
    T = load_table(sel_only=True)
    N = len(T)
    S, cuts = make_summaries(T)
    bets = build_bets(T)
    nb = int(T["block"].max()) + 1
    block = T["block"].to_numpy()
    year = T["year"].to_numpy()
    # セルの定義（要約の組）
    combos = [(k,) for k in S] + list(itertools.combinations(PAIR_KEYS, 2))
    rows = []
    cell_defs = {}
    for ks in combos:
        if len(ks) == 1:
            codes, labels = S[ks[0]]
            codes = codes.astype(int)
            ncell = len(labels)
            names = labels
        else:
            (ca, la), (cb, lb) = S[ks[0]], S[ks[1]]
            codes = np.where((ca >= 0) & (cb >= 0), ca * len(lb) + cb, -1).astype(int)
            ncell = len(la) * len(lb)
            names = [f"{x}|{y}" for x in la for y in lb]
        for bet, (ret, k, valid) in bets.items():
            n, roi, se = cell_table(ret, k, valid, block, nb, codes, ncell)
            for ci in range(ncell):
                if n[ci] >= NMIN:
                    rows.append((" × ".join(ks), names[ci], bet, int(n[ci]), roi[ci], se[ci], k))
        cell_defs[" × ".join(ks)] = (ks, codes, names)
    df = pd.DataFrame(rows, columns=["summary", "level", "bet", "n", "roi", "se", "k"])
    n_seen = len(df)
    n_grid = sum((len(S[ks[0]][1]) if len(ks) == 1 else len(S[ks[0]][1]) * len(S[ks[1]][1])) for ks in combos) * len(bets)
    print(f"セル×買い目の格子 {n_grid}、n≥{NMIN} で測った {n_seen}")
    # 経験ベイズ（買い目ごと）
    base = {b: v[0][v[2]].sum() / (v[1] * v[2].sum()) for b, v in bets.items()}
    sh = np.zeros(len(df))
    tau2s = {}
    for b, g in df.groupby("bet"):
        tau2 = max(float(np.var(g["roi"]) - np.mean(g["se"] ** 2)), 1.0)
        tau2s[b] = tau2
        w = tau2 / (tau2 + g["se"] ** 2)
        sh[g.index] = base[b] + (g["roi"] - base[b]) * w
    df["shrunk"] = sh
    df["base"] = df["bet"].map(base)
    df["z"] = (df["roi"] - 100) / df["se"]
    df["p"] = 1 - norm.cdf(df["z"])
    # BH
    order = np.argsort(df["p"].to_numpy())
    thr = 0.10 * (np.arange(1, n_seen + 1)) / n_seen
    passed = df["p"].to_numpy()[order] <= thr
    n_bh = int(np.max(np.where(passed)[0]) + 1) if passed.any() else 0
    df["bh"] = False
    if n_bh:
        df.loc[df.index[order[:n_bh]], "bh"] = True
    hw = np.array([half_width(r.se, r.n, N)[0] for r in df.itertuples()])
    df["hw"] = hw
    df["eligible"] = (df["roi"] >= 100) & (df["hw"] <= 8.0)
    df.to_csv(f"{RES_DIR}/a_cells.csv", index=False)
    print(f"BH(q=0.10)を通った {n_bh}。点≥100 {int((df['roi']>=100).sum())}。点≥100 かつ半分の幅≤8pt {int(df['eligible'].sum())}")
    # 候補: 縮めの高い順、年ごと、言い換えの除外
    cands = []
    chosen_masks = []
    cand_pool = df[df["eligible"]].sort_values("shrunk", ascending=False).head(400)
    for r in cand_pool.itertuples():
        ks, codes, names = cell_defs[r.summary]
        mask = codes == names.index(r.level)
        ret, k, valid = bets[r.bet]
        mask = mask & valid
        yr = {int(y): float(ret[mask & (year == y)].sum() / (k * (mask & (year == y)).sum())) for y in (2019, 2020, 2021, 2022)}
        if not all(yr[y] >= 95 for y in (2020, 2021, 2022)):
            continue
        dup = False
        for bet2, m2 in chosen_masks:
            if bet2 == r.bet and (mask & m2).sum() / max((mask | m2).sum(), 1) >= 0.5:
                dup = True
                break
        if dup:
            continue
        chosen_masks.append((r.bet, mask))
        cands.append({"summary": r.summary, "level": r.level, "bet": r.bet, "n": r.n, "roi": round(r.roi, 2), "se": round(r.se, 2), "shrunk": round(r.shrunk, 2),
                      "hw": round(r.hw, 2), "p": r.p, "bh": bool(r.bh), "by_year": {y: round(v, 1) for y, v in yr.items()}})
        if len(cands) >= 5:
            break
    top_any = df.sort_values("shrunk", ascending=False).head(15)[["summary", "level", "bet", "n", "roi", "se", "shrunk", "hw", "bh"]].round(2).to_dict("records")
    json.dump({"grid": n_grid, "seen": n_seen, "bh_passed": n_bh, "n_roi_ge100": int((df["roi"] >= 100).sum()), "n_eligible": int(df["eligible"].sum()),
               "cuts": cuts, "tau2": tau2s, "candidates": cands, "top15_by_shrunk_any": top_any}, open(f"{RES_DIR}/a_select.json", "w"), ensure_ascii=False, indent=1, default=float)
    print(json.dumps(cands, ensure_ascii=False, indent=1, default=float))


if __name__ == "__main__":
    main()

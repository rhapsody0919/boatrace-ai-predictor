"""女子戦で M の見込みがずれていないかを平均より細かく見る（記述だけ。確認の期は使わない。オーナー 12/8）。

本体の期（2025-12-03〜2026-12-05）で女子戦と女子戦でないレースを並べる:
1. 艇ごとの1着・3着内の予測と実際
2. 1号艇の1着、5号艇・6号艇の3着内を見込みの5分位に分けた予測と実際
3. 1着・3連単の log loss の水準
4. 女子戦の中の5号艇・6号艇アラート（線と帯の境目は remeasure-m.json の 2023 の値）の帯の実績
5. 較正し直し（温度と艇の切片、joshi_model.py の A と同じ形）を 2023 の女子戦だけで当てたものと、2023 の全レースで当てたものを、
   本体の期の女子戦の1着の log loss で M と比べる。女子戦だけの較正が全レースの較正より良ければ、女子戦に固有のずれがある
入力: m-preds-explore.pkl（2023）・more-preds-main.pkl・features-all.pkl・remeasure-m.json。出力: 標準出力と OUT_DIR/joshi-m.json
  <venv>/bin/python scripts/analysis/stage1-condition-search/joshi_m.py
"""
import json
import os
import sys

import numpy as np
import pandas as pd
from scipy.optimize import minimize

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from hitrate import boot  # noqa: E402
from register import LAMBDA  # noqa: E402
from remeasure_m import OUT_DIR, valid_races  # noqa: E402
from rookie_top3 import top3_prob  # noqa: E402
from train_eval import PERMS, race_matrix, trifecta_probs  # noqa: E402


def frame(preds: pd.DataFrame, feat: pd.DataFrame) -> dict:
    t = preds[preds["race_id"].isin(valid_races(preds))]
    P = race_matrix(t, "p_M")
    ids = t.pivot(index="race_id", columns="boat", values="p_M").index
    pos = t.pivot(index="race_id", columns="boat", values="pos").reindex(index=ids, columns=range(1, 7)).to_numpy()
    meta = feat.groupby("race_id")[["fg", "v", "d"]].first().reindex(ids)
    T = trifecta_probs(P, *LAMBDA)
    order = np.argsort(pos, axis=1)[:, :3]
    k = np.array([np.where((PERMS == o).all(1))[0][0] for o in map(tuple, order)])
    return dict(ids=ids, P=P, pos=pos, P3=top3_prob(T), ll1=-np.log(np.clip(P[np.arange(len(P)), pos.argmin(1)], 1e-9, 1)),
                ll3=-np.log(np.clip(T[np.arange(len(T)), k], 1e-12, 1)), fem=(meta["fg"] == "female").to_numpy(),
                block=(meta["d"].astype(str) + "_" + meta["v"].astype(str)).to_numpy())


def fit_recal(P, W):
    LP, r = np.log(np.clip(P, 1e-9, 1)), np.arange(len(W))

    def soft(th, lp):
        s = th[0] * lp + np.r_[0, th[1:]]
        e = np.exp(s - s.max(1, keepdims=True))
        return e / e.sum(1, keepdims=True)
    th = minimize(lambda th: -np.log(soft(th, LP)[r, W] + 1e-12).mean(), np.r_[1.0, np.zeros(5)], method="BFGS").x
    return lambda Q: soft(th, np.log(np.clip(Q, 1e-9, 1))), th


def quint(p, y):
    e = np.quantile(p, [.2, .4, .6, .8])
    g = np.digitize(p, e)
    return [dict(n=int((g == i).sum()), pred=float(p[g == i].mean()), actual=float(y[g == i].mean())) for i in range(5)]


def main():
    feat = pd.read_pickle(f"{OUT_DIR}/features-all.pkl")
    mn = frame(pd.read_pickle(f"{OUT_DIR}/more-preds-main.pkl"), feat)
    ex = pd.read_pickle(f"{OUT_DIR}/m-preds-explore.pkl")
    tu = frame(ex[ex["d"] >= "2023-01-01"], feat)
    rm = json.load(open(f"{OUT_DIR}/remeasure-m.json"))
    out = {}
    for name, m in (("女子戦", mn["fem"]), ("女子戦でない", ~mn["fem"])):
        P, pos, P3 = mn["P"][m], mn["pos"][m], mn["P3"][m]
        r = dict(races=int(m.sum()), ll1=float(mn["ll1"][m].mean()), ll3=float(mn["ll3"][m].mean()),
                 win=[[float(P[:, b].mean()), float((pos[:, b] == 1).mean())] for b in range(6)],
                 top3=[[float(P3[:, b].mean()), float((pos[:, b] <= 3).mean())] for b in range(6)],
                 b1_win_q=quint(P[:, 0], pos[:, 0] == 1), b5_top3_q=quint(P3[:, 4], pos[:, 4] <= 3), b6_top3_q=quint(P3[:, 5], pos[:, 5] <= 3))
        al = {}
        for b in (5, 6):
            p, y = P3[:, b - 1], pos[:, b - 1] <= 3
            a = p >= rm["line"][str(b)]
            g = np.digitize(p[a], rm["band_edges_2023"][str(b)])
            al[b] = dict(alerts=int(a.sum()), actual=float(y[a].mean()), bands=[[int((g == k).sum()), float(y[a][g == k].mean())] for k in range(3)])
        r["alerts"] = al
        out[name] = r
        print(f"\n== {name} {r['races']}R｜1着 log loss {r['ll1']:.4f}・3連単 {r['ll3']:.4f}")
        print(" 1着 予測/実際: " + "　".join(f"{b + 1}号艇 {x[0]:.3f}/{x[1]:.3f}" for b, x in enumerate(r["win"])))
        print(" 3着内 予測/実際: " + "　".join(f"{b + 1}号艇 {x[0]:.3f}/{x[1]:.3f}" for b, x in enumerate(r["top3"])))
        for k, lab in (("b1_win_q", "1号艇の1着"), ("b5_top3_q", "5号艇の3着内"), ("b6_top3_q", "6号艇の3着内")):
            print(f" {lab} 5分位: " + "　".join(f"{q['pred']:.3f}/{q['actual']:.3f}" for q in r[k]))
        for b in (5, 6):
            x = al[b]
            print(f" {b}号艇アラート {x['alerts']}R 実際 {x['actual']:.1%}｜帯 " + "・".join(f"{n}R {v:.1%}" for n, v in x["bands"]))
    # 5. 較正し直し（2023 で当てる。本体の期の女子戦で比べる）
    Wt = tu["pos"].argmin(1)
    f_fem, th_fem = fit_recal(tu["P"][tu["fem"]], Wt[tu["fem"]])
    f_all, th_all = fit_recal(tu["P"], Wt)
    m = mn["fem"]
    P, W, blk = mn["P"][m], mn["pos"][m].argmin(1), mn["block"][m]
    base = -np.log(np.clip(P[np.arange(len(W)), W], 1e-9, 1))
    res = {"2023の女子戦": int(tu["fem"].sum()), "theta_fem": th_fem.tolist(), "theta_all": th_all.tolist()}
    for lab, f in (("女子戦だけで較正", f_fem), ("全レースで較正", f_all)):
        d = -np.log(np.clip(f(P)[np.arange(len(W)), W], 1e-9, 1)) - base
        lo, hi = boot(lambda i: d[i].mean(), blk)
        res[lab] = dict(diff=float(d.mean()), ci=[float(lo), float(hi)])
        print(f" 本体の期の女子戦 1着 log loss {lab} − M: {d.mean():+.4f}［{lo:+.4f}, {hi:+.4f}］")
    d = -np.log(np.clip(f_fem(P)[np.arange(len(W)), W], 1e-9, 1)) + np.log(np.clip(f_all(P)[np.arange(len(W)), W], 1e-9, 1))
    lo, hi = boot(lambda i: d[i].mean(), blk)
    res["女子戦だけ − 全レース"] = dict(diff=float(d.mean()), ci=[float(lo), float(hi)])
    print(f" 女子戦だけの較正 − 全レースの較正: {d.mean():+.4f}［{lo:+.4f}, {hi:+.4f}］（2023 の女子戦 {tu['fem'].sum()}R で当てた）")
    out["recal"] = res
    json.dump(out, open(f"{OUT_DIR}/joshi-m.json", "w"), ensure_ascii=False, indent=1)


if __name__ == "__main__":
    main()

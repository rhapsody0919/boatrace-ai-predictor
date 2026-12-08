"""市場のオッズ × 登録のモデルの混ぜ（9/16〜）: 前半の日で重みを決め、後半の日で log loss と回収を記述で測る（確認の K に数えない）。

3連単の確率を p ∝ Q^a × T^b（Q は締切5分前のオッズの逆数を正規化、T はモデルの Henery・Stern）で作る。
比べ: 市場だけ（a=1, b=0）・市場の傾きだけ（b=0 で a を学ぶ＝人気薄の過大買いの補正）・混ぜ（a, b を学ぶ）。
配分と選びは5分前のオッズ、払戻は締切時のオッズ（evaluate_odds.py と同じ）。
  <venv>/bin/python scripts/analysis/stage1-condition-search/evaluate_blend.py 2026-09-16 2026-12-05
"""
import os
import sys

import numpy as np
from scipy.optimize import minimize

sys.path.insert(0, os.path.dirname(__file__))
from evaluate import block_ci  # noqa: E402
from evaluate_odds import TRI, equal_payout, load, odds_vec  # noqa: E402
from register import LAMBDA  # noqa: E402
from train_eval import PERMS, trifecta_probs  # noqa: E402


def pool(params, LQ, LT):
    a, b = params
    z = a * LQ + b * LT
    z = z - z.max(1, keepdims=True)
    e = np.exp(z)
    return e / e.sum(1, keepdims=True)


def nll(params, LQ, LT, win):
    p = pool(params, LQ, LT)
    return -np.log(p[np.arange(len(win)), win] + 1e-12).mean()


def main(a, b):
    df = load(a, b)
    T = trifecta_probs(np.stack(df["p_full"]), *LAMBDA)
    O5 = np.stack([odds_vec(x, TRI, "-") for x in df["t5"]])
    OF = np.stack([odds_vec(x, TRI, "-") for x in df["tf"]])
    ok = ~np.isnan(O5).any(1)
    df, T, O5, OF = df[ok], T[ok], O5[ok], OF[ok]
    win = np.array([TRI.index("-".join(map(str, f[:3]))) for f in df["fo"]])
    refund = df["rf"].map(lambda x: set(x or [])).to_numpy()
    p3 = df["p3"].to_numpy(float)
    d = df["d"].to_numpy()
    blocks = (df["d"] + "-" + df["v"].astype(str)).to_numpy()
    Q = 1 / O5
    Q = Q / Q.sum(1, keepdims=True)
    LQ, LT = np.log(Q), np.log(T + 1e-12)
    cut = np.sort(np.unique(d))[len(np.unique(d)) // 2]
    fit, te = d < cut, d >= cut
    print(f"前半 {d[fit].min()}〜{d[fit].max()} {fit.sum()}R ／ 後半 {d[te].min()}〜{d[te].max()} {te.sum()}R")

    fits = {"市場だけ": (1.0, 0.0)}
    r = minimize(lambda x: nll((x[0], 0.0), LQ[fit], LT[fit], win[fit]), [1.0], method="Nelder-Mead")
    fits["市場の傾きだけ"] = (r.x[0], 0.0)
    r = minimize(lambda x: nll(x, LQ[fit], LT[fit], win[fit]), [1.0, 0.0], method="Nelder-Mead")
    fits["混ぜ"] = tuple(r.x)
    fits["モデルだけ"] = (0.0, 1.0)
    base = -np.log(Q[te][np.arange(te.sum()), win[te]] + 1e-12)
    probs = {}
    for k, prm in fits.items():
        p = pool(prm, LQ, LT)
        probs[k] = p
        ll = -np.log(p[te][np.arange(te.sum()), win[te]] + 1e-12)
        ci = block_ci(ll - base, blocks[te])
        print(f"{k} a={prm[0]:.3f} b={prm[1]:.3f} 後半 log loss {ll.mean():.4f} 市場との差 {ci[0]:+.4f}［{ci[1]:+.4f}, {ci[2]:+.4f}］")

    def pay(i, ks, stakes):
        out = 0.0
        for k, s in zip(ks, stakes):
            if any(x + 1 in refund[i] for x in PERMS[k]):
                out += s
            elif k == win[i]:
                o = OF[i, k] if not np.isnan(OF[i, k]) else p3[i] / 100
                out += s * o
        return out

    idx = np.where(te)[0]
    n = len(df)
    for name in ("市場の傾きだけ", "混ぜ"):
        P = probs[name]
        res = {}
        for t in (1.0, 1.1, 1.2, 1.5):
            st, py = np.zeros(n), np.zeros(n)
            for i in idx:
                ks = np.where(P[i] * O5[i] > t)[0]
                if len(ks):
                    st[i], py[i] = 100 * len(ks), pay(i, ks, np.full(len(ks), 100.0))
            res[f"確率×オッズ>{t} 各100円"] = (st, py)
        st, py = np.zeros(n), np.zeros(n)
        for i in idx:
            ks = np.argsort(-P[i])[:10]
            if P[i, ks].sum() / (1 / O5[i, ks]).sum() > 1:
                s = equal_payout(3000, O5[i, ks])
                st[i], py[i] = s.sum(), pay(i, ks, s)
        res["上位10 均等払戻・期待>1だけ"] = (st, py)
        for k, (st, py) in res.items():
            m = st > 0
            if not m.any():
                print(f"{name} {k}: 買うレースなし")
                continue
            roi, lo, hi = block_ci(py[m], blocks[m], st[m])
            print(f"{name} {k}: {m.sum()}R {int(st[m].sum() / 100)}点 回収 {roi * 100:.1f}［{lo * 100:.1f}, {hi * 100:.1f}］")


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])

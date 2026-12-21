"""画面に「出やすい並び（3連単の見込みの上位の組と%）」を出してよいか: 1着が決まる前の全体の見込み（3連単120組・3着内）が合っているかを確かめる（1回だけ回す）。

(i) M2＋Henery–Stern と (iv) 2着を1着の艇ごとの経験の比で直した形の、上位1・3・5組の較正・3着内（艇番ごと10分位）の較正・3連単 log loss の差。
  <venv>/bin/python scripts/analysis/stage1-condition-search/marks_joint.py
入力: stage1/m2 の m-preds-explore.pkl・more-preds-main.pkl（p_M＝M2）・features-all.pkl（marks_run.py と同じ土台と比の作り方）
出力: 標準出力と marks/joint.txt（数は repo に入れない）
"""
import os
import sys

import numpy as np
import pandas as pd

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import marks_run as mr  # noqa: E402
from register import LAMBDA  # noqa: E402
from train_eval import PERMS  # noqa: E402

L2, L3 = LAMBDA
I, J, K = PERMS[:, 0], PERMS[:, 1], PERMS[:, 2]
IDX = np.zeros((6, 6, 6), int)
IDX[I, J, K] = np.arange(120)
LOG = []


def say(s=""):
    print(s, flush=True)
    LOG.append(s)


def joint_i(P):
    """(R,6) → (R,120)。1着は M2、2着・3着は Henery–Stern"""
    q2, q3 = P ** L2, P ** L3
    s2 = q2.sum(1, keepdims=True) - q2[:, I]
    s3 = q3.sum(1, keepdims=True) - q3[:, I] - q3[:, J]
    return P[:, I] * q2[:, J] / s2 * q3[:, K] / s3


def joint_iv(P, ratio):
    """2着の確率に ratio[w, j] を掛けて w ごとに正規化。3着は (i) と同じ形（1着・2着を除いて割る）"""
    q2, q3 = P ** L2, P ** L3
    num = q2[:, None, :] * ratio[None, :, :]  # (R,w,j)
    num[:, np.arange(6), np.arange(6)] = 0
    Q2 = num / num.sum(2, keepdims=True)
    s3 = q3.sum(1, keepdims=True) - q3[:, I] - q3[:, J]
    return P[:, I] * Q2[:, I, J] * q3[:, K] / s3


def top3(Pj):
    """(R,120) → (R,6) 艇ごとの3着内の確率"""
    out = np.zeros((len(Pj), 6))
    for pos in (I, J, K):
        for b in range(6):
            out[:, b] += Pj[:, pos == b].sum(1)
    return out


def topk_calib(Pj, act, blk, nb, label):
    say(f"\n-- {label}: 各レースの見込み上位k組の予測の和と、その中に実際の組が来た割合")
    order = np.argsort(-Pj, axis=1, kind="stable")
    res = {}
    for k in (1, 3, 5):
        top = order[:, :k]
        pred = np.take_along_axis(Pj, top, 1).sum(1)
        hit = (top == act[:, None]).any(1).astype(float)
        d = pred - hit
        ci = mr.bci(d, blk, nb)
        say(f"  上位{k}組 全体: 予測 {pred.mean() * 100:.2f}%  実際 {hit.mean() * 100:.2f}%  差(予測-実際) {d.mean() * 100:+.2f}pt [{ci[0] * 100:+.2f}, {ci[1] * 100:+.2f}]")
        e = np.quantile(pred, np.linspace(0, 1, 6)[1:-1])
        g = np.digitize(pred, e)
        for b in range(5):
            m = g == b
            cb = mr.bci_sel(d[m], blk, nb, m)
            say(f"     帯{b + 1} n={int(m.sum()):5d}  予測 {pred[m].mean() * 100:5.2f}%  実際 {hit[m].mean() * 100:5.2f}%  差 {d[m].mean() * 100:+.2f}pt [{cb[0] * 100:+.2f}, {cb[1] * 100:+.2f}]")
        res[k] = (pred, hit)
    return res


def in3_calib(P3, y3, blk, nb, label):
    say(f"\n-- {label}: 3着内の見込みの較正（艇番ごと、見込みの10分位。差=予測-実際 pt [95%]）")
    worst = 0.0
    for b in range(6):
        p, y = P3[:, b], y3[:, b]
        e = np.quantile(p, np.linspace(0, 1, 11)[1:-1])
        g = np.digitize(p, e)
        d = p - y
        cells = []
        for q in range(10):
            m = g == q
            c = mr.bci_sel(d[m], blk, nb, m)
            cells.append(f"{p[m].mean() * 100:5.1f}/{y[m].mean() * 100:5.1f} {d[m].mean() * 100:+5.2f}[{c[0] * 100:+5.2f},{c[1] * 100:+5.2f}]")
            worst = max(worst, abs(d[m].mean()) * 100)
        ci = mr.bci(d, blk, nb)
        say(f"  {b + 1}号艇 全体 予測 {p.mean() * 100:.2f}% 実際 {y.mean() * 100:.2f}% 差 {d.mean() * 100:+.2f}pt [{ci[0] * 100:+.2f},{ci[1] * 100:+.2f}]")
        for q in range(10):
            say(f"     {q + 1:2d}分位 予測/実際 {cells[q]}")
    say(f"  10分位の差の絶対値の最大: {worst:.2f}pt")


def main():
    b = mr.load_base()
    ok = b["ok"]
    ex = pd.read_pickle(f"{mr.M2}/m-preds-explore.pkl")
    mn = pd.read_pickle(f"{mr.M2}/more-preds-main.pkl")
    idx = {r: i for i, r in enumerate(b["ids"])}

    def m2_part(t):
        piv = t.pivot(index="race_id", columns="boat", values="p_M").reindex(columns=range(1, 7)).dropna()
        rows = np.array([idx.get(r, -1) for r in piv.index])
        keep = rows >= 0
        keep[keep] = ok[rows[keep]]
        P = piv.to_numpy()[keep]
        return rows[keep], P / P.sum(1, keepdims=True)

    def build(parts):
        rows = np.concatenate([p[0] for p in parts])
        s = {k: v[rows] for k, v in b.items()}
        s["P"] = np.concatenate([p[1] for p in parts])
        s["blk"], s["nb"] = mr.blocks_of(s["ids"])
        return s

    yrs = [m2_part(ex[(ex["d"] >= f"{y}-01-01") & (ex["d"] < f"{y + 1}-01-01")]) for y in (2020, 2021, 2022, 2023)]
    L = build(yrs)
    M = build([m2_part(mn)])
    ratio = mr.ratio_table(L["P"], L["W"], L["S2"])  # marks_run が本体の期の確かめで使った物（学びは2020〜2023の期の外の予測）
    W, S2, S3, blk, nb = M["W"], M["S2"], M["S3"], M["blk"], M["nb"]
    assert M["d"].min() >= mr.MAIN_FROM.to_datetime64()
    say(f"本体の期 {pd.Timestamp(M['d'].min()).date()}〜{pd.Timestamp(M['d'].max()).date()}: {len(W)}R（6艇そろい・1〜3着が一意・返還なし）。比の学び: 2020〜2023 の期の外の予測 {len(L['W'])}R")
    act = IDX[W, S2, S3]
    Pi, Piv = joint_i(M["P"]), joint_iv(M["P"], ratio)
    say(f"確率の和（0〜1の確認）: (i) {Pi.sum(1).min():.6f}〜{Pi.sum(1).max():.6f}  (iv) {Piv.sum(1).min():.6f}〜{Piv.sum(1).max():.6f}")
    y3 = np.eye(6)[S2] + np.eye(6)[S3] + np.eye(6)[W]
    say("較正の見方: 差=予測-実際。画面に出す目安は3pt以内（根拠なし）")
    for lab, Pj in (("(i) M2+HS", Pi), ("(iv) 1着M2・2着は比で直す・3着は(i)の形", Piv)):
        topk_calib(Pj, act, blk, nb, lab)
        in3_calib(top3(Pj), y3, blk, nb, lab)
    ll_i, ll_iv = -np.log(np.clip(Pi[np.arange(len(act)), act], 1e-12, 1)), -np.log(np.clip(Piv[np.arange(len(act)), act], 1e-12, 1))
    d = ll_iv - ll_i
    say(f"\n3連単 log loss（1レース平均）: (i) {ll_i.mean():.4f}  (iv) {ll_iv.mean():.4f}  差 (iv)-(i) {mr.fmt(d.mean(), mr.bci(d, blk, nb))}（負なら (iv) が良い）")
    chg = (np.argmax(Pi, 1) != np.argmax(Piv, 1)).mean() * 100
    say(f"見込み1位の組が (i) と (iv) で違うレース {chg:.1f}%")
    open(f"{mr.OUT}/joint.txt", "w").write("\n".join(LOG) + "\n")


if __name__ == "__main__":
    main()

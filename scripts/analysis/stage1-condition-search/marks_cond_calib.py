"""条件つきの2着 P(2着=j|1着=w)・3着 P(3着=k|w,j) の較正（isotonic・段ごとの温度）で、画面の木の%と120組の%を出してよいか（1回だけ回す）。

守る物: 候補（base・a=2着の isotonic・b=2着と3着の isotonic・c=2着と3着の段ごとの温度）は 2020〜2022 で当てて 2023 の3連単 log loss で1つ選び、本体の期（2025-12〜）は選んだ1つを 2020〜2023 で当て直して1回だけ測る。1着は M2 のまま。
  ~/.config/ryujin/private/ai-prediction/stage1/venv/bin/python scripts/analysis/stage1-condition-search/marks_cond_calib.py
入力: stage1/m2 の m-preds-explore.pkl・more-preds-main.pkl・features-all.pkl（marks_joint_calib.py と同じ土台。(iv) の比は2020〜の期の外の予測の学び、学びの期と同じ期で作る）
出力: 標準出力と marks/cond-calib.txt（数は repo に入れない）
"""
import os
import sys
import types

import numpy as np
import pandas as pd
from scipy.optimize import minimize_scalar
from sklearn.isotonic import IsotonicRegression

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
# marks_joint_calib.py と同じ: verify_m_calib の連鎖は使わないので空で差す
_stub = types.ModuleType("verify_m_calib")
_stub.cat = _stub.fit_all = _stub.frame = None
sys.modules.setdefault("verify_m_calib", _stub)
import marks_joint as mj  # noqa: E402
import marks_run as mr  # noqa: E402

say, I, J, K, IDX = mj.say, mj.I, mj.J, mj.K, mj.IDX
L2, L3 = mj.L2, mj.L3
EPS = 1e-6
EYE = np.eye(6, dtype=bool)


# ---------------------------------------------------------------- 確率の組み立て
def q2_all(P, ratio):
    """(R,6) → (R,w,j) 2着の条件つき確率（(iv) の形。w ごとに残り5艇で和が1）"""
    num = (P ** L2)[:, None, :] * ratio[None, :, :]
    num[:, EYE] = 0
    return num / num.sum(2, keepdims=True)


def q3_pair(P, w, j):
    """w（1着）・j（2着）が (R,) で与えられたときの 3着の条件つき確率 (R,6)（HS: 1着・2着を除いて割る。w,j の列は0）"""
    q3 = P ** L3
    n = np.arange(len(P))
    q3 = q3.copy()
    q3[n, w] = 0
    q3[n, j] = 0
    return q3 / q3.sum(1, keepdims=True)


def rows_actual(s, ratio):
    """実際の1着 W の条件つきの2着の行 (R,6) と、実際の (W,S2) の条件つきの3着の行 (R,6)"""
    n = np.arange(len(s["W"]))
    return q2_all(s["P"], ratio)[n, s["W"]], q3_pair(s["P"], s["W"], s["S2"])


# ---------------------------------------------------------------- 較正（要素ごとの関数 f を当ててから残りで割り直す）
def renorm(x, mask):
    x = np.where(mask, x, 0.0)
    return x / x.sum(-1, keepdims=True)


def iso_f(x, y):
    iso = IsotonicRegression(out_of_bounds="clip", y_min=EPS, y_max=1 - EPS).fit(x, y)
    return lambda a: iso.predict(np.ravel(a)).reshape(np.shape(a))


def pow_f(t):
    return lambda a: np.asarray(a) ** t


def nll_pow(t, X, mask, a):
    c = renorm(X ** t, mask)
    return -np.log(np.clip(c[np.arange(len(a)), a], 1e-12, 1)).mean()


def fit_stage(kind, X, S, W, ex):
    """X (R,6) 条件つき確率の行、S 実際の位置、ex 除く列（W か W,S2）。kind: iso か temp。返り値は要素ごとの関数 f"""
    n = np.arange(len(X))
    mask = np.ones(X.shape, bool)
    for e in ex:
        mask[n, e] = False
    if kind == "iso":
        y = np.zeros(X.shape)
        y[n, S] = 1
        return iso_f(X[mask], y[mask])
    r = minimize_scalar(lambda t: nll_pow(t, X, mask, S), bounds=(0.3, 3.0), method="bounded")
    return pow_f(float(r.x))


def cal_rows(f, X, ex):
    mask = np.ones(X.shape, bool)
    for e in ex:
        mask[np.arange(len(X)), e] = False
    return renorm(f(X), mask) if f is not None else X


KINDS = {"base": (None, None), "a": ("iso", None), "b": ("iso", "iso"), "c": ("temp", "temp")}


def fit_cand(kind, s, ratio):
    k2, k3 = KINDS[kind]
    X2, X3 = rows_actual(s, ratio)
    f2 = fit_stage(k2, X2, s["S2"], s["W"], (s["W"],)) if k2 else None
    f3 = fit_stage(k3, X3, s["S3"], s["W"], (s["W"], s["S2"])) if k3 else None
    return f2, f3


def ll_actual(s, ratio, f2, f3):
    """実際の3連単の -log P（1着は M2 のまま）"""
    n = np.arange(len(s["W"]))
    X2, X3 = rows_actual(s, ratio)
    c2 = cal_rows(f2, X2, (s["W"],))
    c3 = cal_rows(f3, X3, (s["W"], s["S2"]))
    p = s["P"][n, s["W"]] * c2[n, s["S2"]] * c3[n, s["S3"]]
    return -np.log(np.clip(p, 1e-12, 1))


def full_cal(s, ratio, f2, f3):
    """本体の期の全レースで、120組の確率と、校正後の (R,6,6) 2着・(R,6,6,6) 3着の条件つき確率"""
    P = s["P"]
    R = len(P)
    Q2 = q2_all(P, ratio)
    mask2 = ~EYE[None].repeat(R, 0)
    Q2c = renorm(f2(Q2), mask2) if f2 is not None else Q2
    Q3 = np.zeros((R, 6, 6, 6))
    for w in range(6):
        for j in range(6):
            if w != j:
                Q3[:, w, j] = q3_pair(P, np.full(R, w), np.full(R, j))
    Q3c = Q3
    if f3 is not None:
        m3 = Q3 > 0
        Q3c = np.where(m3, f3(Q3), 0.0)
        Q3c = Q3c / np.where(m3.any(3, keepdims=True), Q3c.sum(3, keepdims=True), 1.0)
    Pj = P[:, I] * Q2c[:, I, J] * Q3c[:, I, J, K]
    return Pj, Q2c, Q3c


# ---------------------------------------------------------------- 較正の表（行ごとの予測と実際）
def dec_table(p, y, r, blk, nb, label, nq=10):
    """p,y は行（レース×候補）ごと、r は行のレースの番号。10分位（予測の分位）の予測と実際の差。最大|差|を返す"""
    b = blk[r]
    d = p - y
    ci = mr.bci_sel(d, b, nb, np.ones(len(p), bool))
    say(f"  {label}: 行数 {len(p)}  予測 {p.mean() * 100:.2f}% 実際 {y.mean() * 100:.2f}% 差 {d.mean() * 100:+.2f}pt [{ci[0] * 100:+.2f},{ci[1] * 100:+.2f}]")
    g = np.digitize(p, np.quantile(p, np.linspace(0, 1, nq + 1)[1:-1]))
    worst = 0.0
    for q in range(nq):
        m = g == q
        c = mr.bci_sel(d[m], b, nb, m)
        say(f"     {q + 1:2d}分位 n={int(m.sum()):6d} 予測/実際 {p[m].mean() * 100:5.1f}/{y[m].mean() * 100:5.1f} {d[m].mean() * 100:+5.2f}[{c[0] * 100:+5.2f},{c[1] * 100:+5.2f}]")
        worst = max(worst, abs(d[m].mean()) * 100)
    say(f"  10分位の差の絶対値の最大: {worst:.2f}pt")
    return worst


def cond_tables(M, Q2c, Q3c, label):
    n = np.arange(len(M["W"]))
    W, S2, S3, blk, nb = M["W"], M["S2"], M["S3"], M["blk"], M["nb"]
    say(f"\n-- {label}: 条件つき2着 P(2着=j|1着=w)。実際に w が勝ったレースの、残り5艇の行（10分位）")
    r2 = np.repeat(n, 5)
    j2 = np.array([[j for j in range(6) if j != w] for w in W]).ravel()
    p2 = Q2c[r2, np.repeat(W, 5), j2]
    y2 = (j2 == np.repeat(S2, 5)).astype(float)
    w2 = dec_table(p2, y2, r2, blk, nb, "全 w まとめ")
    say("  w ごと（10分位の最大|差|と全体の差。ci は省略）:")
    for w in range(6):
        m = np.repeat(W, 5) == w
        g = np.digitize(p2[m], np.quantile(p2[m], np.linspace(0, 1, 11)[1:-1]))
        d = p2[m] - y2[m]
        mx = max(abs(d[g == q].mean()) for q in range(10)) * 100
        say(f"    1着{w + 1}号艇 n={int((W == w).sum()):5d}R 全体差 {d.mean() * 100:+.2f}pt 10分位の最大|差| {mx:.2f}pt")
    say(f"\n-- {label}: 条件つき3着 P(3着=k|w,j)。実際の (w,j) の残り4艇の行（10分位）")
    r3 = np.repeat(n, 4)
    k3 = np.array([[k for k in range(6) if k != w and k != j] for w, j in zip(W, S2)]).ravel()
    p3 = Q3c[r3, np.repeat(W, 4), np.repeat(S2, 4), k3]
    y3 = (k3 == np.repeat(S3, 4)).astype(float)
    w3 = dec_table(p3, y3, r3, blk, nb, "全 (w,j) まとめ")
    return w2, w3


def branch_bins(p, y, blk, nb, label, nq=5):
    d = p - y
    ci = mr.bci(d, blk, nb)
    say(f"  {label}: n={len(p)} 予測 {p.mean() * 100:.2f}% 実際 {y.mean() * 100:.2f}% 差 {d.mean() * 100:+.2f}pt [{ci[0] * 100:+.2f},{ci[1] * 100:+.2f}]")
    g = np.digitize(p, np.quantile(p, np.linspace(0, 1, nq + 1)[1:-1]))
    worst = 0.0
    for q in range(nq):
        m = g == q
        c = mr.bci_sel(d[m], blk, nb, m)
        say(f"     帯{q + 1} n={int(m.sum()):5d} 予測/実際 {p[m].mean() * 100:5.1f}/{y[m].mean() * 100:5.1f} {d[m].mean() * 100:+5.2f}[{c[0] * 100:+5.2f},{c[1] * 100:+5.2f}]")
        worst = max(worst, abs(d[m].mean()) * 100)
    say(f"     帯の最大|差| {worst:.2f}pt")


def tree_tables(M, Pj, Q2c, Q3c, label):
    """画面の木と同じ: 1着の最有力 w → その前提の2着の最有力 j → その前提の3着の最有力 k。各段の予測%と実際（その枝に入ったレースだけ）"""
    n = np.arange(len(M["W"]))
    P, W, S2, S3, blk, nb = M["P"], M["W"], M["S2"], M["S3"], M["blk"], M["nb"]
    say(f"\n-- {label}: 木の最有力の枝（段ごとに5分位の帯）")
    fw = P.argmax(1)
    branch_bins(P[n, fw], (W == fw).astype(float), blk, nb, "1着 最有力艇が1着（M2 のまま）")
    m = W == fw
    j = Q2c[n, fw].argmax(1)
    branch_bins(Q2c[n, fw, j][m], (S2 == j)[m].astype(float), blk[m], nb, "2着 その前提（最有力艇が勝った）の最有力艇が2着")
    m2 = m & (S2 == j)
    k = Q3c[n, fw, j].argmax(1)
    branch_bins(Q3c[n, fw, j, k][m2], (S3 == k)[m2].astype(float), blk[m2], nb, "3着 その前提（さらに最有力の2着が来た）の最有力艇が3着")


# ---------------------------------------------------------------- 本体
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

    yr = {y: m2_part(ex[(ex["d"] >= f"{y}-01-01") & (ex["d"] < f"{y + 1}-01-01")]) for y in (2020, 2021, 2022, 2023)}
    LS = build([yr[y] for y in (2020, 2021, 2022)])
    V = build([yr[2023]])
    LF = build([yr[y] for y in (2020, 2021, 2022, 2023)])
    M = build([m2_part(mn)])
    assert M["d"].min() >= mr.MAIN_FROM.to_datetime64()

    say("-- 選ぶ: 2020〜2022 で当て（比も同じ期の外の予測から）、2023 の3連単 log loss（1レース平均）。1着は M2 のまま")
    r_s = mr.ratio_table(LS["P"], LS["W"], LS["S2"])
    best = None
    for kind in KINDS:
        f2, f3 = fit_cand(kind, LS, r_s)
        trn, v = ll_actual(LS, r_s, f2, f3).mean(), ll_actual(V, r_s, f2, f3).mean()
        say(f"  {kind}: 学び {trn:.4f}  2023 {v:.4f}")
        if best is None or v < best[1]:
            best = (kind, v)
    kind = best[0]
    say(f"  選んだ: {kind}")

    r_f = mr.ratio_table(LF["P"], LF["W"], LF["S2"])
    f2, f3 = fit_cand(kind, LF, r_f)
    say(f"\n選んだ {kind} を 2020〜2023 で当て直し（{len(LF['W'])}R）")
    if KINDS[kind][0] == "temp":
        say(f"  温度（指数）: 2着 {np.log(f2(np.array([np.e]))[0]):.3f}  3着 {np.log(f3(np.array([np.e]))[0]):.3f}")
    say(f"本体の期 {pd.Timestamp(M['d'].min()).date()}〜{pd.Timestamp(M['d'].max()).date()}: {len(M['W'])}R")
    say("較正の見方: 差=予測-実際。画面に出す目安は3pt以内（根拠なし）")

    Pb, Q2b, Q3b = full_cal(M, r_f, None, None)
    Pc, Q2c, Q3c = full_cal(M, r_f, f2, f3)
    for nm, Pj in (("base", Pb), ("選んだ", Pc)):
        assert np.allclose(Pj.sum(1), 1.0, atol=1e-9), f"{nm}: 120組の和が1でない {Pj.sum(1).min()}〜{Pj.sum(1).max()}"
    say(f"確率の和（120組）: base {Pb.sum(1).min():.9f}〜{Pb.sum(1).max():.9f}  選んだ {Pc.sum(1).min():.9f}〜{Pc.sum(1).max():.9f}")

    act = IDX[M["W"], M["S2"], M["S3"]]
    blk, nb = M["blk"], M["nb"]
    res = {}
    for lab, Pj, Q2, Q3 in (("較正なし (iv)", Pb, Q2b, Q3b), (f"選んだ ({kind})", Pc, Q2c, Q3c)):
        res[lab] = cond_tables(M, Q2, Q3, lab)
        tree_tables(M, Pj, Q2, Q3, lab)
        mj.topk_calib(Pj, act, blk, nb, lab)

    ln = np.arange(len(act))
    lb, lc = -np.log(Pb[ln, act]), -np.log(Pc[ln, act])
    d = lc - lb
    say(f"\n3連単 log loss（1レース平均、本体の期）: 較正なし (iv) {lb.mean():.4f}  選んだ {lc.mean():.4f}  差 {mr.fmt(d.mean(), mr.bci(d, blk, nb))}（負なら選んだ方が良い）")

    say("\n-- 判定の材料（選んだ物。線は目安・根拠なし）")
    w2, w3 = res[f"選んだ ({kind})"]
    say(f"  条件つき2着 10分位の最大|差| {w2:.2f}pt  条件つき3着 {w3:.2f}pt  → 木の%: " + ("出せる" if max(w2, w3) <= 3 else "出せない（順位だけ）"))
    order = np.argsort(-Pc, axis=1, kind="stable")
    cells_all = []
    for k in (1, 3, 5):
        top = order[:, :k]
        pred = np.take_along_axis(Pc, top, 1).sum(1)
        dd = pred - (top == act[:, None]).any(1)
        g = np.digitize(pred, np.quantile(pred, np.linspace(0, 1, 6)[1:-1]))
        cells = [dd.mean() * 100] + [dd[g == q].mean() * 100 for q in range(5)]
        cells_all += cells
        say(f"  上位{k}組 全体・帯1〜5 の差: " + " ".join(f"{c:+.2f}" for c in cells) + f"  最大|差| {max(abs(c) for c in cells):.2f}pt")
    say("  上位1・3・5組の最大|差| {:.2f}pt  → 120組の%: ".format(max(abs(c) for c in cells_all)) + ("出せる" if max(abs(c) for c in cells_all) <= 3 else "出せない（順位だけ）"))
    open(f"{mr.OUT}/cond-calib.txt", "w").write("\n".join(mj.LOG) + "\n")


if __name__ == "__main__":
    main()

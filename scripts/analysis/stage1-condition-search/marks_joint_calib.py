"""3連単の組の見込み（(iv)）に、順を変えない較正（A 冪 / B 1着の冪 / C 両方）を掛けると、画面に上位の組の%を出してよいか（1回だけ回す）。

守る物: 較正の候補は2020〜2022 で当てて2023 の3連単 log loss で1つ選び、本体の期（2025-12〜）は選んだ1つを2020〜2023 で当て直して1回だけ測る。
  scripts/ml/.venv/bin/python scripts/analysis/stage1-condition-search/marks_joint_calib.py
入力: stage1/m2 の m-preds-explore.pkl・more-preds-main.pkl・features-all.pkl（marks_joint.py と同じ土台。比は2020〜の期の外の予測の学び）
出力: 標準出力と marks/joint-calib.txt（数は repo に入れない）
"""
import os
import sys

import numpy as np
import pandas as pd
from scipy.optimize import minimize
from sklearn.isotonic import IsotonicRegression

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
# marks_run が import する verify_m_calib の連鎖は X | None の注釈で Python 3.9 の venv では落ちる。ここで使わない cat・fit_all・frame は空で差す
import types  # noqa: E402
_stub = types.ModuleType("verify_m_calib")
_stub.cat = _stub.fit_all = _stub.frame = None
sys.modules.setdefault("verify_m_calib", _stub)
import marks_joint as mj  # noqa: E402
import marks_run as mr  # noqa: E402

say, I, J, K, IDX = mj.say, mj.I, mj.J, mj.K, mj.IDX
L2, L3 = mj.L2, mj.L3


def norm1(P, b):
    q = P ** b
    return q / q.sum(1, keepdims=True)


def joint_iv1(P, P1, ratio):
    """(iv) の組み立て。1着の確率だけ P1、2着・3着は P のまま"""
    q2, q3 = P ** L2, P ** L3
    num = q2[:, None, :] * ratio[None, :, :]
    num[:, np.arange(6), np.arange(6)] = 0
    Q2 = num / num.sum(2, keepdims=True)
    s3 = q3.sum(1, keepdims=True) - q3[:, I] - q3[:, J]
    return P1[:, I] * Q2[:, I, J] * q3[:, K] / s3


def power(Pj, a):
    q = Pj ** a
    return q / q.sum(1, keepdims=True)


def build_cal(P, ratio, kind, th):
    """kind: base / A / B / C。th=(a,) か (b,) か (a,b)"""
    b = th[-1] if kind in ("B", "C") else 1.0
    a = th[0] if kind in ("A", "C") else 1.0
    Pj = joint_iv1(P, norm1(P, b), ratio)
    return power(Pj, a) if a != 1.0 else Pj


def ll(Pj, act):
    return -np.log(np.clip(Pj[np.arange(len(act)), act], 1e-12, 1))


def fit(kind, P, ratio, act):
    f = lambda th: ll(build_cal(P, ratio, kind, th), act).mean()
    x0 = np.array([1.0, 1.0]) if kind == "C" else np.array([1.0])
    if kind == "base":
        return (), f(())
    r = minimize(f, x0, method="Nelder-Mead", options=dict(xatol=1e-3, fatol=1e-7))
    return tuple(r.x), r.fun


EPS = 1e-6


def top2(Pj):
    """(R,120) → (R,6) 艇ごとの2着内（1着か2着）の確率"""
    out = np.zeros((len(Pj), 6))
    for pos in (I, J):
        for b in range(6):
            out[:, b] += Pj[:, pos == b].sum(1)
    return out


def iso_fit(Q, Y):
    iso = [IsotonicRegression(out_of_bounds="clip", y_min=EPS, y_max=1 - EPS).fit(Q[:, b], Y[:, b]) for b in range(6)]
    return lambda X: np.stack([iso[b].predict(X[:, b]) for b in range(6)], 1)


def ll2(Q, Y):
    Q = np.clip(Q, EPS, 1 - EPS)
    return float(-(Y * np.log(Q) + (1 - Y) * np.log(1 - Q)).mean(0).sum())


def in2_calib(Q, Y, blk, nb, label):
    say(f"\n-- {label}: 2着内（1着か2着）の見込みの較正（艇番ごと、10分位。差=予測-実際 pt [95%]）")
    worst = top = 0.0
    for b in range(6):
        p, y = Q[:, b], Y[:, b]
        g = np.digitize(p, np.quantile(p, np.linspace(0, 1, 11)[1:-1]))
        d = p - y
        ci = mr.bci(d, blk, nb)
        say(f"  {b + 1}号艇 全体 予測 {p.mean() * 100:.2f}% 実際 {y.mean() * 100:.2f}% 差 {d.mean() * 100:+.2f}pt [{ci[0] * 100:+.2f},{ci[1] * 100:+.2f}]")
        for q in range(10):
            m = g == q
            c = mr.bci_sel(d[m], blk, nb, m)
            say(f"     {q + 1:2d}分位 予測/実際 {p[m].mean() * 100:5.1f}/{y[m].mean() * 100:5.1f} {d[m].mean() * 100:+5.2f}[{c[0] * 100:+5.2f},{c[1] * 100:+5.2f}]")
            worst = max(worst, abs(d[m].mean()) * 100)
            if q == 9:
                top = max(top, abs(d[m].mean()) * 100)
    say(f"  10分位の差の絶対値の最大: {worst:.2f}pt  上位10分位の差の最大: {top:.2f}pt")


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
    LS = build([yr[y] for y in (2020, 2021, 2022)])   # 選ぶための学び
    V = build([yr[2023]])                             # 選ぶための検証
    LF = build([yr[y] for y in (2020, 2021, 2022, 2023)])  # 最終の学び
    M = build([m2_part(mn)])
    assert M["d"].min() >= mr.MAIN_FROM.to_datetime64()
    actf = lambda s: IDX[s["W"], s["S2"], s["S3"]]

    say("-- 選ぶ: 2020〜2022 で当て（比も2020〜2022 の期の外の予測から）、2023 の3連単 log loss（1レース平均）で比べる")
    r_s = mr.ratio_table(LS["P"], LS["W"], LS["S2"])
    aS, aV = actf(LS), actf(V)
    best = None
    for kind in ("base", "A", "B", "C"):
        th, trn = fit(kind, LS["P"], r_s, aS)
        v = ll(build_cal(V["P"], r_s, kind, th), aV).mean()
        say(f"  {kind}: パラメータ {tuple(round(float(x), 3) for x in th)}  学び {trn:.4f}  2023 {v:.4f}")
        if best is None or v < best[1]:
            best = (kind, v)
    kind = best[0]
    say(f"  選んだ: {kind}")

    r_f = mr.ratio_table(LF["P"], LF["W"], LF["S2"])
    th, trn = fit(kind, LF["P"], r_f, actf(LF))
    say(f"\n選んだ {kind} を 2020〜2023 で当て直し: パラメータ {tuple(round(float(x), 3) for x in th)}（学び {trn:.4f}）")
    say(f"本体の期 {pd.Timestamp(M['d'].min()).date()}〜{pd.Timestamp(M['d'].max()).date()}: {len(M['W'])}R")

    act, blk, nb = actf(M), M["blk"], M["nb"]
    y3 = np.eye(6)[M["S2"]] + np.eye(6)[M["S3"]] + np.eye(6)[M["W"]]
    Pb = build_cal(M["P"], r_f, "base", ())
    Pc = build_cal(M["P"], r_f, kind, th)
    say(f"確率の和: {Pc.sum(1).min():.6f}〜{Pc.sum(1).max():.6f}")
    say("較正の見方: 差=予測-実際。画面に出す目安は3pt以内（根拠なし）")
    res = mj.topk_calib(Pc, act, blk, nb, f"較正後 ({kind})")
    mj.in3_calib(mj.top3(Pc), y3, blk, nb, f"較正後 ({kind})")
    lb, lc = ll(Pb, act), ll(Pc, act)
    d = lc - lb
    say(f"\n3連単 log loss（1レース平均、本体の期）: 較正なし (iv) {lb.mean():.4f}  較正後 {lc.mean():.4f}  差 {mr.fmt(d.mean(), mr.bci(d, blk, nb))}（負なら較正後が良い）")

    say("\n-- 判定（上位3組・5組の差の絶対値が3pt 以内か）")
    order = np.argsort(-Pc, axis=1, kind="stable")
    for k in (3, 5):
        top = order[:, :k]
        pred = np.take_along_axis(Pc, top, 1).sum(1)
        dd = pred - (top == act[:, None]).any(1)
        e = np.quantile(pred, np.linspace(0, 1, 6)[1:-1])
        g = np.digitize(pred, e)
        cells = [dd.mean() * 100] + [dd[g == q].mean() * 100 for q in range(5)]
        say(f"  上位{k}組 全体・帯1〜5 の差: " + " ".join(f"{c:+.2f}" for c in cells) + f"  最大|差| {max(abs(c) for c in cells):.2f}pt")
    # 艇ごとの2着内（(i) M2+HS）。2020〜2022 で当て 2023 で確かめ 2020〜2023 で当て直す（verify_m_calib.py の3着内と同じ手順）
    say("\n==== 艇ごとの2着内（1着か2着）: (i) M2+HS のまま と 艇ごとの isotonic ====")
    Y2 = lambda s: np.eye(6)[s["W"]] + np.eye(6)[s["S2"]]
    Q = lambda s: top2(mj.joint_i(s["P"]))
    iso_s = iso_fit(Q(LS), Y2(LS))
    say(f"2023 の6艇の2着内 log loss の和: そのまま {ll2(Q(V), Y2(V)):.4f}  isotonic {ll2(iso_s(Q(V)), Y2(V)):.4f}")
    iso_f = iso_fit(Q(LF), Y2(LF))
    Qm, Ym = Q(M), Y2(M)
    say(f"本体の期の6艇の2着内 log loss の和: そのまま {ll2(Qm, Ym):.4f}  isotonic {ll2(iso_f(Qm), Ym):.4f}")
    in2_calib(Qm, Ym, blk, nb, "(i) そのまま")
    in2_calib(iso_f(Qm), Ym, blk, nb, "(i) 艇ごとの isotonic（2020〜2023 で当て直し）")
    open(f"{mr.OUT}/joint-calib.txt", "w").write("\n".join(mj.LOG) + "\n")


if __name__ == "__main__":
    main()

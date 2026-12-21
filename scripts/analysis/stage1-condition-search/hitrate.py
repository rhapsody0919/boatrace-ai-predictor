"""的中率で、登録のモデルが素朴な買い方・市場の人気に勝つかを測る（事前登録 private の hitrate-prereg.md）。

  <venv>/bin/python scripts/analysis/stage1-condition-search/hitrate.py explore|main
explore: 2020〜2023 の伸ばす窓の予測（作り方を決める）。main: 2025-12-03〜2026-12-05 の登録のモデル＋9/21〜のオッズ
"""
import json
import os
import sys

import numpy as np
import pandas as pd

sys.path.insert(0, os.path.dirname(__file__))
from register import LAMBDA  # noqa: E402
from train_eval import PERMS, trifecta_probs  # noqa: E402

OUT = os.path.expanduser("~/.config/ryujin/private/ai-prediction/stage1")
ZB2 = os.path.expanduser("~/.config/ryujin/private/ai-prediction/zero-base2")
HAS56 = np.array([5 - 1 in p or 6 - 1 in p for p in PERMS])  # PERMS は 0 始まり
P123 = int(np.where((PERMS == [0, 1, 2]).all(1))[0][0])


def races_frame(a, b):
    f = pd.read_pickle(f"{OUT}/features-all.pkl")
    f = f[(f["d"] >= a) & (f["d"] <= b)]
    piv = lambda c: f.pivot(index="race_id", columns="boat", values=c).reindex(columns=range(1, 7))
    pos, nwr = piv("pos"), piv("nwr")
    g = f.groupby("race_id").agg(refund=("refund", "sum"), n_female=("female", "sum"), n_rookie=("rookie", "sum"), v=("v", "first"), d=("d", "first"))
    R = pd.DataFrame({"pos": list(pos.to_numpy()), "nwr": list(nwr.fillna(0).to_numpy())}, index=pos.index).join(g)
    return R


def ehit(score, actual):
    """最大の値の艇・組を選んだときの的中。同値は同値の数で割った期待の的中（若い番号に寄せない）"""
    m = np.max(score, axis=1, keepdims=True)
    ties = score >= m - 1e-12
    return ties[np.arange(len(actual)), actual] / ties.sum(1)


def auc(score, y):
    r = pd.Series(score).rank().to_numpy()
    n1 = y.sum(); n0 = len(y) - n1
    return (r[y].sum() - n1 * (n1 + 1) / 2) / (n1 * n0)


def prec20(score, y):
    k = max(1, int(len(y) * 0.2))
    return y[np.argsort(-score, kind="stable")[:k]].mean()


def boot(fn, blocks, n=1000, seed=0):
    """fn(idx) → 値。塊（日×場）を引き直した 95% の幅"""
    rng = np.random.default_rng(seed)
    ub, inv = np.unique(blocks, return_inverse=True)
    members = [np.where(inv == i)[0] for i in range(len(ub))]
    vals = []
    for _ in range(n):
        pick = rng.integers(0, len(ub), len(ub))
        vals.append(fn(np.concatenate([members[i] for i in pick])))
    return np.percentile(vals, [2.5, 97.5])


def implied(o):
    q = np.where(np.isfinite(o) & (o > 0), 1 / o, 0)
    s = q.sum(1, keepdims=True)
    return np.where(s > 0, q / np.where(s > 0, s, 1), np.nan)


def evaluate(df, P, scores_extra, label, n_boot):
    pos = np.stack(df["pos"]); nwr = np.stack(df["nwr"])
    first = np.argmax(pos == 1, axis=1)
    top3 = [tuple(np.argsort(np.where(pos[i] > 0, pos[i], 99))[:3]) for i in range(len(pos))]
    tri = np.array([PERMS.tolist().index(list(t)) for t in top3])
    T = trifecta_probs(P, *LAMBDA)
    blocks = df.index.str[:13].to_numpy()
    collapse = first != 0
    has56 = HAS56[tri]
    gap = nwr[:, 0] - np.max(nwr[:, 1:], axis=1)
    nwr_tri = np.array([PERMS.tolist().index(list(np.argsort(-r, kind="stable")[:3])) for r in nwr])
    one_nwr = np.array([PERMS.tolist().index([0] + [int(x) + 1 for x in np.argsort(-r[1:], kind="stable")[:2]]) for r in nwr])
    picks = {  # T1・T2: 当たり（同値は期待の的中）
        "T1 モデル": ehit(P, first), "T1 1号艇": (first == 0).astype(float), "T1 勝率最上位": ehit(nwr, first),
        "T2 モデル": ehit(T, tri), "T2 1-2-3": (tri == P123).astype(float), "T2 勝率の順": (nwr_tri == tri).astype(float),
        "T2 1号艇1着＋勝率順": (one_nwr == tri).astype(float),
    }
    sc = {  # T3・T4: 大きいほど起きる
        "T3 モデル": (1 - P[:, 0], collapse), "T3 勝率差": (-gap, collapse),
        "T4 モデル": (T[:, HAS56].sum(1), has56), "T4 5・6の勝率": (np.max(nwr[:, 4:6], 1), has56),
    }
    for k, v in scores_extra(df).items():
        if k.startswith(("T1", "T2")):
            picks[k] = v(first, tri)
        else:
            sc[k] = (v, collapse if k.startswith("T3") else has56)
    out = {"label": label, "races": len(df), "collapse_rate": collapse.mean(), "has56_rate": has56.mean()}
    print(f"\n== {label}（{len(df)}R、イン崩れ {collapse.mean():.3f}、5・6が3着内 {has56.mean():.3f}）")
    for t in ("T1", "T2"):
        base = picks[f"{t} モデル"]
        for k, v in picks.items():
            if not k.startswith(t):
                continue
            line = f"  {k}: 的中 {v.mean() * 100:.2f}%"
            if k != f"{t} モデル":
                lo, hi = boot(lambda i: (base[i].mean() - v[i].mean()) * 100, blocks, n_boot)
                line += f"  モデル−これ {(base.mean() - v.mean()) * 100:+.2f}pt [{lo:+.2f}, {hi:+.2f}]"
            print(line); out[k] = v.mean()
    for t in ("T3", "T4"):
        ms, y = sc[f"{t} モデル"]
        for k, (s, yy) in sc.items():
            if not k.startswith(t):
                continue
            ok = np.isfinite(s)
            line = f"  {k}: AUC {auc(s[ok], yy[ok]):.3f}  上位20%の的中 {prec20(s[ok], yy[ok]) * 100:.1f}%"
            if k != f"{t} モデル":
                d = lambda i: auc(ms[i][ok[i]], yy[i][ok[i]]) - auc(s[i][ok[i]], yy[i][ok[i]])
                lo, hi = boot(d, blocks, n_boot)
                dp = lambda i: (prec20(ms[i][ok[i]], yy[i][ok[i]]) - prec20(s[i][ok[i]], yy[i][ok[i]])) * 100
                plo, phi = boot(dp, blocks, n_boot)
                line += (f"  AUC差 {auc(ms[ok], yy[ok]) - auc(s[ok], yy[ok]):+.3f} [{lo:+.3f}, {hi:+.3f}]"
                         f"  上位20%差 {(prec20(ms[ok], yy[ok]) - prec20(s[ok], yy[ok])) * 100:+.1f}pt [{plo:+.1f}, {phi:+.1f}]")
            print(line); out[k] = (auc(s[ok], yy[ok]), prec20(s[ok], yy[ok]))
    return out


def no_extra(df):
    return {}


def market_extra(df):
    """9/21〜 のオッズ（-60・-5 窓）。単勝の人気・3連単の人気・逆算の値"""
    TRI = ["-".join(str(b + 1) for b in t) for t in PERMS]
    ex = {}
    for w in (-60, -5):
        # 主: 3連単の逆算（120組そろう行だけ残してある）を1着の位置で合計。単勝は 1.0 が多く刻みが粗いので感度だけ
        TF = np.array([[float(r[k]) for k in TRI] for r in df[f"tf{w}"]])
        pt = implied(TF)
        p1 = np.stack([pt[:, PERMS[:, 0] == b].sum(1) for b in range(6)], 1)
        W = np.array([[float(x) if x else np.nan for x in r] for r in df[f"win{w}"]])
        pw = implied(W)
        ex[f"T1 市場{w}（3連単から）"] = lambda first, tri, p1=p1: ehit(p1, first)
        ex[f"T1 単勝人気{w}（感度）"] = lambda first, tri, pw=pw: ehit(np.nan_to_num(pw, nan=-1), first)
        ex[f"T2 3連単人気{w}"] = lambda first, tri, pt=pt: ehit(pt, tri)
        ex[f"T3 市場{w}（3連単から）"] = 1 - p1[:, 0]
        ex[f"T4 3連単{w}"] = pt[:, HAS56].sum(1)
    return ex


def main(which):
    if which == "explore":
        pr = pd.read_pickle(f"{OUT}/preds.pkl").set_index("race_id")
        df = races_frame("2020-01-01", "2023-12-31").join(pr[["p_full"]], how="inner")
        n_boot = 300
    else:
        pr = pd.read_pickle(f"{OUT}/preds-2025-12-03-2026-12-05.pkl").set_index("race_id")
        df = races_frame("2025-12-03", "2026-12-05").join(pr[["p_full"]], how="inner")
        n_boot = 1000
    pos = np.stack(df["pos"])
    keep = np.array([(np.sort(p)[:3] == [1, 2, 3]).all() for p in pos]) & (df["refund"].fillna(0) == 0).to_numpy()
    print(f"除いたレース（着の欠け・返還）: {int((~keep).sum())}/{len(df)}")
    df = df[keep]  # 1〜3着がそろい、返還の無いレースだけ
    P = np.stack(df["p_full"])
    groups = {"全体": np.ones(len(df), bool), "女子戦": (df["n_female"] == 6).to_numpy(), "新人3人以上": (df["n_rookie"] >= 3).to_numpy()}
    res = {}
    for g, m in groups.items():
        res[g] = evaluate(df[m], P[m], no_extra, f"{which} {g}", n_boot)
    if which == "main":
        rows = {}
        for r in json.load(open(f"{ZB2}/odds.json")):
            if r["w"] in (-60, -5):
                rows.setdefault(r["race_id"], {})[r["w"]] = r
        full = lambda r: r is not None and r.get("tf") and len(r["tf"]) == 120 and all(v for v in r["tf"].values())
        keep = [i for i in df.index if i in rows and all(full(rows[i].get(w)) for w in (-60, -5))]
        print(f"オッズの期: 3連単の120組が両方の窓でそろうレース {len(keep)}（そろわず除いた {sum(1 for i in df.index if i in rows) - len(keep)}）")
        od = df.loc[keep].copy()
        for w in (-60, -5):
            od[f"win{w}"] = [[rows[i][w][f"w{b}"] for b in range(1, 7)] for i in keep]
            od[f"tf{w}"] = [rows[i][w]["tf"] for i in keep]
        m = df.index.isin(keep)
        res["オッズの期"] = evaluate(od, P[m], market_extra, "main オッズの期（9/21〜）", n_boot)
    json.dump(res, open(f"{OUT}/hitrate-{which}.json", "w"), ensure_ascii=False, indent=1, default=float)


if __name__ == "__main__":
    main(sys.argv[1])

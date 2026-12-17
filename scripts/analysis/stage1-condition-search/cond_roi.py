"""C1（2着・3着を直に学ぶ形）の的中率・回収率（本体の期の記述）と、市場に情報を足すかの関門（賭け方の事前登録の段0）を C1 でもう一度だけ当てる（依頼元 12/9、オーナーの問い「C1 の回収率は？」）。

1. 回収: m2_roi.py と同じ決め打ちの買い方（各100円、最適化しない）・払戻（結果の p3・p3f）・返還（賭け金を返す）・同着は外す。
   C1 と M2＋Henery–Stern を同じレース（6艇そろい・C1 の列があるレース）で並べる。単勝は1着が M2 のままなので同じ
2. 段0: evaluate_blend.py と同じ手順（2026-09-16〜12-05、前半の日で p ∝ Q^a × T^b の a・b を当て、後半の日で log loss）。T を C1 と M2＋HS にして並べる。
   後半の買い方の回収は出さない（判定は前向きの期でする決まり）
  ~/.config/ryujin/private/ai-prediction/stage1/venv/bin/python scripts/analysis/stage1-condition-search/cond_roi.py
入力: stage1/cond のモデル・feat.pkl、stage1/m2 の more-preds-main.pkl・main-2025-12-03-2026-12-05.json・preds/odds-2026-09-16-2026-12-05。出力: stage1/cond/roi.txt
"""
import itertools
import json
import os
import sys

import numpy as np
import pandas as pd
from scipy.optimize import minimize

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import cond_model as cm  # noqa: E402
from evaluate import block_ci  # noqa: E402
from evaluate_blend import nll, pool  # noqa: E402
from evaluate_odds import TRI, load, odds_vec  # noqa: E402
from hitrate import boot  # noqa: E402
from m2_roi import VENUES  # noqa: E402
from train_eval import PERMS  # noqa: E402

say, mj = cm.say, cm.mj
TRIOS = list(itertools.combinations(range(6), 3))
TRIO_OF = np.array([TRIOS.index(tuple(sorted(p))) for p in PERMS])
PERM_IDX = {tuple(p): i for i, p in enumerate(PERMS.tolist())}


def joints(ids):
    """race_id の並び → 6艇そろいで C1 の列があるレースだけの (ids, C1 の120組, M2＋HS の120組)"""
    feat = pd.read_pickle(f"{cm.OUT}/feat.pkl")
    feat = feat[feat["race_id"].isin(set(ids))]
    feat = feat[feat.groupby("race_id")["boat"].transform("size") == 6].sort_values(["race_id", "boat"], kind="stable")
    fid = feat["race_id"].to_numpy()[::6]
    X = feat[cm.COLS].to_numpy(float).reshape(-1, 6, len(cm.COLS))
    piv = pd.read_pickle(f"{cm.M2DIR}/more-preds-main.pkl").pivot(index="race_id", columns="boat", values="p_M").reindex(index=fid, columns=range(1, 7))
    keep = ~piv.isna().any(axis=1).to_numpy()
    P = piv.to_numpy()[keep]
    s = dict(X=X[keep], P=P / P.sum(1, keepdims=True))
    c1 = cm.Cond.load(f"{cm.OUT}/model", True).full(s)[0]
    return fid[keep], c1, mj.joint_i(s["P"])


def bets(T, fo, refund, p3, p3f):
    n = len(T)
    Tr = np.zeros((n, len(TRIOS)))
    np.add.at(Tr, (np.repeat(np.arange(n), len(PERMS)), np.tile(TRIO_OF, n)), T.ravel())
    win = np.array([PERM_IDX[tuple(np.array(f[:3]) - 1)] for f in fo])
    out = {}

    def multi(prob, combos, winner, pay, k, name):
        order = np.argsort(-prob, 1, kind="stable")[:, :k]
        st, py, ht = np.full(n, 100.0 * k), np.zeros(n), np.zeros(n, bool)
        for i in range(n):
            for c in order[i]:
                if any(b + 1 in refund[i] for b in combos[c]):
                    py[i] += 100
                elif c == winner[i]:
                    py[i] += pay[i]
                    ht[i] = True
        out[name] = (st, py, ht)
    for k in (1, 5, 10):
        multi(T, PERMS, win, p3, k, f"3連単{k}点")
    for k in (1, 3):
        multi(Tr, TRIOS, TRIO_OF[win], p3f, k, f"3連複{k}点")
    return out


def roi_part():
    races = pd.DataFrame(json.load(open(f"{cm.M2DIR}/main-2025-12-03-2026-12-05.json"))).set_index("race_id")
    ok = races["fo"].map(lambda f: isinstance(f, list) and len(f) >= 3 and all(x is not None for x in f[:3]))
    ok &= ~races["dh"].fillna(False).astype(bool) & races["p3"].notna() & races["p3f"].notna()
    ids, c1, hs = joints(races.index[ok].to_numpy())
    r = races.loc[ids]
    say(f"== 1. 回収（本体の期、各100円、決め打ち）: {len(r)}R（6艇そろい・払戻あり・同着なし。m2-roi.json の M2 は欠場のレースも含むので数が少し違う）")
    say("  単勝1点は1着が M2 のままなので C1 と M2＋HS で同じ（m2-roi.json の M2 の単勝を見る）")
    refund = r["rf"].map(lambda x: set(x or [])).to_numpy()
    blocks = (r["d"].astype(str) + "_" + r["v"].astype(str)).to_numpy()
    res = {lab: bets(T, r["fo"].tolist(), refund, r["p3"].to_numpy(float), r["p3f"].to_numpy(float)) for lab, T in (("M2+HS", hs), ("C1", c1))}
    for name in res["C1"]:
        cells = []
        for lab in ("M2+HS", "C1"):
            st, py, ht = res[lab][name]
            lo, hi = boot(lambda i: py[i].sum() / st[i].sum(), blocks)
            cells.append(f"{lab} 的中 {ht.mean() * 100:.1f}%・回収 {py.sum() / st.sum() * 100:.1f}%［{lo * 100:.1f}, {hi * 100:.1f}］")
        st1, py1, _ = res["M2+HS"][name]
        st2, py2, _ = res["C1"][name]
        dlo, dhi = boot(lambda i: py2[i].sum() / st2[i].sum() - py1[i].sum() / st1[i].sum(), blocks)
        say(f"  {name}: " + "｜".join(cells) + f"｜差 C1−M2+HS {(py2.sum() / st2.sum() - py1.sum() / st1.sum()) * 100:+.1f}pt［{dlo * 100:+.1f}, {dhi * 100:+.1f}］")
    say("  会場ごと（C1。3連単1点・5点・3連複1点の的中・回収、記述。24会場の多重の線は置かない）")
    for v in sorted(r["v"].unique()):
        m = (r["v"] == v).to_numpy()
        cells = []
        for name in ("3連単1点", "3連単5点", "3連複1点"):
            st, py, ht = res["C1"][name]
            bm = blocks[m]
            lo, hi = boot(lambda i, st=st[m], py=py[m]: py[i].sum() / st[i].sum(), bm)
            cells.append(f"{name} {ht[m].mean() * 100:.1f}%・{py[m].sum() / st[m].sum() * 100:.0f}%［{lo * 100:.0f}, {hi * 100:.0f}］")
        say(f"  {VENUES[int(v)]:　<4} {m.sum():>5}R  " + "｜".join(cells))


def blend_part():
    a, b = "2026-09-16", "2026-12-05"
    df = load(a, b)
    O5 = np.stack([odds_vec(x, TRI, "-") for x in df["t5"]])
    ok = ~np.isnan(O5).any(1)
    df, O5 = df[ok], O5[ok]
    ids, c1, hs = joints(df.index.to_numpy())
    pos = {r: i for i, r in enumerate(df.index)}
    sel = np.array([pos[r] for r in ids])
    df, O5 = df.iloc[sel], O5[sel]
    win = np.array([TRI.index("-".join(map(str, f[:3]))) for f in df["fo"]])
    d = df["d"].to_numpy()
    blocks = (df["d"] + "-" + df["v"].astype(str)).to_numpy()
    Q = 1 / O5
    Q = Q / Q.sum(1, keepdims=True)
    LQ = np.log(Q)
    cut = np.sort(np.unique(d))[len(np.unique(d)) // 2]
    fit, te = d < cut, d >= cut
    say(f"\n== 2. 段0（市場に情報を足すか）: {len(df)}R（6艇そろい・5分前のオッズあり）前半 {d[fit].min()}〜{d[fit].max()} {fit.sum()}R ／ 後半 {d[te].min()}〜{d[te].max()} {te.sum()}R")
    say("  関門（betting-prereg.md）: 後半で「混ぜ − 市場の傾きだけ」の log loss の差の上端 < 0（日×場の塊、95%）かつ b ≥ 0.1（目安）。後半の買い方の回収は出さない")
    r = minimize(lambda x: nll((x[0], 0.0), LQ[fit], np.zeros_like(LQ[fit]), win[fit]), [1.0], method="Nelder-Mead")
    slope = (r.x[0], 0.0)
    ll_slope = -np.log(pool(slope, LQ, np.zeros_like(LQ))[te][np.arange(te.sum()), win[te]] + 1e-12)
    say(f"  市場の傾きだけ a={slope[0]:.3f} 後半 log loss {ll_slope.mean():.4f}")
    for lab, T in (("M2+HS", hs), ("C1", c1)):
        LT = np.log(T + 1e-12)
        r = minimize(lambda x: nll(x, LQ[fit], LT[fit], win[fit]), [1.0, 0.0], method="Nelder-Mead")
        ll = -np.log(pool(tuple(r.x), LQ, LT)[te][np.arange(te.sum()), win[te]] + 1e-12)
        llm = -np.log(T[te][np.arange(te.sum()), win[te]] + 1e-12)
        pt, lo, hi = block_ci(ll - ll_slope, blocks[te])
        gate = hi < 0 and r.x[1] >= 0.1
        say(f"  {lab}: 混ぜ a={r.x[0]:.3f} b={r.x[1]:.3f} 後半 log loss {ll.mean():.4f}（モデルだけ {llm.mean():.4f}）"
            f" 混ぜ − 市場の傾きだけ {pt:+.4f}［{lo:+.4f}, {hi:+.4f}］ → 関門 {'通る' if gate else '通らない'}")


def main():
    roi_part()
    blend_part()
    open(f"{cm.OUT}/roi.txt", "w").write("\n".join(mj.LOG) + "\n")


if __name__ == "__main__":
    main()

"""確認の期（2024-01-01〜2025-12-02）を1回だけ測る: 登録の FULL と基準（BASE）の log loss の差と、事前に固定したモデルの買い方5本。

測り方は確認の期を読む前に手順書（private の stage1-protocol.md「確認の期のモデルの測り方の固定」）に書いた。2回目は回さない。
  <venv>/bin/python scripts/analysis/stage1-condition-search/confirm.py base   # 基準を 2023 までで学んで登録（確認の期は読まない）
  <venv>/bin/python scripts/analysis/stage1-condition-search/confirm.py run    # 確認の期を測る
"""
import hashlib
import json
import os
import sys

import lightgbm as lgb
import numpy as np
import pandas as pd

sys.path.insert(0, os.path.dirname(__file__))
from evaluate import bets  # noqa: E402
from register import LAMBDA, OUT_DIR, ROUNDS  # noqa: E402
from train_eval import BASE, CAT, CUTOFF, FULL, PARAMS, race_matrix, trifecta_probs  # noqa: E402

A, B = "2024-01-01", "2025-12-02"
Z = 2.94
Q_LO, Q_HI = 0.164, 99.836  # 両側 z=2.94 相当の百分位
RNG = np.random.default_rng(20261206)


def train_base():
    df = pd.read_pickle(f"{OUT_DIR}/features-all.pkl")
    tr = df[df["d"] < CUTOFF]
    m = lgb.train(PARAMS, lgb.Dataset(tr[BASE], (tr["pos"] == 1).astype(int), categorical_feature=[c for c in CAT if c in BASE]), ROUNDS)
    m.save_model(f"{OUT_DIR}/registered_base.txt")
    sha = hashlib.sha256(open(f"{OUT_DIR}/registered_base.txt", "rb").read()).hexdigest()
    json.dump(dict(trained_through="2023-12-31", features=BASE, params=PARAMS, rounds=ROUNDS, model_sha256=sha),
              open(f"{OUT_DIR}/registered_base.json", "w"), ensure_ascii=False, indent=1)
    print("基準を登録", sha)


def block_stats(values, blocks, stakes=None, n=10000):
    """比の点・正規近似の区間・塊の bootstrap の区間（両側 z=2.94）"""
    stakes = np.ones_like(values) if stakes is None else stakes
    ub, inv = np.unique(blocks, return_inverse=True)
    v, s = np.bincount(inv, values, len(ub)), np.bincount(inv, stakes, len(ub))
    boot = np.empty(n)
    for k in range(0, n, 1000):
        idx = RNG.integers(0, len(ub), (min(1000, n - k), len(ub)))
        boot[k:k + len(idx)] = v[idx].sum(1) / s[idx].sum(1)
    pt, se = v.sum() / s.sum(), boot.std()
    return pt, (pt - Z * se, pt + Z * se), (np.percentile(boot, Q_LO), np.percentile(boot, Q_HI))


def run():
    feats = pd.read_pickle(f"{OUT_DIR}/features-all.pkl")
    te = feats[(feats["d"] >= A) & (feats["d"] <= B)].copy()
    reg = json.load(open(f"{OUT_DIR}/registered.json"))
    assert hashlib.sha256(open(f"{OUT_DIR}/registered.txt", "rb").read()).hexdigest() == reg["model_sha256"]
    te["pf"] = lgb.Booster(model_file=f"{OUT_DIR}/registered.txt").predict(te[FULL])
    te["pb"] = lgb.Booster(model_file=f"{OUT_DIR}/registered_base.txt").predict(te[BASE])
    ids = te.pivot(index="race_id", columns="boat", values="pf").index
    Pf, Pb = race_matrix(te, "pf"), race_matrix(te, "pb")
    races = pd.DataFrame(json.load(open(f"{OUT_DIR}/races.json"))).set_index("race_id")
    df = races.loc[ids].reset_index()
    ok = df["fo"].map(lambda f: f is not None and len(f) >= 3 and all(x is not None for x in f[:3])).to_numpy()
    df, Pf, Pb = df[ok].reset_index(drop=True), Pf[ok], Pb[ok]
    blocks = (df["d"] + "-" + df["v"].astype(str)).to_numpy()
    print(f"確認の期 {A}〜{B}: {len(df)}R（着の欠け {int((~ok).sum())}R を除く）")

    w = np.array([f[0] - 1 for f in df["fo"]])
    d1 = -np.log(Pf[np.arange(len(df)), w] + 1e-12) + np.log(Pb[np.arange(len(df)), w] + 1e-12)
    from evaluate import COMBOS
    idx = {c: n for n, c in enumerate(COMBOS)}
    act = np.array([idx["-".join(map(str, f[:3]))] for f in df["fo"]])
    Tf, Tb = trifecta_probs(Pf, *LAMBDA), trifecta_probs(Pb, *LAMBDA)
    llf, llb = -np.log(Tf[np.arange(len(df)), act] + 1e-12), -np.log(Tb[np.arange(len(df)), act] + 1e-12)
    for name, v in (("1着 log loss 差（FULL−BASE）", d1), ("3連単 log loss 差（FULL−BASE）", llf - llb)):
        pt, nrm, bs = block_stats(v, blocks)
        print(f"{name}: {pt:+.4f} 正規［{nrm[0]:+.4f}, {nrm[1]:+.4f}］ 塊［{bs[0]:+.4f}, {bs[1]:+.4f}］ → {'改善' if max(nrm[1], bs[1]) < 0 else '改善とは言えない'}")
    print(f"3連単 log loss FULL {llf.mean():.4f} BASE {llb.mean():.4f}")

    res, _, top3 = bets(df, Pf, *LAMBDA)
    top1p = Pf.max(1)
    box_sum = np.sort(top3, 1)[:, -4:].sum(1)
    plan = [("1 単勝の1番手", "単勝 1番手", None), ("2 3連単 上位8", "3連単 上位8", None), ("3 3連複 4艇ボックス", "3連複 4艇ボックス", None),
            ("4 単勝の1番手・確率>0.779", "単勝 1番手", top1p > 0.779), ("5 3連複ボックス・和>2.574", "3連複 4艇ボックス", box_sum > 2.574)]
    lane1 = res["基準 1号艇の単勝"]
    pt, nrm, bs = block_stats(lane1[1], blocks, lane1[0])
    print(f"参考 1号艇の単勝の全買い: {pt * 100:.1f}")
    for label, key, m in plan:
        st, pay = res[key][0], res[key][1]
        m = np.ones(len(df), bool) if m is None else m
        pt, nrm, bs = block_stats(pay[m], blocks[m], st[m])
        verdict = "言える" if min(nrm[0], bs[0]) > 1 else ("記録の候補" if pt >= 1 and min(nrm[0], bs[0]) >= 0.9 else "打ち切り")
        years = {y: round(pay[m & (df['d'].str[:4] == y).to_numpy()].sum() / st[m & (df['d'].str[:4] == y).to_numpy()].sum() * 100, 1) for y in ("2024", "2025")}
        print(f"{label}: {m.sum()}R 回収 {pt * 100:.1f} 正規［{nrm[0] * 100:.1f}, {nrm[1] * 100:.1f}］ 塊［{bs[0] * 100:.1f}, {bs[1] * 100:.1f}］ 年 {years} → {verdict}")


if __name__ == "__main__":
    {"base": train_base, "run": run}[sys.argv[1]]()

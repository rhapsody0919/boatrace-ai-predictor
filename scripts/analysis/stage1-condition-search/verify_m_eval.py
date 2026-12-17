"""学び直しの検証の評価（事前登録 ~/.config/ryujin/private/ai-prediction/2026-12-09/verify-m-prereg.md の V4・V5・V7・V8）。

V4 seed: 本体の期の M−FULL を seed 7・8・9 の組で。アラートの顔ぶれの重なり（seed ごとに 2023 の上位5%で線を引く）と帯の実績
V5 群の抜き: 抜いた M − M の1着 log loss（2023 と本体の期）。正なら、その群は効いている
V7 M′（2020 年以降で学ぶ）− M: 2023・本体の期、全体と新人を含むレース
V8 2025-12-02 までで学び直した M − 固定の M、FULL も同じ: 本体の期
入力: verify-preds-main.pkl・verify-preds-2023.pkl・verify2-preds-*.pkl・m-preds-explore.pkl・remeasure-m.json
  <venv>/bin/python scripts/analysis/stage1-condition-search/verify_m_eval.py
"""
import json
import os
import sys

import numpy as np
import pandas as pd

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from confirm import block_stats  # noqa: E402
from register import LAMBDA  # noqa: E402
from remeasure_m import OUT_DIR, valid_races  # noqa: E402
from rookie_top3 import top3_prob  # noqa: E402
from train_eval import race_matrix, trifecta_probs  # noqa: E402


def frame(t):
    t = t[t["race_id"].isin(valid_races(t))]
    ids = t.pivot(index="race_id", columns="boat", values="pos").index
    pos = t.pivot(index="race_id", columns="boat", values="pos").reindex(index=ids, columns=range(1, 7)).to_numpy()
    g = t.groupby("race_id")
    blk = (g["d"].first().reindex(ids).astype(str) + "_" + t["race_id"].str[11:13].groupby(t["race_id"]).first().reindex(ids)).to_numpy()
    rook = t.assign(r=t["dsd"].between(0, 730) if "dsd" in t else False).groupby("race_id")["r"].any().reindex(ids).to_numpy()
    return dict(t=t, ids=ids, pos=pos, w=pos.argmin(1), blk=blk, rook=rook)


def ll1(fr, col):
    P = race_matrix(fr["t"], col)
    return -np.log(np.clip(P[np.arange(len(fr["w"])), fr["w"]], 1e-9, 1))


def diff(fr, a, b, mask=None):
    x = ll1(fr, a) - ll1(fr, b)
    m = np.ones(len(x), bool) if mask is None else mask
    pt, nrm, _ = block_stats(x[m], fr["blk"][m], n=2000)
    return dict(diff=float(pt), ci=[float(nrm[0]), float(nrm[1])], races=int(m.sum()))


def p3(fr, col):
    return top3_prob(trifecta_probs(race_matrix(fr["t"], col), *LAMBDA))


def show(lab, r):
    print(f"  {lab}: {r['diff']:+.4f}［{r['ci'][0]:+.4f}, {r['ci'][1]:+.4f}］（{r['races']}R）")


def main():
    feat = pd.read_pickle(f"{OUT_DIR}/features-all.pkl")[["race_id", "boat", "days_since_debut"]].rename(columns={"days_since_debut": "dsd"})
    add = lambda t: t.drop(columns=[c for c in ("dsd",) if c in t]).merge(feat, on=["race_id", "boat"], how="left")  # noqa: E731
    mn = add(pd.read_pickle(f"{OUT_DIR}/verify-preds-main.pkl").merge(
        pd.read_pickle(f"{OUT_DIR}/verify2-preds-main.pkl")[["race_id", "boat", *[c for c in pd.read_pickle(f"{OUT_DIR}/verify2-preds-main.pkl") if c.startswith("p_")]]],
        on=["race_id", "boat"]))
    t23 = pd.read_pickle(f"{OUT_DIR}/verify2-preds-2023.pkl")
    ex = pd.read_pickle(f"{OUT_DIR}/m-preds-explore.pkl")
    t23 = add(t23.merge(ex[["race_id", "boat", "p_M"]].rename(columns={"p_M": "p_M7"}), on=["race_id", "boat"])
              .merge(pd.read_pickle(f"{OUT_DIR}/verify-preds-2023.pkl")[["race_id", "boat", "p_M8", "p_M9"]], on=["race_id", "boat"]))
    fm, f23 = frame(mn), frame(t23)
    rm = json.load(open(f"{OUT_DIR}/remeasure-m.json"))
    edges = {int(k): v for k, v in rm["band_edges_2023"].items()}
    out = {}

    print("V4 seed（本体の期 M−FULL）")
    out["seed"] = {}
    for s in (7, 8, 9):
        out["seed"][s] = diff(fm, f"p_M{s}", f"p_FULL{s}")
        show(f"seed {s}", out["seed"][s])
    sets = {}
    for s in (7, 8, 9):
        q23, qm = p3(f23, f"p_M{s}"), p3(fm, f"p_M{s}")
        sets[s] = {}
        for b in (5, 6):
            line = np.quantile(q23[:, b - 1], 0.95)
            a = qm[:, b - 1] >= line
            y = fm["pos"][:, b - 1] <= 3
            g = np.digitize(qm[:, b - 1], edges[b])
            sets[s][b] = set(np.where(a)[0])
            out["seed"].setdefault(f"b{b}", {})[s] = dict(line=float(line), n=int(a.sum()), rate=float(y[a].mean()),
                                                          bands=[float(y[a & (g == k)].mean()) for k in range(3)])
    for b in (5, 6):
        ov = {f"{i}-{j}": len(sets[i][b] & sets[j][b]) / len(sets[i][b] | sets[j][b]) for i, j in ((7, 8), (7, 9), (8, 9))}
        out["seed"][f"b{b}"]["jaccard"] = ov
        print(f"  {b}号艇 " + "　".join(f"seed{s} 線 {v['line']:.4f} {v['n']}R {v['rate']:.1%} 帯 {'/'.join(f'{x:.1%}' for x in v['bands'])}"
                                         for s, v in out["seed"][f"b{b}"].items() if isinstance(s, int)) + f"｜重なり(Jaccard) {ov}")

    print("V5 群を抜いた M − M（正 = その群が効いている）")
    out["groups"] = {}
    for g in ("b2", "w", "home", "course", "f6", "st6", "sr"):
        r23 = diff(f23, f"p_M_no_{g}", "p_M7")
        rmn = diff(fm, f"p_M_no_{g}", "p_M7")
        out["groups"][g] = {"2023": r23, "main": rmn}
        print(f"  {g}: 2023 {r23['diff']:+.4f}［{r23['ci'][0]:+.4f}, {r23['ci'][1]:+.4f}］｜本体 {rmn['diff']:+.4f}［{rmn['ci'][0]:+.4f}, {rmn['ci'][1]:+.4f}］")
    r = diff(f23, "p_FULL", "p_M7")
    out["groups"]["all_added(FULL−M)"] = {"2023": r}
    show("参考 足した列を全部抜く（FULL−M）2023", r)

    print("V7 M′（2020 年以降で学ぶ）− M")
    out["mprime"] = {k: diff(fr, "p_Mprime", "p_M7") for k, fr in (("2023", f23), ("main", fm))}
    out["mprime"].update({f"{k}_rookie": diff(fr, "p_Mprime", "p_M7", fr["rook"]) for k, fr in (("2023", f23), ("main", fm))})
    for k, v in out["mprime"].items():
        show(k, v)

    print("V8 2025-12-02 までで学び直した − 固定（本体の期）")
    out["update"] = {"M": diff(fm, "p_M_upd", "p_M7"), "FULL": diff(fm, "p_FULL_upd", "p_FULL7"), "M_upd−FULL_upd": diff(fm, "p_M_upd", "p_FULL_upd")}
    for k, v in out["update"].items():
        show(k, v)
    json.dump(out, open(f"{OUT_DIR}/verify-m-eval.json", "w"), ensure_ascii=False, indent=1, default=float)


if __name__ == "__main__":
    main()

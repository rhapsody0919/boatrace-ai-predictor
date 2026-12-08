"""アラートの線（5・6号艇の3着内・イン崩れ）とルーキー戦の比べ。線は探索の期（2020〜2023）の確率の分位で決め、本体の期で測る。

  <venv>/bin/python scripts/analysis/stage1-condition-search/alert.py
ルーキー戦＝節の名に「ルーキー」（kb_archive_venue_days・race_series、rookie-kb.json・rookie-main.json）。
"""
import json
import os
import sys

import numpy as np
import pandas as pd

sys.path.insert(0, os.path.dirname(__file__))
from hitrate import HAS56, OUT, boot, ehit, races_frame  # noqa: E402
from register import LAMBDA  # noqa: E402
from train_eval import PERMS, trifecta_probs  # noqa: E402

RATES = (0.10, 0.20, 0.30)  # 全レースのうちアラートを出す割合の目安（探索の期で確率の線に直す）


def rookie_keys():
    kb = {(r["d"][:10], int(r["v"])) for r in json.load(open(f"{OUT}/rookie-kb.json"))["rows"]}
    main = set()
    for r in json.load(open(f"{OUT}/rookie-main.json"))["rows"]:
        for d in pd.date_range(r["a"], r["b"]):
            main.add((d.strftime("%Y-%m-%d"), int(r["v"])))
    return kb | main


def prep(a, b, pred_file):
    pr = pd.read_pickle(f"{OUT}/{pred_file}").set_index("race_id")
    df = races_frame(a, b).join(pr[["p_full"]], how="inner")
    pos = np.stack(df["pos"])
    keep = np.array([(np.sort(p)[:3] == [1, 2, 3]).all() for p in pos]) & (df["refund"].fillna(0) == 0).to_numpy()
    df = df[keep]
    pos = np.stack(df["pos"]); nwr = np.stack(df["nwr"]); P = np.stack(df["p_full"])
    T = trifecta_probs(P, *LAMBDA)
    top3 = np.argsort(np.where(pos > 0, pos, 99), axis=1)[:, :3]
    has56 = ((top3 == 4) | (top3 == 5)).any(1)
    rk = rookie_keys()
    return dict(
        df=df, P=P, T=T, first=np.argmax(pos == 1, axis=1), has56=has56, collapse=np.argmax(pos == 1, axis=1) != 0,
        m56=T[:, HAS56].sum(1), n56=np.max(nwr[:, 4:6], 1), mcol=1 - P[:, 0], ncol=-(nwr[:, 0] - np.max(nwr[:, 1:], 1)),
        female=(df["n_female"] == 6).to_numpy(),
        rookie=np.array([(str(d)[:10], int(v)) in rk for d, v in zip(df["d"], df["v"])]),
        blocks=df.index.str[:13].to_numpy(), nwr=nwr, pos=pos)


def main():
    ex = prep("2020-01-01", "2023-12-31", "preds.pkl")
    mn = prep("2025-12-03", "2026-12-05", "preds-2025-12-03-2026-12-05.pkl")
    out = {}
    for key, y, ms, ns in (("5・6が3着内", "has56", "m56", "n56"), ("イン崩れ", "collapse", "mcol", "ncol")):
        print(f"\n== {key}（全体の率 探索 {ex[y].mean():.3f}・本体 {mn[y].mean():.3f}）")
        for rate in RATES:
            thr = np.quantile(ex[ms], 1 - rate)
            nthr = np.quantile(ex[ns], 1 - rate)
            for g in ("全体", "女子戦", "ルーキー戦"):
                m = np.ones(len(mn[y]), bool) if g == "全体" else mn["female" if g == "女子戦" else "rookie"]
                yy, s, n, b = mn[y][m], mn[ms][m], mn[ns][m], mn["blocks"][m]
                a, na = s >= thr, n >= nthr
                if a.sum() < 30:
                    print(f"  線 {rate:.0%} {g}: 件数不足 {a.sum()}"); continue
                lo, hi = boot(lambda i: yy[i][a[i]].mean() - yy[i].mean(), b, 500)
                print(f"  線 {rate:.0%}（確率 ≥ {thr:.3f}）{g}: アラート {a.sum()}/{m.sum()}R（{a.mean():.1%}）的中 {yy[a].mean():.1%}"
                      f" 対 全体 {yy.mean():.1%}（差 {yy[a].mean() - yy.mean():+.1%} [{lo:+.1%}, {hi:+.1%}]）"
                      f"｜素朴の同じ線: {na.sum()}R 的中 {yy[na].mean():.1%}")
                out[f"{key}/{rate}/{g}"] = dict(thr=thr, n=int(a.sum()), N=int(m.sum()), hit=yy[a].mean(), base=yy.mean(), naive_n=int(na.sum()), naive_hit=yy[na].mean())
        # 較正（本体の期、10分位）
        q = pd.qcut(mn[ms], 10, labels=False, duplicates="drop")
        cal = pd.DataFrame({"q": q, "p": mn[ms], "y": mn[y]}).groupby("q").agg(pred=("p", "mean"), actual=("y", "mean"), n=("y", "size"))
        print("  較正（本体の期の10分位: 予測の平均 → 実際）: " + "  ".join(f"{r.pred:.2f}→{r.actual:.2f}" for r in cal.itertuples()))
        out[f"{key}/calibration"] = cal.to_dict("records")
    # ルーキー戦の1着・3連単1点（hitrate と同じ比べ）
    print("\n== ルーキー戦（節の名）の的中の比べ")
    for name, d in (("探索", ex), ("本体", mn)):
        m = d["rookie"]
        first = d["first"][m]; P = d["P"][m]; T = d["T"][m]; b = d["blocks"][m]
        top3 = np.argsort(np.where(d["pos"][m] > 0, d["pos"][m], 99), axis=1)[:, :3]
        tri = np.array([PERMS.tolist().index(list(t)) for t in top3])
        p123 = int(np.where((PERMS == [0, 1, 2]).all(1))[0][0])
        h1, b1 = ehit(P, first), (first == 0).astype(float)
        h2, b2 = ehit(T, tri), (tri == p123).astype(float)
        l1 = boot(lambda i: h1[i].mean() - b1[i].mean(), b, 500)
        l2 = boot(lambda i: h2[i].mean() - b2[i].mean(), b, 500)
        print(f"  {name} {m.sum()}R: 1着 モデル {h1.mean():.1%} 対 1号艇 {b1.mean():.1%}（{h1.mean() - b1.mean():+.1%} [{l1[0]:+.1%}, {l1[1]:+.1%}]）"
              f"｜3連単1点 モデル {h2.mean():.2%} 対 1-2-3 {b2.mean():.2%}（[{l2[0]:+.2%}, {l2[1]:+.2%}]）"
              f"｜イン崩れ率 {d['collapse'][m].mean():.1%}・5・6が3着内 {d['has56'][m].mean():.1%}")
    json.dump(out, open(f"{OUT}/alert-result.json", "w"), ensure_ascii=False, indent=1, default=float)


if __name__ == "__main__":
    main()

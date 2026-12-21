"""5号艇・6号艇アラートは展示・気象・波で変わるか（記述だけ、判定にしない。オーナー 12/8）。

1. 同じ件数（その期の上位5%）でアラートを出したとき、3着内の率と AUC を FULL・E1・E2 で比べる
2. 今のアラート（FULL、探索の期の上位5%の線）を、波高と風の区分で分けたときの3着内の率
  <venv>/bin/python scripts/analysis/stage1-condition-search/exh_alert.py
入力は exh_model.py test が残した exh-preds-confirm.pkl・exh-preds-main.pkl と exh.json。出力は OUT_DIR/exh-alert.json
"""
import json
import os
import sys

import numpy as np
import pandas as pd

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from hitrate import auc  # noqa: E402
from register import LAMBDA  # noqa: E402
from rookie_top3 import top3_prob  # noqa: E402
from train_eval import race_matrix, trifecta_probs  # noqa: E402

OUT_DIR = os.environ.get("OUT_DIR", os.path.expanduser("~/.config/ryujin/private/ai-prediction/stage1"))
LINE = {5: 0.5939, 6: 0.5070}  # 今のアラートの線（探索の期の上位5%、alert-bands.json）
WSEC = {"calm_cross": "無風・横風", "tail": "追い風", "tail_strong": "強い追い風", "head": "向かい風", "head_strong": "強い向かい風"}


def frame(key):
    te = pd.read_pickle(f"{OUT_DIR}/exh-preds-{key}.pkl")
    pos = te.pivot(index="race_id", columns="boat", values="pos").reindex(columns=range(1, 7))
    ref = te.pivot(index="race_id", columns="boat", values="refund").reindex(columns=range(1, 7)).fillna(0)
    ok = ((pos == 1).sum(1) == 1) & ((pos == 2).sum(1) == 1) & ((pos == 3).sum(1) == 1) & (ref.sum(1) == 0)
    in3 = (pos[ok] <= 3).to_numpy()
    models = [c[2:] for c in te.columns if c.startswith("p_")]
    p3 = {m: top3_prob(trifecta_probs(race_matrix(te, f"p_{m}")[ok.to_numpy()], *LAMBDA)) for m in models}
    return pos.index[ok].to_numpy(), in3, p3


def main():
    exh = pd.DataFrame(json.load(open(f"{OUT_DIR}/exh.json"))).set_index("race_id")
    exh["wh"] = pd.to_numeric(exh["wh"], errors="coerce")
    out = {}
    for key in ("confirm", "main"):
        ids, in3, p3 = frame(key)
        res = {"races": int(len(ids))}
        print(f"\n== {key} {len(ids)}R")
        for b in (5, 6):
            y = in3[:, b - 1]
            for m, p in p3.items():
                s = p[:, b - 1]
                top = s >= np.quantile(s, 0.95)
                res[f"{b}号艇 {m}"] = dict(auc=float(auc(s, y)), top5_n=int(top.sum()), top5_rate=float(y[top].mean()))
                print(f" {b}号艇 {m}: AUC {auc(s, y):.3f}｜上位5% {top.sum()}R で3着内 {y[top].mean():.1%}（普段 {y.mean():.1%}）")
            # 今のアラート（FULL の線）を波高・風で分ける
            s = p3["FULL"][:, b - 1]
            al = s >= LINE[b]
            w = exh.reindex(ids)
            wave = pd.cut(w["wh"], [-1, 2, 5, 100], labels=["波 0〜2cm", "波 3〜5cm", "波 6cm〜"]).astype(str).to_numpy()
            wind = w["wsec"].map(WSEC).fillna("不明").to_numpy()
            for name, grp in (("波", wave), ("風", wind)):
                rows = {}
                for g in pd.unique(grp):
                    m = al & (grp == g)
                    base = (grp == g)
                    if m.sum() >= 30:
                        rows[g] = dict(n=int(m.sum()), rate=float(y[m].mean()), base=float(y[base].mean()))
                res[f"{b}号艇 今のアラート×{name}"] = rows
                print(f" {b}号艇 今のアラート×{name}: " + "｜".join(f"{g} {v['n']}R {v['rate']:.1%}（普段 {v['base']:.1%}）" for g, v in sorted(rows.items())))
        out[key] = res
    json.dump(out, open(f"{OUT_DIR}/exh-alert.json", "w"), ensure_ascii=False, indent=1)


if __name__ == "__main__":
    main()

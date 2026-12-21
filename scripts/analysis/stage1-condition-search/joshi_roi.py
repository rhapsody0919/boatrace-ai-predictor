"""女子戦の回収（記述）: 今の登録のモデルと女子戦の上積み GBM（joshi_model.py の C）で、固定の買い方の回収を比べる（オーナー 12/7「回収率も見てほしい」）。

事前登録の判定（joshi-model-prereg.md）の外の後からの記述。買い方は evaluate.py の bets の固定の5本と1号艇の単勝。幅は節の塊。
  <venv>/bin/python scripts/analysis/stage1-condition-search/joshi_roi.py
"""
import json
import os
import sys

import numpy as np
import pandas as pd

sys.path.insert(0, os.path.dirname(__file__))
from evaluate import bets, block_ci  # noqa: E402
from joshi_model import CANDS, build, fit_all, mat, period, series_block, softmax  # noqa: E402
from register import LAMBDA  # noqa: E402

OUT = os.path.expanduser("~/.config/ryujin/private/ai-prediction/stage1")
PICK = CANDS[2]


def run(label, d, model, races):
    ids = d["race_id"].to_numpy()[::6]
    df = races.loc[ids].reset_index()
    ok = df["fo"].map(lambda f: f is not None and len(f) >= 3 and all(x is not None for x in f[:3])).to_numpy()
    blk = series_block(d.iloc[::6][["v", "d", "sd"]].reset_index(drop=True))[ok]
    df = df[ok].reset_index(drop=True)
    print(f"\n== {label}: 女子戦 {len(df)}R")
    for name, P in (("今", softmax(mat(d, "lp"))[ok]), ("C 上積み", model(d)[ok])):
        res, _, _ = bets(df, P, *LAMBDA)
        out = []
        for k, (st, pay, _) in res.items():
            if name != "今" and k.startswith("基準"):
                continue
            roi, lo, hi = block_ci(pay, blk, st)
            out.append(f"{k} {roi * 100:.1f}［{lo * 100:.1f}, {hi * 100:.1f}］")
        print(f"  {name}: " + "｜".join(out))


def main():
    f = build()
    rows = json.load(open(f"{OUT}/races.json")) + json.load(open(f"{OUT}/main-2025-12-03-2026-12-05.json"))
    races = pd.DataFrame(rows).drop_duplicates("race_id").set_index("race_id")
    tr, tu = period(f, "train"), period(f, "tune")
    m1, _ = fit_all(tr)
    run("調整の期 2023（2020〜2022 で学ぶ）", tu, m1[PICK], races)
    m2, _ = fit_all(pd.concat([tr, tu], ignore_index=True))
    run("確認の期 2024-01-01〜2025-12-02", period(f, "confirm"), m2[PICK], races)
    run("本体の期 2025-12-03〜2026-12-05", period(f, "main"), m2[PICK], races)


if __name__ == "__main__":
    main()

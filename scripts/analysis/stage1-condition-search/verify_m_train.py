"""M の結論を覆しうる点の検証のうち、学び直しが要る物（本体の期の記述だけ。確認の期は使わない。オーナー 12/9「全ての検証をしてから次へ」）。

1. seed: M と FULL を seed 8・9 でも 2023 年までで学び、本体の期の差・線・帯の揺れを見る材料を作る
2. 出どころの差: kb（B ファイル）と本体（出走表）で意味が違う列を1つずつ抜いた M を学ぶ
   - w: kb は登録体重（整数）、本体は出走表の発走前の体重（小数。raceEntriesKbRestore.js の注）
   - b2・b2_rank: ボート2連率（0 の割合が kb 5.3%・本体 0.3%、rate-check.txt）
   - home: 支部（kb は B ファイル、本体は出走表）
3. 線の揺れ: seed 8・9 の M を 2022 年までで学び 2023 年を予測（seed 7 は m-preds-explore.pkl にある）
出力: OUT_DIR/verify-preds-main.pkl・verify-preds-2023.pkl（列 p_<名>）
  <venv>/bin/python scripts/analysis/stage1-condition-search/verify_m_train.py
"""
import os
import sys

import lightgbm as lgb
import pandas as pd

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from exh_model import fit  # noqa: E402
from more_model import CANDS, load  # noqa: E402
from train_eval import CUTOFF  # noqa: E402

OUT_DIR = os.environ.get("OUT_DIR", os.path.expanduser("~/.config/ryujin/private/ai-prediction/stage1"))
M = CANDS["M"]
VARIANTS = {
    "M8": (M, 8), "M9": (M, 9), "FULL8": (CANDS["FULL"], 8), "FULL9": (CANDS["FULL"], 9),
    "M_no_w": ([c for c in M if c != "w"], 7),
    "M_no_b2": ([c for c in M if c not in ("b2", "b2_rank")], 7),
    "M_no_home": ([c for c in M if c != "home"], 7),
}
KEEP = ["race_id", "d", "v", "boat", "pos", "refund", "fg", "rid"]


def main():
    df = load()
    tr = df[df["d"] < CUTOFF]
    mn = df[(df["d"] >= "2025-12-03") & (df["d"] <= "2026-12-05")].copy()
    mn["p_M7"] = lgb.Booster(model_file=f"{OUT_DIR}/more_model_M.txt").predict(mn[M])
    mn["p_FULL7"] = lgb.Booster(model_file=f"{OUT_DIR}/registered.txt").predict(mn[CANDS["FULL"]])
    for k, (cols, sd) in VARIANTS.items():
        mn[f"p_{k}"] = fit(tr, cols, sd).predict(mn[cols])
        print(f"本体の期 {k} 済み", flush=True)
    mn[[c for c in KEEP if c in mn] + [c for c in mn if c.startswith("p_")]].to_pickle(f"{OUT_DIR}/verify-preds-main.pkl")
    tr22 = df[df["d"] < "2023-01-01"]
    t23 = df[(df["d"] >= "2023-01-01") & (df["d"] < "2024-01-01")].copy()
    for sd in (8, 9):
        t23[f"p_M{sd}"] = fit(tr22, M, sd).predict(t23[M])
        print(f"2023 M{sd} 済み", flush=True)
    t23[[c for c in KEEP if c in t23] + [c for c in t23 if c.startswith("p_")]].to_pickle(f"{OUT_DIR}/verify-preds-2023.pkl")


if __name__ == "__main__":
    main()

"""段2: 年ごとに伸ばす窓で LightGBM の1着の確率を作り（基準と改善の2つ）、学習に使っていない年（2020〜2023）で測る。

確認の期（2024-01-01〜）は読まない（CUTOFF で切る）。3連単は Henery・Stern 型（2着 p^λ2、3着 p^λ3）。
  <venv>/bin/python scripts/analysis/stage1-condition-search/train_eval.py
出力: OUT_DIR/preds.pkl（レースごとの確率）と標準出力の要約。手順は非公開の手順書 ~/.config/ryujin/private/ai-prediction/2026-12-06/stage1-protocol.md、本番の使い道は docs/design/outer-boats-alert/plan.md
"""
import itertools
import os

import lightgbm as lgb
import numpy as np
import pandas as pd

OUT_DIR = os.environ.get("OUT_DIR", os.path.expanduser("~/.config/ryujin/private/ai-prediction/stage1"))
CUTOFF = pd.Timestamp("2024-01-01")  # これより後は確認の期。読まない
YEARS = [2020, 2021, 2022, 2023]
BASE = ["boat", "nwr", "nwr_minus_b1", "nwr_rank", "cls", "v"]
FULL = BASE + ["lwr", "m2", "age", "grade", "sd", "stage", "fixed_course", "female", "rookie", "days_since_debut", "maezuke", "form",
               "n_a1", "b1_cls", "gap_band", "race_maezuke_max_outer", "n_female", "n_rookie", "venue_boat", "rn"]
CAT = ["v", "venue_boat"]
PARAMS = dict(objective="binary", learning_rate=0.05, num_leaves=63, min_data_in_leaf=200, feature_fraction=0.8,
              bagging_fraction=0.8, bagging_freq=1, verbose=-1, seed=7)
PERMS = np.array(list(itertools.permutations(range(6), 3)))  # 120 通り（艇の添字 0..5）


def fit_predict(train: pd.DataFrame, test: pd.DataFrame, cols, rounds=400) -> np.ndarray:
    ds = lgb.Dataset(train[cols], (train["pos"] == 1).astype(int), categorical_feature=[c for c in CAT if c in cols])
    model = lgb.train(PARAMS, ds, num_boost_round=rounds)
    return model.predict(test[cols])


def race_matrix(df: pd.DataFrame, col: str) -> np.ndarray:
    """艇ごとの列 → (レース, 6)。レースの中で正規化"""
    m = df.pivot(index="race_id", columns="boat", values=col).reindex(columns=range(1, 7)).fillna(0).to_numpy()
    return m / m.sum(axis=1, keepdims=True)


def trifecta_probs(p: np.ndarray, l2: float, l3: float) -> np.ndarray:
    """(R,6) → (R,120)。Henery・Stern 型"""
    q2, q3 = p ** l2, p ** l3
    i, j, k = PERMS[:, 0], PERMS[:, 1], PERMS[:, 2]
    s2 = q2.sum(axis=1, keepdims=True) - q2[:, i]
    s3 = q3.sum(axis=1, keepdims=True) - q3[:, i] - q3[:, j]
    return p[:, i] * q2[:, j] / s2 * q3[:, k] / s3


def main():
    df = pd.read_pickle(f"{OUT_DIR}/features.pkl")
    df = df[df["d"] < CUTOFF].copy()
    out = []
    for y in YEARS:
        tr = df[df["d"] < f"{y}-01-01"]
        te = df[(df["d"] >= f"{y}-01-01") & (df["d"] < f"{y + 1}-01-01")].copy()
        te["p_base"] = fit_predict(tr, te, BASE)
        te["p_full"] = fit_predict(tr, te, FULL)
        pb, pf = race_matrix(te, "p_base"), race_matrix(te, "p_full")
        ids = te.pivot(index="race_id", columns="boat", values="p_base").index
        out.append(pd.DataFrame({"race_id": ids, "year": y, "p_base": list(pb), "p_full": list(pf)}))
        print(f"{y}: 学習 {tr['race_id'].nunique()}R → 予測 {len(ids)}R", flush=True)
    pd.concat(out).to_pickle(f"{OUT_DIR}/preds.pkl")


if __name__ == "__main__":
    main()

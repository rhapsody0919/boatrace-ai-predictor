"""段1b の材料: レースごとの条件の特徴（5・6号艇・6人の実力の構成・モーターの構成）と、当たりの組と払戻（単勝・3連単・3連複）の表。

探索の期（〜2023-12-31）だけを書く。特徴は features.pkl の発走前の値（過去の走は前月末まで）だけから作る。
  <venv>/bin/python scripts/analysis/stage1-condition-search/roi_table.py
出力: OUT_DIR/roi_table.pkl（1行1レース）
"""
import json
import os
import sys

import numpy as np
import pandas as pd

sys.path.insert(0, os.path.dirname(__file__))
from train_eval import CUTOFF  # noqa: E402

OUT_DIR = os.environ.get("OUT_DIR", os.path.expanduser("~/.config/ryujin/private/ai-prediction/stage1"))
CLS = {"A1": 4, "A2": 3, "B1": 2, "B2": 1}


def wide(df: pd.DataFrame, col: str) -> pd.DataFrame:
    w = df.pivot(index="race_id", columns="boat", values=col).reindex(columns=range(1, 7))
    w.columns = [f"{col}{b}" for b in range(1, 7)]
    return w


def race_features(f: pd.DataFrame) -> pd.DataFrame:
    f = f.assign(clsn=f["cls"].astype(float))  # features.pkl の cls は数（A1=4・A2=3・B1=2・B2=1）
    head = f.groupby("race_id")[["d", "v", "rn", "grade", "sd", "stage", "fg", "fixed_course"]].first()
    W = pd.concat([wide(f, c) for c in ("nwr", "lwr", "m2", "clsn", "maezuke", "form", "age")], axis=1)
    out = head.join(W)
    nwr, m2 = W[[f"nwr{b}" for b in range(1, 7)]].to_numpy(), W[[f"m2{b}" for b in range(1, 7)]].to_numpy()
    for name, M in (("nwr", nwr), ("m2", m2)):
        rank = (-np.nan_to_num(M, nan=-1)).argsort(1).argsort(1) + 1  # 1=最上位
        out[f"{name}_std"] = np.nanstd(M, 1)
        out[f"{name}_range"] = np.nanmax(M, 1) - np.nanmin(M, 1)
        out[f"{name}_in_minus_out"] = np.nanmean(M[:, :3], 1) - np.nanmean(M[:, 3:], 1)
        out[f"{name}_top_boat"] = rank.argmin(1) + 1
        out[f"{name}_rank1"] = rank[:, 0]
        out[f"{name}_rank5"] = rank[:, 4]
        out[f"{name}_rank6"] = rank[:, 5]
        out[f"{name}_56_minus_1"] = np.nanmax(M[:, 4:], 1) - M[:, 0]
        out[f"{name}_56_minus_234"] = np.nanmax(M[:, 4:], 1) - np.nanmax(M[:, 1:4], 1)
    out["n_a1"] = (W[[f"clsn{b}" for b in range(1, 7)]] == 4).sum(1)
    out["n_b2"] = (W[[f"clsn{b}" for b in range(1, 7)]] == 1).sum(1)
    out["a1_in_56"] = (W[["clsn5", "clsn6"]] == 4).sum(1)
    return out


def main():
    f = pd.read_pickle(f"{OUT_DIR}/features.pkl")
    end = pd.Timestamp(os.environ["ROI_END"]) if os.environ.get("ROI_END") else CUTOFF  # 芽A の確認だけ 2025-12-03 を渡す
    f = f[f["d"] < end]
    X = race_features(f)
    races = pd.DataFrame(json.load(open(f"{OUT_DIR}/races.json"))).set_index("race_id")
    y = races.loc[X.index, ["fo", "pw", "c3", "p3", "p3f", "rf"]]
    ok = y["fo"].map(lambda v: v is not None and len(v) >= 3 and all(x is not None for x in v[:3]))
    T = X.join(y)[ok.to_numpy()]
    T["win"] = T["fo"].map(lambda v: v[0])
    T["tri"] = T["fo"].map(lambda v: "-".join(map(str, v[:3])))
    T["trio"] = T["fo"].map(lambda v: "=".join(map(str, sorted(v[:3]))))
    T["refund"] = T["rf"].map(lambda v: sorted(v or []))
    T = T.drop(columns=["fo", "c3", "rf"])
    T.to_pickle(f"{OUT_DIR}/{os.environ.get('ROI_TABLE', 'roi_table.pkl')}")
    if os.environ.get("ROI_END"):
        print(f"{len(T)}R（確認の期を含むので結果の要約は出さない）")
        return
    print(f"{len(T)}R 年ごと {T['d'].dt.year.value_counts().sort_index().to_dict()} 欠け 単勝 {T['pw'].isna().sum()} 3連単 {T['p3'].isna().sum()} 3連複 {T['p3f'].isna().sum()}")
    print("5・6号艇の1着率", round(T["win"].isin([5, 6]).mean() * 100, 2), "3着内に5か6", round(T["tri"].str.contains("5|6").mean() * 100, 1))


if __name__ == "__main__":
    main()

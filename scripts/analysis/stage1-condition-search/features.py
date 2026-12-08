"""条件探し（段1・段2）の特徴: fetch.js の races.json・monthly.json から、艇ごとの発走前の特徴と着を1表にする。

過去の走から作る特徴（前付けの傾向・調子・女子・新人）は、レースの月の前月末までだけを使う（同じ月はそのレース自身を含むため）。
手順は非公開の手順書 ~/.config/ryujin/private/ai-prediction/2026-12-06/stage1-protocol.md、本番の使い道は docs/design/outer-boats-alert/plan.md。行は repo に入れず OUT_DIR に置く。
  <venv>/bin/python scripts/analysis/stage1-condition-search/features.py
"""
import json
import os

import numpy as np
import pandas as pd

OUT_DIR = os.environ.get("OUT_DIR", os.path.expanduser("~/.config/ryujin/private/ai-prediction/stage1"))
M0 = (2019, 4)  # 月の番号 0
MAIN = os.environ.get("MAIN")  # 例 2025-12-03-2026-12-05。与えると本体の期の main-*.json・monthly-*.json を足し、features-all.pkl に出す
CLS = {"A1": 4, "A2": 3, "B1": 2, "B2": 1}
GRADE = {"ippan": 0, "G3": 1, "G2": 2, "G1": 3, "SG": 4}


def month_index(ym: str) -> int:
    y, m = int(ym[:4]), int(ym[5:7])
    return (y - M0[0]) * 12 + (m - M0[1])


def stage_kind(st: str) -> int:
    """0 予選・一般 / 1 特選・選抜・ドリーム / 2 準優 / 3 優勝戦"""
    st = st or ""
    if "優勝戦" in st and "準" not in st:
        return 3
    if "準優" in st:
        return 2
    if any(k in st for k in ("特選", "特賞", "選抜", "ドリーム")):
        return 1
    return 0


def window_sums(monthly: pd.DataFrame, cols, lo: int, hi: int) -> pd.DataFrame:
    """選手×月の各値を、レースの月 m に対して [m-lo, m-hi] の月の和にした表（index: racer, month）。hi>=1 で同じ月を含まない"""
    n_month = monthly["mi"].max() + 2
    out = {}
    for c in cols:
        p = monthly.pivot_table(index="r", columns="mi", values=c, aggfunc="sum").reindex(columns=range(n_month), fill_value=0).fillna(0)
        cum = np.concatenate([np.zeros((len(p), 1)), p.to_numpy().cumsum(axis=1)], axis=1)  # cum[:, k] = 月 0..k-1 の和
        m = np.arange(n_month)
        a = np.clip(m - lo, 0, n_month)  # 窓の始まり（含む）
        b = np.clip(m - hi + 1, 0, n_month)  # 窓の終わりの次
        out[c] = pd.DataFrame(cum[:, b] - cum[:, a], index=p.index, columns=m).stack()
    df = pd.DataFrame(out)
    df.index.names = ["rid", "mi"]
    return df


def build() -> pd.DataFrame:
    races = json.load(open(f"{OUT_DIR}/races.json"))
    monthly = json.load(open(f"{OUT_DIR}/monthly.json"))
    if MAIN:  # 2025-12 は kb と本体の期に分かれて入るが、window_sums の pivot_table が和にする
        races += json.load(open(f"{OUT_DIR}/main-{MAIN}.json"))
        monthly += json.load(open(f"{OUT_DIR}/monthly-{MAIN}.json"))
    monthly = pd.DataFrame(monthly)
    for c in ("out_n", "out_in", "fin_n", "pts"):
        monthly[c] = pd.to_numeric(monthly[c]).fillna(0)
    monthly["mi"] = monthly["m"].map(month_index)

    rows = []
    for r in races:
        fo = r["fo"] or []
        rf = set(r["rf"] or [])
        for i, b in enumerate(r["bn"]):
            rows.append((r["race_id"], r["d"], r["v"], r["rn"], GRADE.get(r["g"], 0), r["sd"], stage_kind(r["st"]),
                         int("進入固定" in (r["st"] or "")), r["fg"], b, r["rid"][i], CLS.get(r["cls"][i], np.nan),
                         r["nwr"][i], r["lwr"][i] or np.nan, r["m2"][i], r["age"][i],
                         fo.index(b) + 1 if b in fo else 7, int(b in rf)))
    df = pd.DataFrame(rows, columns=["race_id", "d", "v", "rn", "grade", "sd", "stage", "fixed_course", "fg", "boat", "rid", "cls",
                                     "nwr", "lwr", "m2", "age", "pos", "refund"])
    df["d"] = pd.to_datetime(df["d"])
    df["mi"] = df["d"].dt.strftime("%Y-%m").map(month_index)

    # 女子: そのレースの日より前の女子戦に出た選手
    fem_first = df[df["fg"] == "female"].groupby("rid")["d"].min()
    df["female"] = (df["rid"].map(fem_first) < df["d"]).astype(int)
    # 新人: 初出が 2019-07-01 以降の選手の、初出からの日数（それより前に出ていた選手は欠損）
    first = df.groupby("rid")["d"].min()
    first = first[first >= "2019-07-01"]
    df["days_since_debut"] = (df["d"] - df["rid"].map(first)).dt.days
    df["rookie"] = (df["days_since_debut"] <= 730).astype(int)

    # 前付けの傾向（前月末までの6か月）・調子（直近3か月 − その前の6か月の着順点の平均）
    w6 = window_sums(monthly, ["out_n", "out_in"], 6, 1)
    w3 = window_sums(monthly, ["fin_n", "pts"], 3, 1)
    w9 = window_sums(monthly, ["fin_n", "pts"], 9, 4)
    key = pd.MultiIndex.from_arrays([df["rid"], df["mi"]])
    out_n = w6["out_n"].reindex(key).to_numpy()
    df["maezuke"] = np.where(out_n >= 10, w6["out_in"].reindex(key).to_numpy() / np.maximum(out_n, 1), np.nan)
    f3, p3 = w3["fin_n"].reindex(key).to_numpy(), w3["pts"].reindex(key).to_numpy()
    f9, p9 = w9["fin_n"].reindex(key).to_numpy(), w9["pts"].reindex(key).to_numpy()
    df["form"] = np.where((f3 >= 10) & (f9 >= 20), p3 / np.maximum(f3, 1) - p9 / np.maximum(f9, 1), np.nan)
    df.loc[df["mi"] < 9, "form"] = np.nan  # 窓が足りない月は欠損
    df.loc[df["mi"] < 6, "maezuke"] = np.nan

    # レースの中での相対
    g = df.groupby("race_id")
    df["nwr_rank"] = g["nwr"].rank(ascending=False, method="min")
    df["nwr_minus_b1"] = df["nwr"] - df["race_id"].map(df[df["boat"] == 1].set_index("race_id")["nwr"])
    df["n_a1"] = g["cls"].transform(lambda s: (s == 4).sum())
    df["b1_cls"] = df["race_id"].map(df[df["boat"] == 1].set_index("race_id")["cls"])
    top_out = df[df["boat"] >= 2].groupby("race_id")["nwr"].max()
    gap = (df["race_id"].map(df[df["boat"] == 1].set_index("race_id")["nwr"]) - df["race_id"].map(top_out)) * 100
    df["gap_band"] = np.clip(np.floor(gap.round() / 50), -8, 6)
    df["race_maezuke_max_outer"] = df["race_id"].map(df[df["boat"] >= 4].groupby("race_id")["maezuke"].max())
    df["n_female"] = g["female"].transform("sum")
    df["n_rookie"] = g["rookie"].transform("sum")
    df["venue_boat"] = df["v"] * 10 + df["boat"]
    return df


if __name__ == "__main__":
    out = build()
    out.to_pickle(f"{OUT_DIR}/{'features-all' if MAIN else 'features'}.pkl")
    miss = out[["maezuke", "form", "days_since_debut"]].isna().mean().round(3).to_dict()
    print(f"rows={len(out)} races={out['race_id'].nunique()} 欠損の割合={miss}")

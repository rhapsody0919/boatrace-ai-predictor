"""進入コース別の平均ST・前走からの日数の検証: 下ごしらえ（scripts/analysis/k-course-st-rest-days/prep.py）。
入力: work/runs.pkl（load_kb.py）。出力: work/rows.pkl
特徴量は全てその走より前の走だけから作る（shift してから集計）。そのレースの実進入・ST・着順は目的変数と「上限の参考」の引き当てにだけ使う
"""
import sys, numpy as np, pandas as pd
d = pd.read_pickle(sys.argv[1]); OUT = sys.argv[2]
d = d.dropna(subset=["racer_id"]).copy(); d["racer_id"] = d.racer_id.astype(int)
rk = pd.to_numeric(d["rank"], errors="coerce")
d["win"] = (rk == 1).astype(float); d["top2"] = rk.isin([1, 2]).astype(float); d["top3"] = rk.isin([1, 2, 3]).astype(float)
d["flying"] = d.is_flying.astype(float)
d["st"] = np.where(d.is_flying | d.is_late_start, np.nan, pd.to_numeric(d.start_timing, errors="coerce"))  # F・L は ST の平均から外す
d = d.sort_values(["racer_id", "race_date", "race_number"]).reset_index(drop=True)
g = d.groupby("racer_id", sort=False)
def past_roll(x, n, minp):
    """その走より前の n 走（x が値を持つ走だけでなく、全ての走の窓）の平均"""
    return x.groupby(d.racer_id).transform(lambda v: v.shift(1).rolling(n, min_periods=minp).mean())
d["st_r30"] = past_roll(d.st, 30, 24)  # 出走表の「平均ST（30走）」に当たる（窓は走の数、F・L は除いて平均）
d["st_exp"] = d.st.groupby(d.racer_id).transform(lambda v: v.shift(1).expanding(min_periods=10).mean())
d["n_st_prev"] = d.st.notna().groupby(d.racer_id).cumsum() - d.st.notna().astype(int)
# コースごと: そのコースに入った走（実進入）の ST だけで、直近 N 走（そのコースの走の数）と全部
CN = [5, 10, 20, 30]
for c in range(1, 7):
    m = (d.course == c) & d.st.notna()
    sub = d.loc[m, ["racer_id", "st"]]
    gs = sub.groupby("racer_id").st
    vals = {"exp": gs.transform(lambda v: v.expanding().mean()), "n": gs.cumcount() + 1}
    for n in CN:
        vals[f"r{n}"] = gs.transform(lambda v, n=n: v.rolling(n, min_periods=1).mean())
    for k, v in vals.items():
        full = pd.Series(np.nan, index=d.index); full.loc[sub.index] = v
        # その走自身を含まないよう1つずらし、その選手の中で前の値を引き継ぐ
        full = full.groupby(d.racer_id).transform(lambda s: s.shift(1).ffill())
        d[f"c{c}_{k}"] = full.fillna(0) if k == "n" else full
def pick(key, k):
    kk = pd.to_numeric(key, errors="coerce").fillna(0).astype(int).clip(0, 6).values
    arr = np.column_stack([np.full(len(d), np.nan)] + [d[f"c{c}_{k}"].values for c in range(1, 7)])
    return arr[np.arange(len(d)), kk]
for tag, key in [("b", d.boat_number), ("a", d.course)]:
    for k in ["exp", "n"] + [f"r{n}" for n in CN]:
        d[f"cs_{k}_{tag}"] = pick(key, k)
d = d.drop(columns=[f"c{c}_{k}" for c in range(1, 7) for k in ["exp", "n"] + [f"r{n}" for n in CN]])
# 前走からの日数（会場を問わない前の走）。前の走が同じ会場で2日以内なら同じ節
dd = pd.to_datetime(d.race_date)
d["gap"] = (dd - dd.groupby(d.racer_id).shift(1)).dt.days
d["same_meet"] = (d.venue_code == g.venue_code.shift(1)) & (d.gap <= 2)
# その日の2走目（同じ日の前の走）は gap=0
lastf = dd.where(d.flying == 1).groupby(d.racer_id).transform(lambda s: s.shift(1).ffill())
d["days_since_f"] = (dd - lastf).dt.days
d["first_date"] = g.race_date.transform("min")
d.to_pickle(OUT)
print("rows", len(d), "racers", d.racer_id.nunique(), "st nonnull", round(d.st.notna().mean(), 4))
print(d.gap.value_counts().sort_index().head(15).to_dict())

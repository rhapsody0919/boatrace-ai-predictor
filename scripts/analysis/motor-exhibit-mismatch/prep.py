"""母集団の絞り込み・レース内の順位・自前の90日のモーター2連率（世代で切る）。
使い方: python -I prep.py <runs.pkl> <out.pkl>"""
import sys, numpy as np, pandas as pd
d = pd.read_pickle(sys.argv[1])
d["race_id"] = d.race_date + "-" + d.venue_code.astype(str).str.zfill(2) + "-" + d.race_number.astype(str).str.zfill(2)
d["dt"] = pd.to_datetime(d.race_date)
d["absent"] = d.finish_raw.str.startswith("K")
d["top2_run"] = d["rank"].between(1, 2).astype(float)

# --- 世代の切り替え日の推定: 会場ごとに日ごとの「公式のモーター2連率が0の艇」の割合が 0.8 以上、かつ前の開催日が 0.2 未満
d["_z"] = (d.motor_2rate.fillna(-1) == 0).astype(float)
day = d.groupby(["venue_code", "dt"])._z.mean().rename("zero").reset_index()
day = day.sort_values(["venue_code", "dt"])
day["prev"] = day.groupby("venue_code").zero.shift(1)
gs = day[(day.zero >= 0.8) & (day.prev.fillna(0) < 0.2)][["venue_code", "dt"]]
gs.to_csv(sys.argv[2].replace(".pkl", "_genstarts.csv"), index=False)
print("generation starts detected", len(gs), gs.groupby("venue_code").size().to_dict())
d = d.sort_values(["venue_code", "dt"])
d["gen"] = 0
for v, g in gs.groupby("venue_code"):
    m = d.venue_code == v
    d.loc[m, "gen"] = np.searchsorted(np.sort(g.dt.values), d.loc[m, "dt"].values, side="right")

# --- 自前の90日: 同じ会場・同じ号機・同じ世代の前日までの90日の2連対率（欠場は数えない）
ran = d[~d.absent & d.motor_number.notna()]
daily = ran.groupby(["venue_code", "motor_number", "gen", "dt"]).agg(t2=("top2_run", "sum"), n=("top2_run", "size")).reset_index()
# ベクトル化: 鍵ごとの累積和と、(鍵, 日-90) の位置の二分探索。窓は [日-90, 日)（前日まで）
daily = daily.sort_values(["venue_code", "motor_number", "gen", "dt"]).reset_index(drop=True)
kid = daily.groupby(["venue_code", "motor_number", "gen"], sort=False).ngroup().values.astype(np.int64)
dn = (daily.dt - pd.Timestamp("2000-01-01")).dt.days.values.astype(np.int64)
comp = kid * 100000 + dn
ct2, cn = np.concatenate([[0], np.cumsum(daily.t2.values)]), np.concatenate([[0], np.cumsum(daily.n.values)])
hi = np.searchsorted(comp, comp, side="left"); lo = np.searchsorted(comp, kid * 100000 + dn - 90, side="left")
roll = daily[["venue_code", "motor_number", "gen", "dt"]].copy()
roll["t2"], roll["n"] = ct2[hi] - ct2[lo], cn[hi] - cn[lo]
d = d.merge(roll.rename(columns={"t2": "m90_t2", "n": "m90_n"}), on=["venue_code", "motor_number", "gen", "dt"], how="left")
d["m90_n"] = d.m90_n.fillna(0)
d["motor_own"] = np.where(d.m90_n > 0, d.m90_t2 / d.m90_n.replace(0, np.nan) * 100, d.motor_2rate)
d["motor_own_is_own"] = d.m90_n > 0

# --- 母集団: 欠場なしの6艇、必要な値が6艇そろう
need = ["ex_time", "motor_2rate", "boat_2rate", "course", "grade", "win_rate"]
g = d.groupby("race_id")
ok = (g.boat_number.transform("size") == 6) & (~g.absent.transform("any"))
for c in need:
    ok &= g[c].transform(lambda s: s.notna().all()) if False else d[c].notna().groupby(d.race_id).transform("all")
ok &= d.grade.isin(["A1", "A2", "B1", "B2"]).groupby(d.race_id).transform("all")
ok &= (d.ex_time > 6.0).groupby(d.race_id).transform("all") & (d.ex_time < 8.0).groupby(d.race_id).transform("all")
print("races all", d.race_id.nunique(), "kept", d.loc[ok, "race_id"].nunique())
d = d[ok].copy()
d["win"] = (d["rank"] == 1).astype(int); d["top2"] = d["rank"].between(1, 2).astype(int); d["top3"] = d["rank"].between(1, 3).astype(int)
# 順位（同値は平均）
d["m_rank"] = d.groupby("race_id").motor_2rate.rank(ascending=False, method="average")
d["mo_rank"] = d.groupby("race_id").motor_own.rank(ascending=False, method="average")
d["b_rank"] = d.groupby("race_id").boat_2rate.rank(ascending=False, method="average")
d["e_rank"] = d.groupby("race_id").ex_time.rank(ascending=True, method="average")
d["w_rank"] = d.groupby("race_id").win_rate.rank(ascending=False, method="min").astype(int)
tier = lambda r: np.select([r <= 2, r >= 5], ["上", "下"], "中")
for c, t in [("m_rank", "M"), ("mo_rank", "MO"), ("b_rank", "B"), ("e_rank", "E")]:
    d[t] = tier(d[c])
d["wr_band"] = pd.cut(d.win_rate, [-1, 4, 5, 6, 7, 99], labels=["<4", "4-5", "5-6", "6-7", "7+"]).astype(str)
d["month"] = d.race_date.str[:7]
d["half"] = np.where(d.race_date < "2023-07-01", "前半", "後半")
d["split"] = np.where(d.race_date < "2024-10-01", "train", "test")
d.drop(columns=["finish_raw", "b_motor_number", "b_boat_id"]).to_pickle(sys.argv[2])
print("rows", len(d), "races", d.race_id.nunique(), d.race_date.min(), d.race_date.max(), "own share", round(d.motor_own_is_own.mean(), 3))

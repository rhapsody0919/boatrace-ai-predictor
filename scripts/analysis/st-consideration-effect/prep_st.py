"""ST考察（安定率・出遅率・抜出・平均ST）の特徴量を K・B ファイルの走から作る。
入力: work/runs.pkl（load_kb.py の出力。公式 K・B ファイルの写し、本番 DB には繋がない）
出力: work/feat.pkl（試す期間の走ごとに、想定コース=艇番 の直近365日の値）
定義は src/utils/stConsideration.js に合わせる: F は基準・母数から外す（L は ST があれば入れる）、
差は1/1000秒の整数で比べる。安定 ST-最速<=0.05、出遅 >=0.10、抜出 内側の全艇の最速-自分>=0.07（実進入で内側）。
窓: 本番は 730 日前から（実質は実進入のある 2025-12-04 以降で約1年）。ここでは直近365日・その日より前の走。
"""
import sys, numpy as np, pandas as pd
W = sys.argv[1]
d = pd.read_pickle(f"{W}/runs.pkl")
d = d[d.course.notna()].copy()
d["course"] = d.course.astype(int)
d["st_ms"] = np.where(d.is_flying | d.start_timing.isna(), np.nan, np.round(pd.to_numeric(d.start_timing, errors="coerce") * 1000))
key = ["race_date", "venue_code", "race_number"]
d["best"] = d.groupby(key).st_ms.transform("min")
d = d.sort_values(key + ["course"])
cm = d.groupby(key).st_ms.cummin()
cm = cm.groupby([d[k] for k in key]).ffill()
d["inner_min"] = cm.groupby([d[k] for k in key]).shift(1)
v = d.st_ms.notna()
d["has_best"] = (v & d.best.notna()).astype(int)
d["stable"] = (v & ((d.st_ms - d.best) <= 50)).astype(int)
d["late"] = (v & ((d.st_ms - d.best) >= 100)).astype(int)
d["has_inner"] = (v & d.inner_min.notna() & (d.course > 1)).astype(int)
d["brk"] = (d.has_inner.astype(bool) & ((d.inner_min - d.st_ms) >= 70)).astype(int)
d["nst"] = v.astype(int); d["sst"] = d.st_ms.fillna(0)
print("L with ST", int((d.is_late_start & v).sum()), "F", int(d.is_flying.sum()))
# 選手×コース×日の合計 → 累積
agg = d[d.racer_id.notna()].groupby(["racer_id", "course", "race_date"])[["nst", "sst", "has_best", "stable", "late", "has_inner", "brk"]].sum().reset_index()
agg["race_date"] = pd.to_datetime(agg.race_date)
agg = agg.sort_values(["racer_id", "course", "race_date"])
cols = ["nst", "sst", "has_best", "stable", "late", "has_inner", "brk"]
for c in cols: agg["c_" + c] = agg.groupby(["racer_id", "course"])[c].cumsum()
# 試す走: 2023-10-01 以降、6艇とも走った（欠場なし）・1着が1艇
t = d[(d.race_date >= "2023-10-01")].copy()
t["race_date_dt"] = pd.to_datetime(t.race_date)
t["w1"] = (t["rank"] == 1).astype(int); g = t.groupby(key); t["nb"] = g.boat_number.transform("count"); t["nwin"] = g.w1.transform("sum")
t = t[(t.nb == 6) & (t.nwin == 1) & t.racer_id.notna()].copy()
t["acourse"] = t.course; t["course"] = t.boat_number.astype(int)  # 想定コース=艇番（画面の entryCourseOf と同じ）
def asof(q, dates_col):
    q = q.sort_values(dates_col)
    a = agg[["racer_id", "course", "race_date"] + ["c_" + c for c in cols]].sort_values("race_date")
    return pd.merge_asof(q, a, left_on=dates_col, right_on="race_date", by=["racer_id", "course"], allow_exact_matches=False, direction="backward", suffixes=("", "_a"))
t["d0"] = t.race_date_dt; t["d1"] = t.race_date_dt - pd.Timedelta(days=365)
t["rid"] = np.arange(len(t))
A = asof(t[["rid", "racer_id", "course", "d0"]], "d0").set_index("rid")
B = asof(t[["rid", "racer_id", "course", "d1"]], "d1").set_index("rid")
# d1 の前日まで（<d1）を引く。d1 の当日の走は窓に入る（< d0 かつ >= d1）
B2 = agg[["racer_id", "course", "race_date"] + ["c_" + c for c in cols]].copy()
for c in cols:
    t[c] = (A["c_" + c].reindex(t.rid).fillna(0).values - B["c_" + c].reindex(t.rid).fillna(0).values)
t["n"] = t.nst
t["stable_rate"] = np.where(t.has_best > 0, t.stable / t.has_best.replace(0, np.nan), np.nan)
t["late_rate"] = np.where(t.has_best > 0, t.late / t.has_best.replace(0, np.nan), np.nan)
t["brk_count"] = np.where(t.course > 1, t.brk, np.nan)
t["brk_rate"] = np.where((t.course > 1) & (t.has_inner > 0), t.brk / t.has_inner.replace(0, np.nan), np.nan)
t["avg_st"] = np.where(t.nst > 0, t.sst / t.nst.replace(0, np.nan) / 1000, np.nan)
t["win"] = (t["rank"] == 1).astype(int)
for c in ["win_rate", "global_2rate", "motor_2rate"]: t[c] = pd.to_numeric(t[c], errors="coerce")
keep = key + ["boat_number", "course", "acourse", "racer_id", "grade", "win_rate", "global_2rate", "motor_2rate", "win", "n", "has_inner",
              "stable_rate", "late_rate", "brk_count", "brk_rate", "avg_st"]
t[keep].to_pickle(f"{W}/feat.pkl")
print("rows", len(t), "races", len(t) // 6, "n>=6 share", round((t.n >= 6).mean(), 3))

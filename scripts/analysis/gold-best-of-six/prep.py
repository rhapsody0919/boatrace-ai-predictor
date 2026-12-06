"""金の枠（6艇の最良）の効き目の検証: 下ごしらえ（scripts/analysis/gold-best-of-six/prep.py）。
入力: <work>/runs.pkl（load_kb.py）。出力: <work>/rows.pkl
- 6艇がそろうレースだけ残し、1着（win）・3連対（top3）を作る。F・L・失格・転覆は着なし（0）
- 過去の走から作る指標は、そのレースの日より前の走だけで作る（時間の窓は closed="left"＝その日を含まない）。
  画面の定義は indicators.py に書く。公式の期別成績・自社の DB の値は K・B から近似した（近似の中身は各列の注釈）
"""
import sys
import numpy as np
import pandas as pd

d = pd.read_pickle(sys.argv[1])
OUT = sys.argv[2]
d = d[d.race_date >= "2021-01-01"].dropna(subset=["racer_id"]).copy()
d["racer_id"] = d.racer_id.astype(int)
d["race_id"] = d.race_date + "-" + d.venue_code.astype(str).str.zfill(2) + "-" + d.race_number.astype(str).str.zfill(2)
size = d.groupby("race_id").boat_number.transform("size")
nb = d.groupby("race_id").boat_number.transform("nunique")
d = d[(size == 6) & (nb == 6)].copy()
rk = pd.to_numeric(d["rank"], errors="coerce")
d = d[(rk == 1).groupby(d.race_id).transform("any")].copy()  # 不成立（1着なし）は外す
rk = pd.to_numeric(d["rank"], errors="coerce")
d["win"] = (rk == 1).astype(float)
d["top2"] = rk.isin([1, 2]).astype(float)
d["top3"] = rk.isin([1, 2, 3]).astype(float)
d["st"] = np.where(d.is_flying | d.is_late_start, np.nan, pd.to_numeric(d.start_timing, errors="coerce"))
d["dt"] = pd.to_datetime(d.race_date)
d["wakunari"] = d.course == d.boat_number
d = d.sort_values(["racer_id", "race_date", "race_number"]).reset_index(drop=True)


def roll_rows(val, keys, n, fn="mean"):
    """keys ごとに、その走より前の n 走（行の窓）の集計"""
    s = val.groupby(keys).shift(1)
    return getattr(s.groupby(keys).rolling(n, min_periods=1), fn)().reset_index(level=list(range(len(keys))), drop=True)


def roll_days(df, keys, cols, days):
    """keys ごとに、その日より前の days 日（その日を含まない）の合計。cols の和を返す"""
    tmp = df[keys + ["dt"] + cols].copy()
    tmp["_i"] = np.arange(len(tmp))
    tmp = tmp.dropna(subset=keys).sort_values(keys + ["dt"])  # キーの無い行（進入なし）は集計しない
    r = (tmp.set_index("dt").groupby(keys)[cols].rolling(f"{days}D", closed="left").sum())
    # 並びが tmp（keys・dt の順）と同じことに頼って行を戻すので、dt の一致を確かめる
    assert (r.index.get_level_values("dt").values == tmp.dt.values).all(), "roll_days の並びが崩れた"
    r = r.reset_index(drop=True)
    r.index = tmp.index
    return r.reindex(df.index).fillna(0)


rid = [d.racer_id]
# 平均ST（直近30走）: v16 の st_mean30。前日までの30走（F・L は平均から除くが窓に数える）。最低3走
d["st_m30"] = roll_rows(d.st, rid, 30)
d.loc[roll_rows(d.st.notna().astype(float), rid, 30, "sum") < 3, "st_m30"] = np.nan
# 平均ST「このコース」: 選手×枠番の直近30走のうち枠なりの走の ST（近似: 窓はその枠番の走30）。5走未満は st_m30 で埋め、6走未満は金なし
st_wk = d.st.where(d.wakunari)
key_cb = [d.racer_id, d.boat_number]
d["st_course"] = roll_rows(st_wk, key_cb, 30)
d["st_course_n"] = roll_rows(st_wk.notna().astype(float), key_cb, 30, "sum")
d.loc[d.st_course_n < 5, "st_course"] = d.st_m30
# 平均ST「会場」: この会場での直近30走。10走未満は金なし
key_cv = [d.racer_id, d.venue_code]
d["st_venue"] = roll_rows(d.st, key_cv, 30)
d["st_venue_n"] = roll_rows(d.st.notna().astype(float), key_cv, 30, "sum")

# 勝率の変化: 出走表の全国勝率 −（レース日の90〜104日前で一番新しい出走表の全国勝率）。差が0以下は金なし
wr = d[["racer_id", "dt", "win_rate"]].dropna().drop_duplicates(["racer_id", "dt"]).sort_values("dt")
look = d[["racer_id", "dt"]].copy()
look["key"] = look.dt - pd.Timedelta(days=90)
look = look.reset_index().sort_values("key")
m = pd.merge_asof(look, wr.rename(columns={"dt": "key", "win_rate": "wr_prev"}), on="key", by="racer_id",
                  direction="backward", tolerance=pd.Timedelta(days=14)).set_index("index").sort_index()
d["wr_prev"] = m.wr_prev
d["wr_delta"] = d.win_rate - m.wr_prev

# モーター2連率（自社の再計算に近い物）: 同じ会場・同じモーター番号の、前日までの90日の2連対率。走0は値なし
# 近似: 自社はモーターの世代（入れ替え）で窓を切るが、ここでは切っていない
d["one"] = 1.0
mot = roll_days(d, ["venue_code", "motor_number"], ["top2", "one"], 90)
d["motor_recalc"] = np.where(mot.one > 0, mot.top2 / mot.one.replace(0, np.nan) * 100, np.nan)

# 単勝回収率: 同じ艇番で出た過去180日の単勝の払戻 ÷ 購入（100円×走）。走0は値なし
d["pay"] = d.win_payout.fillna(0).where(d.win == 1, 0)
ret = roll_days(d, ["racer_id", "boat_number"], ["pay", "one"], 180)
d["ret180"] = np.where(ret.one > 0, ret.pay / (ret.one * 100) * 100, np.nan)
d["ret180_n"] = ret.one

# 想定コース1着率: 艇番と同じコースに実際に入った走の1着÷進入（公式の期別の直近3期の近似として540日）。注意の線（10/30/30/30/42/67走）未満は金なし
# 「艇番のコースに入った走」は実進入で数える: 選手×実進入のコースで集計し、艇番で引く
d["course_k"] = d.course
cc = d[["racer_id", "course_k", "dt", "win"]].copy()
cc["one"] = 1.0
agg = roll_days(cc, ["racer_id", "course_k"], ["win", "one"], 540)
d["c_win"], d["c_n"] = agg.win, agg.one
# 艇番のコースの値を引く（同じ選手・同じ日より前の、そのコースの最新の窓）
ref = d[["racer_id", "course_k", "dt", "c_win", "c_n"]].dropna(subset=["course_k"]).copy()
ref["course_k"] = ref.course_k.astype(int)
ref = ref.drop_duplicates(["racer_id", "course_k", "dt"], keep="first").sort_values("dt")
q = d[["racer_id", "boat_number", "dt"]].reset_index().rename(columns={"boat_number": "course_k"}).sort_values("dt")
# その日の窓（closed=left なので前日まで）を持つ行。同じ日に同じコースの走が無ければ直前の日の窓に、その日の走を足さない近似
q = pd.merge_asof(q, ref, on="dt", by=["racer_id", "course_k"], direction="backward").set_index("index").sort_index()
LINE = {1: 10, 2: 30, 3: 30, 4: 30, 5: 42, 6: 67}
d["course_rate"] = np.where(q.c_n > 0, q.c_win / q.c_n.replace(0, np.nan) * 100, np.nan)
d["course_rate_n"] = q.c_n
d["course_rate_ok"] = d.course_rate_n >= d.boat_number.map(LINE)

# 艇番1着率（直近365日）: 枠番での1着÷出走（実進入でない）。Nなし
bn = roll_days(d, ["racer_id", "boat_number"], ["win", "one"], 365)
d["boat_rate"] = np.where(bn.one > 0, bn.win / bn.one.replace(0, np.nan) * 100, np.nan)

# 展示タイムが単独最速だった過去の走の1着率（730日）。6走未満は金なし
et_min = d.groupby("race_id").exhibition_time.transform("min")
n_min = (d.exhibition_time == et_min).groupby(d.race_id).transform("sum")
d["fastest_ex"] = ((d.exhibition_time == et_min) & (n_min == 1)).astype(float)
d["win_fx"] = d.win * d.fastest_ex
fx = roll_days(d, ["racer_id"], ["win_fx", "fastest_ex"], 730)
d["fx_rate"] = np.where(fx.fastest_ex > 0, fx.win_fx / fx.fastest_ex.replace(0, np.nan) * 100, np.nan)
d["fx_n"] = fx.fastest_ex

# 今節: 選手ごとに、会場が変わるか2日以上空いたら新しい節
gap = d.dt - d.groupby("racer_id").dt.shift(1)
new_meet = (d.venue_code != d.groupby("racer_id").venue_code.shift(1)) | (gap > pd.Timedelta(days=1))
d["meet_id"] = new_meet.groupby(d.racer_id).cumsum()
km = [d.racer_id, d.meet_id]
# 今節の前走の展示タイム（同じモーター）。節の最初の走は値なし
prev_ex = d.groupby(km).exhibition_time.shift(1)
prev_mot = d.groupby(km).motor_number.shift(1)
d["meet_prev_ex"] = prev_ex.where(prev_mot == d.motor_number)
# 着順点 10-8-6-4-2-1（F・L・失格は0点で回数に入れる）
pts = pd.to_numeric(d["rank"], errors="coerce").map({1: 10, 2: 8, 3: 6, 4: 4, 5: 2, 6: 1}).fillna(0)
d["pts"] = pts
# 今節の平均着順点（前日まで）: 同じ節の前日までの走の平均。優勝戦・準優勝戦の日は付けない
day_pts = d.groupby([d.racer_id, d.meet_id, d.dt]).pts.agg(["sum", "size"]).groupby(level=[0, 1]).cumsum()
day_pts = day_pts.groupby(level=[0, 1]).shift(1)
d = d.join(day_pts.rename(columns={"sum": "mp_sum", "size": "mp_n"}), on=["racer_id", "meet_id", "dt"])
d["meet_avg_pts"] = d.mp_sum / d.mp_n
d.loc[d.stage.isin(["優勝戦", "準優勝戦"]), "meet_avg_pts"] = np.nan
# 今節の得点率（近似: 加点・事故の減点なし、同じ日の前の走も含む）。走数3未満は金なし
cs = d.groupby(km).pts.cumsum() - d.pts
cn = d.groupby(km).cumcount()
d["meet_score"] = np.where(cn > 0, cs / cn.replace(0, np.nan), np.nan)
d["meet_score_n"] = cn

# 自社集計の1着率・3連対率（直近90日、全国）。6走未満は金なし
r90 = roll_days(d, ["racer_id"], ["win", "top3", "one"], 90)
d["win90"] = np.where(r90.one > 0, r90.win / r90.one.replace(0, np.nan) * 100, np.nan)
d["top3_90"] = np.where(r90.one > 0, r90.top3 / r90.one.replace(0, np.nan) * 100, np.nan)
d["n90"] = r90.one

d = d.drop(columns=["one", "pay", "win_fx", "mp_sum", "mp_n"])
d.to_pickle(OUT)
print("rows", len(d), "races", d.race_id.nunique(), d.race_date.min(), d.race_date.max())
for c in ["st_m30", "st_course", "st_venue", "wr_delta", "motor_recalc", "ret180", "course_rate", "boat_rate", "fx_rate",
          "meet_prev_ex", "meet_avg_pts", "meet_score", "win90", "top3_90"]:
    print(c, round(d[c].notna().mean(), 3), round(d[c].median(), 3))

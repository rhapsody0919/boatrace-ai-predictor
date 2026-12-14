"""金の枠の効き目: 35指標の外にあった画面の金（2026-12-13 の棚卸し）を rows.pkl に足す（gold-best-of-six/prep_extra.py の案）。
入力: <work>/rows.pkl（prep.py）。出力: <work>/rows_extra.pkl
- 自社集計（基本情報の棒、src/components/race/basic-info/barValues.js・src/pure/basicInfoStats.js）:
  そのレースより前の走（同じ日の前のレースを含む）。直近3ヶ月＝レース日の90日前から、直近1ヶ月＝30日前から、今期＝5/1・11/1 から。
  走数6未満（平均ST は ST のある走6未満）の艇は比べない（barValues は bestOf の前に外す）。平均ST は小数2桁に丸めて比べる
- 過去の平均展示（分析の展示タイムの推移、RPC get_race_exhibition_trend、migration 229）: レース日の90日前から、このレースより前の走の展示タイムの平均。走数の下限なし
- 直近30走の1着率（思考アシストの札、scripts/ml/analogy/features.py の recent_win30）: 前日までの30走、着のある走5未満は値なし。丸めずに比べる
近似: 履歴は prep.py が残した行（6艇そろい・1着ありのレース、欠場を除く）だけで作る（prep.py の win90 と同じ）。級別（一般・SG/G1）の絞りは K・B にレースの格が無く作れない
"""
import sys
import numpy as np
import pandas as pd

d = pd.read_pickle(sys.argv[1])
OUT = sys.argv[2]
d = d.sort_values(["racer_id", "race_date", "race_number"]).reset_index(drop=True)
d["one"] = 1.0
d["st_ok"] = d.st.notna().astype(float)
d["st0"] = d.st.fillna(0.0)
d["ex_ok"] = d.exhibition_time.notna().astype(float)
d["ex0"] = d.exhibition_time.fillna(0.0)
COLS = ["win", "top2", "top3", "one", "st0", "st_ok"]


def window_sums(keys, cols, days):
    """keys ごとに、レース日の days 日前から前日までの合計＋同じ日の前の走の合計"""
    day = d.groupby(keys + ["dt"])[cols].sum().reset_index().sort_values(keys + ["dt"])
    r = day.set_index("dt").groupby(keys)[cols].rolling(f"{days}D", closed="left").sum().reset_index()
    prior = d[keys + ["dt"]].merge(r, on=keys + ["dt"], how="left")[cols].fillna(0).values
    same = (d.groupby(keys + ["dt"])[cols].cumsum() - d[cols]).values
    return pd.DataFrame(prior + same, columns=cols, index=d.index)


def term_start(dt):
    y, m = dt.dt.year, dt.dt.month
    return np.where(m >= 11, y * 100 + 11, np.where(m >= 5, y * 100 + 5, (y - 1) * 100 + 11))


d["term"] = term_start(d.dt)


def term_sums(keys, cols):
    g = d.groupby(keys + ["term"])[cols]
    return pd.DataFrame((g.cumsum() - d[cols]).values, columns=cols, index=d.index)


def put_rates(prefix, s):
    n, stn = s["one"], s["st_ok"]
    for m in ["win", "top2", "top3"]:
        d[f"{prefix}_{m}"] = np.where(n >= 6, s[m] / n.replace(0, np.nan) * 100, np.nan)
    d[f"{prefix}_st"] = np.where(stn >= 6, (s["st0"] / stn.replace(0, np.nan)).round(2), np.nan)


for scope, keys in [("nat", ["racer_id"]), ("loc", ["racer_id", "venue_code"])]:
    put_rates(f"own_{scope}_m3", window_sums(keys, COLS, 90))
    put_rates(f"own_{scope}_m1", window_sums(keys, COLS, 30))
    put_rates(f"own_{scope}_term", term_sums(keys, COLS))
    print(scope, flush=True)

ex = window_sums(["racer_id"], ["ex0", "ex_ok"], 90)
d["ex_avg90"] = np.where(ex.ex_ok > 0, ex.ex0 / ex.ex_ok.replace(0, np.nan), np.nan)
d["ex_avg90_n"] = ex.ex_ok

# recent_win30（features.py の _rolling_before と _first_of_day と同じ）
w = d["win"].where(pd.to_numeric(d["rank"], errors="coerce").notna())
prev = w.groupby(d.racer_id).shift(1)
roll = prev.groupby(d.racer_id).rolling(30, min_periods=5).mean().reset_index(level=0, drop=True).sort_index()
keys = [d.racer_id, d.race_date]
first = roll.where(d.groupby(keys).cumcount() == 0)
d["recent_win30"] = first.groupby(keys).transform("max")

d.to_pickle(OUT)
for c in [c for c in d.columns if c.startswith("own_")] + ["ex_avg90", "recent_win30", "local_2rate"]:
    print(c, round(d[c].notna().mean(), 3), round(d[c].median(), 3))

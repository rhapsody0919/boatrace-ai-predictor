"""5号艇・6号艇アラートの特徴量（M2）。研究の stage1-condition-search の features.py と more_model.py の load() の M の部分を、朝の1日分の入力で作る形に移した物。

正本は docs/design/outer-boats-alert/plan.md §2。研究の値と 1e-6 以内で一致することを手元で確かめた（PR 本文）。
入力（export.js が作る JSON の1日分。日付は "YYYY-MM-DD"）:
  races:          [{race_id, d, v, rn, g, sd, st, fg, bn[6], rid[6], cls[6], nwr[6], lwr[6], m2[6], age[6], br[6]}]（研究の races.json と同じ形＋支部 br）
  monthly:        [{r, m:"YYYY-MM", out_n, out_in, fin_n, pts}]（月ごとの集計。今日の月の行は窓の外で使わない）
  course_monthly: [{r, m, c, n, w1, t3, fl}]（月×コースの集計。直近12か月）
  st_all:         [{r, m, c, st_n, st_sum}]（月×コースの ST の集計。2019-04 から、st_n=0 の行も含む。窓の和を研究と同じ丸めの順で取るため）
  first_run:      {rid: 最初の走の日}（has_result の走、今日より前）
  first_female:   {rid: 最初の女子戦の日}（今日より前）
  recent:         [{rid, v, d, pos}]（今日の前の6日の走。着の無い走は pos=null か 7 で、0点で数える）
窓に走が無いときは c_n・f6・sr_n を 0、c_win・c_top3・st6・sr_pts を NaN にする。研究で c_n・f6 が NaN だった行（その選手の集計が全期間に無い）は 0 になる（既知の差、plan §2）。
"""
import numpy as np
import pandas as pd

CLS = {"A1": 4, "A2": 3, "B1": 2, "B2": 1}
GRADE = {"ippan": 0, "G3": 1, "G2": 2, "G1": 3, "SG": 4}
M0 = (2019, 4)  # 月の番号 0（研究と同じ）
DEBUT_FROM = pd.Timestamp("2019-07-01")  # これより前に初めて出た選手は days_since_debut を欠けにする（研究と同じ）
ROOKIE_DAYS = 730
PTS = {1: 10, 2: 8, 3: 6, 4: 4, 5: 2, 6: 1}
# 会場（場コード）→ 都道府県。支部の頭の2字と比べて地元を決める（研究の more_model.py の VENUE_PREF）
VENUE_PREF = {1: "群馬", 2: "埼玉", 3: "東京", 4: "東京", 5: "東京", 6: "静岡", 7: "愛知", 8: "愛知", 9: "三重", 10: "福井", 11: "滋賀", 12: "大阪",
              13: "兵庫", 14: "徳島", 15: "香川", 16: "岡山", 17: "広島", 18: "山口", 19: "山口", 20: "福岡", 21: "福岡", 22: "福岡", 23: "佐賀", 24: "長崎"}
FULL = ["boat", "nwr", "nwr_minus_b1", "nwr_rank", "cls", "v", "lwr", "m2", "age", "grade", "sd", "stage", "fixed_course", "female", "rookie",
        "days_since_debut", "maezuke", "form", "n_a1", "b1_cls", "gap_band", "race_maezuke_max_outer", "n_female", "n_rookie", "venue_boat", "rn"]
M2_COLS = FULL + ["home", "c_n", "c_win", "c_top3", "f6", "st6", "sr_pts", "sr_n"]  # 研究の M から w・b2・b2_rank を外した物
GBM_COLS = ["lp3", "boat", "nwr", "lwr", "cls", "m2", "days", "n_runs", "avg10", "avg30", "trend", "top3_20"]  # 成長モデルの列

OWN_COLS = ["p_n", "p_win", "p_top3", "p_dev"]  # 本人のコース別の成績。1着の木だけに足す（x_morning は34列のまま）
OWN_FACTS = ["course", "n", "win", "top3"]
OWN_MONTHS = 24


def month_index(ym: str) -> int:
    return (int(ym[:4]) - M0[0]) * 12 + (int(ym[5:7]) - M0[1])


def stage_kind(st) -> int:
    """0 予選・一般 / 1 特選・選抜・ドリーム / 2 準優 / 3 優勝戦"""
    st = st or ""
    if "優勝戦" in st and "準" not in st:
        return 3
    if "準優" in st:
        return 2
    return 1 if any(k in st for k in ("特選", "特賞", "選抜", "ドリーム")) else 0


def window_sums(rows: pd.DataFrame, cols, lo: int, hi: int, upto: int) -> pd.DataFrame:
    """選手×月の各値を、月 m に対して [m-lo, m-hi] の月の和にした表（index: rid, mi）。研究の features.py の window_sums と同じ。
    和は月 0（2019-04）からの累積和の差で取る。浮動小数の丸めの順まで研究にそろえるため（st_sum の最後の桁が木の分かれ目に当たる艇がある）"""
    if rows.empty:
        return pd.DataFrame(columns=list(cols), index=pd.MultiIndex.from_arrays([[], []], names=["rid", "mi"]), dtype=float)
    n_month = max(int(rows["mi"].max()), upto) + 2
    out = {}
    for c in cols:
        p = rows.pivot_table(index="r", columns="mi", values=c, aggfunc="sum").reindex(columns=range(n_month), fill_value=0).fillna(0)
        cum = np.concatenate([np.zeros((len(p), 1)), p.to_numpy().cumsum(axis=1)], axis=1)
        m = np.arange(n_month)
        a, b = np.clip(m - lo, 0, n_month), np.clip(m - hi + 1, 0, n_month)
        out[c] = pd.DataFrame(cum[:, b] - cum[:, a], index=p.index, columns=m).stack()
    df = pd.DataFrame(out)
    df.index.names = ["rid", "mi"]
    return df


def _monthly_frame(rows, cols) -> pd.DataFrame:
    """月の集計の表。研究の取得と同じ並び（月 → コース 1〜6・null）にそろえる（月の中の和の順を研究と同じにする）"""
    df = pd.DataFrame(rows, columns=["r", "m", *cols])
    for c in cols:
        df[c] = pd.to_numeric(df[c]) if c == "c" else pd.to_numeric(df[c]).fillna(0)
    df["mi"] = df["m"].map(month_index)
    order = df["c"].fillna(99) if "c" in df else 0
    return df.assign(_o=order).sort_values(["mi", "_o"], kind="stable").drop(columns="_o").reset_index(drop=True)


def entries(races) -> pd.DataFrame:
    rows = []
    for r in races:
        for i, b in enumerate(r["bn"]):
            rows.append((r["race_id"], r["d"], r["v"], r["rn"], GRADE.get(r["g"], 0), r["sd"], stage_kind(r["st"]), int("進入固定" in (r["st"] or "")),
                         r["fg"], b, r["rid"][i], CLS.get(r["cls"][i], np.nan), r["nwr"][i], r["lwr"][i] or np.nan, r["m2"][i], r["age"][i],
                         (r.get("br") or [None] * 6)[i]))
    df = pd.DataFrame(rows, columns=["race_id", "d", "v", "rn", "grade", "sd", "stage", "fixed_course", "fg", "boat", "rid", "cls", "nwr", "lwr",
                                     "m2", "age", "br"])
    for c in ("nwr", "lwr", "m2", "age", "sd"):
        df[c] = pd.to_numeric(df[c]).astype(float)
    df["d"] = pd.to_datetime(df["d"])
    return df


def debut_days(d: pd.Series, first: pd.Series) -> pd.Series:
    """初出（first と今日の小さい方）からの日数。初出が 2019-07-01 より前なら NaN"""
    f = pd.concat([pd.to_datetime(first), d], axis=1).min(axis=1)
    return (d - f).dt.days.where(f >= DEBUT_FROM)


def sr_window(df: pd.DataFrame, recent) -> pd.DataFrame:
    """同じ選手・同じ会場で、今日の前の6日の走の着順点の平均（sr_pts）と走数（sr_n）"""
    rc = pd.DataFrame(recent, columns=["rid", "v", "d", "pos"])
    rc["d"] = pd.to_datetime(rc["d"])
    rc["p"] = pd.to_numeric(rc["pos"]).map(PTS).fillna(0)
    out = []
    for (rid, v, d), _ in df.groupby(["rid", "v", "d"]):
        w = rc[(rc["rid"] == rid) & (rc["v"] == v) & (rc["d"] >= d - pd.Timedelta(days=6)) & (rc["d"] < d)]
        out.append((rid, v, d, float(len(w)), w["p"].sum() / len(w) if len(w) else np.nan))
    return pd.DataFrame(out, columns=["rid", "v", "d", "sr_n", "sr_pts"])


def build(inp: dict) -> pd.DataFrame:
    """1日分の入力から M2 の列を作る（1行1艇）"""
    df = entries(inp["races"])
    mi = df["d"].dt.strftime("%Y-%m").map(month_index)
    if mi.nunique() != 1:
        raise ValueError(f"1日分の入力に月が混じっている: {sorted(df['d'].dt.strftime('%Y-%m').unique())}")
    mi = int(mi.iloc[0])
    ff = pd.to_datetime(df["rid"].map(inp["first_female"] if inp["first_female"] else {}))
    df["female"] = (ff < df["d"]).astype(int)
    df["days_since_debut"] = debut_days(df["d"], df["rid"].map(inp["first_run"] if inp["first_run"] else {}))
    df["rookie"] = (df["days_since_debut"] <= ROOKIE_DAYS).astype(int)

    key = pd.MultiIndex.from_arrays([df["rid"], np.full(len(df), mi)])
    mo = _monthly_frame(inp["monthly"], ["out_n", "out_in", "fin_n", "pts"])
    w6, w3, w9 = window_sums(mo, ["out_n", "out_in"], 6, 1, mi), window_sums(mo, ["fin_n", "pts"], 3, 1, mi), window_sums(mo, ["fin_n", "pts"], 9, 4, mi)
    get = lambda w, c: w[c].reindex(key).fillna(0).to_numpy()  # noqa: E731
    out_n, f3, p3, f9, p9 = get(w6, "out_n"), get(w3, "fin_n"), get(w3, "pts"), get(w9, "fin_n"), get(w9, "pts")
    df["maezuke"] = np.where(out_n >= 10, get(w6, "out_in") / np.maximum(out_n, 1), np.nan)
    df["form"] = np.where((f3 >= 10) & (f9 >= 20), p3 / np.maximum(f3, 1) - p9 / np.maximum(f9, 1), np.nan)

    g = df.groupby("race_id")
    b1 = df[df["boat"] == 1].set_index("race_id")
    df["nwr_rank"] = g["nwr"].rank(ascending=False, method="min")
    df["nwr_minus_b1"] = df["nwr"] - df["race_id"].map(b1["nwr"])
    df["n_a1"] = g["cls"].transform(lambda s: (s == 4).sum())
    df["b1_cls"] = df["race_id"].map(b1["cls"])
    gap = (df["race_id"].map(b1["nwr"]) - df["race_id"].map(df[df["boat"] >= 2].groupby("race_id")["nwr"].max())) * 100
    df["gap_band"] = np.clip(np.floor(gap.round() / 50), -8, 6)
    df["race_maezuke_max_outer"] = df["race_id"].map(df[df["boat"] >= 4].groupby("race_id")["maezuke"].max())
    df["n_female"] = g["female"].transform("sum")
    df["n_rookie"] = g["rookie"].transform("sum")
    df["venue_boat"] = df["v"] * 10 + df["boat"]

    df["home"] = (df["br"].fillna("").str[:2] == df["v"].map(VENUE_PREF).fillna("--")).astype(int)
    df.loc[df["br"].isna(), "home"] = np.nan
    cm = _monthly_frame(inp["course_monthly"], ["c", "n", "w1", "t3", "fl"])
    df["c_n"], df["c_win"], df["c_top3"] = 0.0, np.nan, np.nan
    for c in range(1, 7):
        sel = (df["boat"] == c).to_numpy()
        if not (cm["c"] == c).any():
            continue
        w = window_sums(cm[cm["c"] == c], ["n", "w1", "t3"], 12, 1, mi).reindex(key)
        n = w["n"].fillna(0).to_numpy()
        df.loc[sel, "c_n"] = n[sel]
        df.loc[sel, "c_win"] = np.where(n >= 5, w["w1"].to_numpy() / np.maximum(n, 1), np.nan)[sel]
        df.loc[sel, "c_top3"] = np.where(n >= 5, w["t3"].to_numpy() / np.maximum(n, 1), np.nan)[sel]
    w6s = window_sums(_monthly_frame(inp["st_all"], ["c", "st_n", "st_sum"]), ["st_n", "st_sum"], 6, 1, mi)
    st_n = get(w6s, "st_n")
    df["f6"] = get(window_sums(cm, ["fl"], 6, 1, mi), "fl")
    df["st6"] = np.where(st_n >= 10, get(w6s, "st_sum") / np.maximum(st_n, 1), np.nan)
    df = df.merge(sr_window(df, inp["recent"]), on=["rid", "v", "d"], how="left")
    return df


def own_course(df: pd.DataFrame, st_all: list, table: dict, weight: float) -> tuple | None:
    """艇番と同じコースに進入した走の成績。窓は24か月前の月の1日〜前日。df は build の返り（艇番の順）、table は級→艇番→[1着率, 3着内率] の平均。
    返り値は、木に入れる (行, OWN_COLS)（級の平均へ weight 走ぶん寄せた値。画面に出さない）と、数えた回数 (行, OWN_FACTS)。RPC の返りに回数が無い（マイグレーション前）なら None"""
    if not st_all or not all(k in st_all[0] for k in ("fin_n", "w1", "t3")):
        return None
    mi = month_index(df["d"].iloc[0].strftime("%Y-%m"))
    sa = _monthly_frame(st_all, ["c", "fin_n", "w1", "t3"])
    sa = sa[(sa["mi"] >= mi - OWN_MONTHS) & (sa["mi"] <= mi)]
    s = sa.groupby(["r", "c"])[["fin_n", "w1", "t3"]].sum().reindex(pd.MultiIndex.from_arrays([df["rid"], df["boat"]])).fillna(0).to_numpy(float)
    avg = np.array([table[str(int(c))][str(int(b))] for c, b in zip(df["cls"], df["boat"])], float)
    n, win, top3 = s.T
    p_win = (win + weight * avg[:, 0]) / (n + weight)
    facts = np.column_stack([df["boat"].to_numpy(), n, win, top3]).astype(int)
    return np.column_stack([n, p_win, (top3 + weight * avg[:, 1]) / (n + weight), p_win - avg[:, 0]]), facts


def history(f: pd.DataFrame) -> pd.DataFrame:
    """選手ごとに前日までの走から成長の特徴を作る（研究の rookie_growth.py の history() と同じ）。
    f は has_result の走と今日の走（pos は NaN でよい）。index は (race_id, boat)"""
    h = f[["rid", "d", "rn", "race_id", "boat", "pos"]].sort_values(["rid", "d", "rn"]).copy()
    h["p"] = h["pos"].clip(upper=6).astype(float)  # 7（失格・欠場など）は最下位と同じに数える
    h["t3"] = (h["pos"] <= 3).astype(float)
    g = h.groupby("rid")
    prev, prev_t3 = g["p"].shift(1), g["t3"].shift(1)
    h["n_runs"] = g.cumcount()
    h["avg10"] = prev.groupby(h["rid"]).transform(lambda s: s.rolling(10, min_periods=5).mean())
    h["avg30"] = prev.groupby(h["rid"]).transform(lambda s: s.rolling(30, min_periods=15).mean())
    prior30 = prev.groupby(h["rid"]).transform(lambda s: s.shift(30).rolling(30, min_periods=15).mean())
    h["trend"] = h["avg30"] - prior30
    h["top3_20"] = prev_t3.groupby(h["rid"]).transform(lambda s: s.rolling(20, min_periods=10).mean())
    cols = ["n_runs", "avg10", "avg30", "trend", "top3_20"]
    h[cols] = h.groupby(["rid", "d"])[cols].transform("first")  # 同じ日の2走目以降も前日までの値にそろえる
    return h.set_index(["race_id", "boat"])[cols]

"""2回目の列の追加: 2人の間の対戦の歴・同じ支部・年齢の相対（事前登録 ~/.config/ryujin/private/ai-prediction/2026-12-09/round2-prereg.md の審査の反映）。

対戦の歴（ライバル）: 腕の差から見込んだ先着を超えた分。
- 組 (i, j) の対戦ごとに 残差 = [i が j に先着] − 見込み。見込みはロジスティック（全国勝率の差・艇番の組）で、2019-04〜2019-12 の対戦だけで当てる
- 窓は 24 か月・前日まで（同じ日の走は全部除く）。2021-04-01 より前のレースは欠け
- 歴には返還のあるレースを入れない。着の無い同士は数えない（どちらかに着があれば、着の無い方を後ろとする）
- 和は 0 へ a=10 回分縮める: shrunk = 残差の和 / (回数 + 10)
列: h2h_b1（1号艇との）・h2h_in（内の隣の艇との）・h2h_top（6人で全国勝率の最も高い相手との）・h2h_sum（5人の縮めた値の和）・h2h_n（5人との回数の和）・
    h2h_raw（比べる相手: 5人との生の先着率を 0.5 へ縮めた値）
同じ支部: same_br・same_br_b1・same_br_in。年齢: age_rank・age_minus_b1
出力: OUT_DIR/r2-features.pkl
  <venv>/bin/python scripts/analysis/stage1-condition-search/r2_features.py
"""
import json
import os

import numpy as np
import pandas as pd
from sklearn.linear_model import LogisticRegression

OUT_DIR = os.environ.get("OUT_DIR", os.path.expanduser("~/.config/ryujin/private/ai-prediction/stage1"))
SHRINK = 10.0
WINDOW = pd.Timedelta(days=730)
FIT_END = pd.Timestamp("2020-01-01")  # 見込みを当てる期の終わり（含まない）
FIRST = pd.Timestamp("2021-04-01")  # 窓が足りる最初の日


def pairs(df: pd.DataFrame) -> pd.DataFrame:
    a = df[["race_id", "d", "boat", "rid", "pos", "nwr", "refund_race"]].dropna(subset=["rid"])
    m = a.merge(a[["race_id", "boat", "rid", "pos", "nwr"]], on="race_id", suffixes=("", "_j"))
    m = m[m["boat"] != m["boat_j"]].copy()
    m["key"] = m["rid"].astype(np.int64) * 100000 + m["rid_j"].astype(np.int64)
    m["counted"] = ~m["refund_race"] & ~((m["pos"] >= 7) & (m["pos_j"] >= 7))
    m["win"] = (m["pos"] < m["pos_j"]).astype(float)
    return m


def expected(m: pd.DataFrame) -> np.ndarray:
    X = lambda t: np.column_stack([np.nan_to_num(t["nwr"] - t["nwr_j"]), pd.get_dummies(t["boat"] * 10 + t["boat_j"]).reindex(  # noqa: E731
        columns=[i * 10 + j for i in range(1, 7) for j in range(1, 7) if i != j], fill_value=0).to_numpy(float)])
    fit = m[m["counted"] & (m["d"] < FIT_END)]
    lr = LogisticRegression(max_iter=500).fit(X(fit), fit["win"])
    print(f"見込み: {len(fit)} 組で当てた（2019-04〜2019-12）", flush=True)
    out = np.empty(len(m))
    for s in range(0, len(m), 2_000_000):
        out[s:s + 2_000_000] = lr.predict_proba(X(m.iloc[s:s + 2_000_000]))[:, 1]
    return out


def prior(m: pd.DataFrame) -> pd.DataFrame:
    """組ごとに、窓 [d−730日, d) の対戦の回数・残差の和・先着の和"""
    h = m[m["counted"]].groupby(["key", "d"]).agg(n=("win", "size"), r=("res", "sum"), w=("win", "sum")).reset_index().sort_values(["d", "key"])
    g = h.sort_values(["key", "d"]).groupby("key")
    h = h.sort_values(["key", "d"])
    for c in ("n", "r", "w"):
        h[f"c{c}"] = g[c].cumsum()
    h = h.sort_values("d")
    q = m[["race_id", "boat", "boat_j", "key", "d"]].sort_values("d")
    cols = ["key", "d", "cn", "cr", "cw"]
    a = pd.merge_asof(q, h[cols], on="d", by="key", allow_exact_matches=False)  # d より前の累積
    q2 = q.assign(d0=q["d"] - WINDOW).sort_values("d0")
    b = pd.merge_asof(q2, h[cols].rename(columns={"d": "d0"}), on="d0", by="key", allow_exact_matches=False)
    a = a.set_index(["race_id", "boat", "boat_j"])
    b = b.set_index(["race_id", "boat", "boat_j"]).reindex(a.index)
    out = pd.DataFrame({c: a[f"c{c}"].fillna(0) - b[f"c{c}"].fillna(0) for c in ("n", "r", "w")}, index=a.index).reset_index()
    assert (out["n"] >= -1e-9).all()
    return out


def main():
    df = pd.read_pickle(f"{OUT_DIR}/features-all.pkl")
    assert not df.duplicated(["race_id", "boat"]).any(), "kb と本体の race_id が重なる"
    df["refund_race"] = df["race_id"].map(df.groupby("race_id")["refund"].max() > 0)
    cache = f"{OUT_DIR}/r2-h2h.pkl"
    if os.path.exists(cache):
        f = pd.read_pickle(cache)
    else:
        f = h2h(df)
        f.to_pickle(cache)
    out = base_cols(df).merge(f, on=["race_id", "boat"], how="left")
    finish(out)


def h2h(df):
    m = pairs(df)
    m["res"] = m["win"] - expected(m)
    p = prior(m).merge(m[["race_id", "boat", "boat_j", "nwr_j", "d"]], on=["race_id", "boat", "boat_j"])
    p["s"] = p["r"] / (p["n"] + SHRINK)
    p["raw"] = (p["w"] + 0.5 * SHRINK) / (p["n"] + SHRINK)
    top = p.loc[p.groupby(["race_id", "boat"])["nwr_j"].idxmax().dropna()]
    g = p.groupby(["race_id", "boat"])
    f = pd.DataFrame({"h2h_sum": g["s"].sum(), "h2h_n": g["n"].sum(), "_w": g["w"].sum()})
    f["h2h_raw"] = (f["_w"] + 0.5 * SHRINK) / (f["h2h_n"] + SHRINK)
    f["h2h_b1"] = p[p["boat_j"] == 1].set_index(["race_id", "boat"])["s"]
    f["h2h_in"] = p[p["boat_j"] == p["boat"] - 1].set_index(["race_id", "boat"])["s"]
    f["h2h_top"] = top.set_index(["race_id", "boat"])["s"]
    return f.drop(columns="_w").reset_index()


def base_cols(df):
    br = [(r["race_id"], b + 1, x) for r in json.load(open(f"{OUT_DIR}/more.json")) for b, x in enumerate((r["br"] or [])[:6])]
    br = pd.DataFrame(br, columns=["race_id", "boat", "br"])
    br["br"] = br["br"].where(br["br"].astype(str).str.len() > 0)
    base = df[["race_id", "boat", "age", "d"]].merge(br, on=["race_id", "boat"], how="left")
    cnt = base.groupby(["race_id", "br"])["boat"].transform("size")
    base["same_br"] = np.where(base["br"].notna(), cnt - 1, np.nan)
    by = base.set_index(["race_id", "boat"])["br"]
    for lab, other in (("b1", lambda t: pd.Series(1, index=t.index)), ("in", lambda t: t["boat"] - 1)):
        ob = by.reindex(pd.MultiIndex.from_arrays([base["race_id"], other(base)])).to_numpy()
        ok = base["br"].notna().to_numpy() & pd.notna(ob) & (other(base) != base["boat"]) & (other(base) >= 1)
        base[f"same_br_{lab}"] = np.where(ok, (base["br"].to_numpy() == ob).astype(float), np.nan)
    base["age_rank"] = base.groupby("race_id")["age"].rank(method="min")
    base["age_minus_b1"] = np.where(base["boat"] == 1, np.nan, base["age"] - base["race_id"].map(base[base["boat"] == 1].set_index("race_id")["age"]))
    return base.drop(columns=["age", "br"])


def finish(out):
    h2h = ["h2h_sum", "h2h_n", "h2h_raw", "h2h_b1", "h2h_in", "h2h_top"]
    out.loc[out["d"] < FIRST, h2h] = np.nan
    out.drop(columns="d").to_pickle(f"{OUT_DIR}/r2-features.pkl")
    y = out["d"].dt.year
    print("年ごとの h2h_n の中央値・h2h_b1 の欠け・same_br の欠け・h2h_sum の標準偏差: " + "  ".join(
        f"{k} {v['n']:.0f}/{v['b1']:.1%}/{v['br']:.1%}/{v['sd']:.3f}" for k, v in out.assign(y=y).groupby("y").agg(
            n=("h2h_n", "median"), b1=("h2h_b1", lambda c: c.isna().mean()), br=("same_br", lambda c: c.isna().mean()), sd=("h2h_sum", "std")).iterrows()))


if __name__ == "__main__":
    main()

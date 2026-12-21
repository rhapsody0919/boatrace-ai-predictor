"""2回目の列の追加の dev: M2 に列の群を1つずつ足し、伸ばす窓 2020〜2023 で1着の log loss が良くなるかを見る。

事前登録は非公開の ~/.config/ryujin/private/ai-prediction/2026-12-09/round2-prereg.md（審査の反映と 12/10 の追記）。
群: 対戦・同じ支部・年齢・会場×季節（朝の層、元は M2）、会場×風波（展示の後の層、元は M2＋EX＋WX）
関門（審査 12/10）: seed 7・8・9 の平均で、群ごとに効きを測れる年（EVAL_YEARS）だけを合わせた日×場の塊の95%の上端 < 0、
かつ測れる年が3年以上なら負でない年は1年まで、2年なら2年とも負。測れない年・記述の群（DESC）は関門に使わない
  M_DROP=w,b2,b2_rank <venv>/bin/python scripts/analysis/stage1-condition-search/r2_dev.py
出力: OUT_DIR/r2-dev.json・r2-dev.txt（数は repo に入れない）
"""
import hashlib
import json
import os
import subprocess
import sys
from datetime import datetime, timezone

import numpy as np
import pandas as pd

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from exh_model import EX, WX, fit, scores  # noqa: E402
from more_model import ADD, load  # noqa: E402
from train_eval import CUTOFF, FULL  # noqa: E402

OUT_DIR = os.environ.get("OUT_DIR", os.path.expanduser("~/.config/ryujin/private/ai-prediction/stage1"))
YEARS = [2020, 2021, 2022, 2023]
SEEDS = [7, 8, 9]
RNG = np.random.default_rng(20261210)
M2 = FULL + ADD
MX2 = M2 + EX + WX
GROUPS = {
    "h2h": (M2, ["h2h_b1", "h2h_in", "h2h_top", "h2h_sum", "h2h_n"]),
    "br": (M2, ["same_br", "same_br_b1", "same_br_in"]),
    "age": (M2, ["age_rank", "age_minus_b1"]),
    "vseason": (M2, ["vs_win", "vs_top3"]),
    "vwind": (MX2, ["vw_win", "vw_top3"]),
}
# 学習の行にその群の値がある年だけ（2019-04 始まり: 前年までの率は 2020 年の学習で全部欠け、対戦は 2021-04 より前が欠け）
EVAL_YEARS = {"h2h": [2022, 2023], "vseason": [2021, 2022, 2023], "vwind": [2021, 2022, 2023], "br": YEARS, "age": YEARS}
# 記述だけ（関門に使わない）: 生の先着率・月を1列足すだけ
DESC = {"h2h_raw": (M2, ["h2h_raw"]), "month": (M2, ["mon"])}
LOG = []


def say(s):
    print(s, flush=True)
    LOG.append(s)


def prior_rates(df: pd.DataFrame, keys: list, a: float, prefix: str) -> pd.DataFrame:
    """keys ごとの、その年より前の年だけの1着率・3着内率。会場×艇番へ a 走分縮める（漏れを防ぐため年で区切る）"""
    t = df[["race_id", "boat", "v", "y", "pos", *[k for k in keys if k not in ("v", "boat")]]].copy()
    t["w1"], t["t3"] = (t["pos"] == 1).astype(float), (t["pos"] <= 3).astype(float)
    out = []
    for y in sorted(t["y"].unique()):
        past = t[t["y"] < y]
        cur = t[t["y"] == y][list(dict.fromkeys(["race_id", "boat", *keys]))]
        if past.empty:
            cur[f"{prefix}_win"], cur[f"{prefix}_top3"] = np.nan, np.nan
            out.append(cur[["race_id", "boat", f"{prefix}_win", f"{prefix}_top3"]])
            continue
        base = past.groupby(["v", "boat"])[["w1", "t3"]].mean().rename(columns={"w1": "bw", "t3": "bt"})
        cell = past.groupby(keys)[["w1", "t3"]].agg(["sum", "count"])
        cell.columns = ["w_s", "w_n", "t_s", "t_n"]
        c = cur.merge(cell.reset_index(), on=keys, how="left").merge(base.reset_index(), on=["v", "boat"], how="left")
        n = c["w_n"].fillna(0)
        c[f"{prefix}_win"] = (c["w_s"].fillna(0) + a * c["bw"]) / (n + a)
        c[f"{prefix}_top3"] = (c["t_s"].fillna(0) + a * c["bt"]) / (n + a)
        out.append(c[["race_id", "boat", f"{prefix}_win", f"{prefix}_top3"]])
    return pd.concat(out)


def build() -> pd.DataFrame:
    df = load()
    df = df[df["d"] < CUTOFF].copy()
    df["y"], df["mon"] = df["d"].dt.year, df["d"].dt.month
    r2 = pd.read_pickle(f"{OUT_DIR}/r2-features.pkl")
    df = df.merge(r2, on=["race_id", "boat"], how="left")
    df = df.merge(prior_rates(df, ["v", "mon", "boat"], 200, "vs"), on=["race_id", "boat"], how="left")
    for c in ("ws", "wh"):
        v = df[c].dropna()
        assert (v == v.round()).all(), f"{c} に小数がある。帯の区切りを決め直す"
    df["wsb"] = pd.cut(df["ws"], [-1, 2, 4, 99], labels=False)
    df["whb"] = pd.cut(df["wh"], [-1, 2, 5, 999], labels=False)
    df["wcat"] = (df["wsec"] * 100 + df["wsb"] * 10 + df["whb"]).fillna(-1).astype(int)
    vw = prior_rates(df, ["v", "wcat", "boat"], 100, "vw")
    df = df.merge(vw, on=["race_id", "boat"], how="left")
    # 気象の欠けた行は、前の年までの会場×艇番の全体の率にする（事前登録の審査）
    vb = prior_rates(df, ["v", "boat"], 0, "vb")
    df = df.merge(vb, on=["race_id", "boat"], how="left")
    miss = df["wcat"] == -1
    df.loc[miss, "vw_win"], df.loc[miss, "vw_top3"] = df.loc[miss, "vb_win"], df.loc[miss, "vb_top3"]
    say("年ごとの vs_win−vb_win の標準偏差: " + "  ".join(f"{y} {v:.4f}" for y, v in (df["vs_win"] - df["vb_win"]).groupby(df["y"]).std().items()))
    cell = df[df["wcat"] >= 0].groupby(["v", "wcat", "boat"]).size()
    say(f"wcat のセル: {len(cell)} 個、走数 <100 のセル {(cell < 100).mean():.1%}・中央値 {cell.median():.0f}")
    say("年ごとの欠け（h2h_sum・same_br・vs_win・vw_win・ws）: " + "  ".join(
        f"{k} " + "/".join(f"{v:.1%}" for v in row) for k, row in
        df.groupby("y")[["h2h_sum", "same_br", "vs_win", "vw_win", "ws"]].agg(lambda c: c.isna().mean()).iterrows()))
    return df


def ci95(diff: np.ndarray, blocks: np.ndarray, n=4000):
    ub, inv = np.unique(blocks, return_inverse=True)
    v, c = np.bincount(inv, diff, len(ub)), np.bincount(inv, None, len(ub))
    boot = np.empty(n)
    for k in range(0, n, 500):
        idx = RNG.integers(0, len(ub), (min(500, n - k), len(ub)))
        boot[k:k + len(idx)] = v[idx].sum(1) / c[idx].sum(1)
    return float(diff.mean()), float(np.percentile(boot, 2.5)), float(np.percentile(boot, 97.5))


def main():
    df = build()
    cands = {"M2": M2, "MX2": MX2, **{g: base + cols for g, (base, cols) in {**GROUPS, **DESC}.items()}}
    per = {k: [] for k in cands}
    ids_all, yearly, wx_ok = [], {}, []
    for yr in YEARS:
        tr = df[df["d"] < f"{yr}-01-01"]
        te = df[(df["d"] >= f"{yr}-01-01") & (df["d"] < f"{yr + 1}-01-01")].copy()
        for k, cols in cands.items():
            te[f"p_{k}"] = np.mean([fit(tr, cols, sd).predict(te[cols]) for sd in SEEDS], axis=0)
        s = scores(te, {k: f"p_{k}" for k in cands})
        ids_all.append(s["ids"])
        has_wx = te.groupby("race_id")["wcat"].max() >= 0
        wx_ok.append(has_wx.reindex(s["ids"]).fillna(False).to_numpy())
        for k in cands:
            per[k].append(s[k][0])
        yearly[yr] = {k: float(s[k][0].mean()) for k in cands}
        say(f"{yr}: {len(s['ids'])}R " + "  ".join(f"{k} {v:.4f}" for k, v in yearly[yr].items()))
    ids = np.concatenate(ids_all)
    blocks = np.array([i[:13] for i in ids])
    yr_of = np.concatenate([np.full(len(a), y) for a, y in zip(ids_all, YEARS)])
    wx = np.concatenate(wx_ok)
    res = {}
    for g, (base, _) in {**GROUPS, **DESC}.items():
        bk = "M2" if base is M2 else "MX2"
        ev = EVAL_YEARS.get(g, YEARS)
        sel = np.isin(yr_of, ev)
        diff = np.concatenate(per[g]) - np.concatenate(per[bk])
        pt, lo, hi = ci95(diff[sel], blocks[sel])
        by_year = {y: yearly[y][g] - yearly[y][bk] for y in YEARS}
        nonneg = sum(by_year[y] >= 0 for y in ev)
        ok = g in GROUPS and hi < 0 and (nonneg <= 1 if len(ev) >= 3 else nonneg == 0)
        res[g] = dict(base=bk, eval_years=ev, diff=pt, ci=[lo, hi], by_year=by_year, gate=g in GROUPS, passed=bool(ok))
        tag = ("通る" if ok else "通らない") if g in GROUPS else "記述"
        say(f"{g}−{bk}（{ev[0]}〜{ev[-1]}）1着 log loss の差 {pt:+.4f}［{lo:+.4f}, {hi:+.4f}］ 年ごと "
            f"{ {y: round(d, 4) for y, d in by_year.items()} } → {tag}")
        if g == "vwind":
            s2 = sel & wx
            pw, lw, hw = ci95(diff[s2], blocks[s2])
            res[g]["wx_rows_only"] = dict(diff=pw, ci=[lw, hw], races=int(s2.sum()))
            say(f"  vwind 気象のある行だけ（記述）{pw:+.4f}［{lw:+.4f}, {hw:+.4f}］ {int(s2.sum())}R")
    passed = [g for g in GROUPS if res[g]["passed"]]
    if passed:
        say(f"通った群の和（記述）: {passed}。本体の期の前に別に作る")
    sha = subprocess.run(["git", "rev-parse", "HEAD"], capture_output=True, text=True).stdout.strip()
    meta = dict(made_at=datetime.now(timezone.utc).isoformat(), git_sha=sha, races={y: len(a) for y, a in zip(YEARS, ids_all)},
                blocks=int(len(np.unique(blocks))), inputs={f: hashlib.sha256(open(f"{OUT_DIR}/{f}", "rb").read()).hexdigest()
                                                              for f in ("features-all.pkl", "r2-features.pkl")})
    json.dump(dict(years=yearly, groups=res, passed=passed, seeds=SEEDS, meta=meta), open(f"{OUT_DIR}/r2-dev.json", "w"),
              ensure_ascii=False, indent=1, default=str)
    open(f"{OUT_DIR}/r2-dev.txt", "w").write("\n".join(LOG) + "\n")


if __name__ == "__main__":
    main()

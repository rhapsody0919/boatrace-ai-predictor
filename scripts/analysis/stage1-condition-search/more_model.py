"""朝のやり直し: 登録の汎用モデル（FULL）に、朝に分かる値（2連率・体重・地元・コース別の成績・F の数）を足すと良くなるか。

事前登録は非公開の ~/.config/ryujin/private/ai-prediction/2026-12-08/morning-plus-prereg.md（data-scientist の審査を反映）。
  <venv>/bin/python scripts/analysis/stage1-condition-search/more_model.py dev       # 伸ばす窓 2020〜2023 で FULL と M を比べる
  <venv>/bin/python scripts/analysis/stage1-condition-search/more_model.py register  # 通れば 2023 年までで学んで登録
  <venv>/bin/python scripts/analysis/stage1-condition-search/more_model.py test      # 確認の期（主）と本体の期（副）を1回だけ
入力は features-all.pkl・more.json・course-monthly.json（fetch_more.js）。出力は OUT_DIR の more-*.json・more_model_M.txt
"""
import hashlib
import json
import os
import sys

import lightgbm as lgb
import numpy as np
import pandas as pd

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from confirm import block_stats  # noqa: E402
from exh_model import EX, fit, scores  # noqa: E402
from exh_model import load as load_exh  # noqa: E402
from features import month_index, window_sums  # noqa: E402
from train_eval import CUTOFF, FULL  # noqa: E402

OUT_DIR = os.environ.get("OUT_DIR", os.path.expanduser("~/.config/ryujin/private/ai-prediction/stage1"))
MARK = os.path.expanduser("~/.config/ryujin/private/ai-prediction/2026-12-08/morning-plus.MEASURED")
YEARS = [2020, 2021, 2022, 2023]
SEEDS = [7, 8, 9]
ROUNDS = 400
# 会場（場コード）→ 都道府県（支部の名）。地元の判定に使う
VENUE_PREF = {1: "群馬", 2: "埼玉", 3: "東京", 4: "東京", 5: "東京", 6: "静岡", 7: "愛知", 8: "愛知", 9: "三重", 10: "福井", 11: "滋賀", 12: "大阪",
              13: "兵庫", 14: "徳島", 15: "香川", 16: "岡山", 17: "広島", 18: "山口", 19: "山口", 20: "福岡", 21: "福岡", 22: "福岡", 23: "佐賀", 24: "長崎"}
# 全国2連率・当地2連率（n2・l2・n2_minus_b1）は B と出走表の値が合わず外した（rate-check.txt、事前登録の決まり）
ADD = ["b2", "w", "home", "c_n", "c_win", "c_top3", "f6", "st6", "sr_pts", "sr_n", "b2_rank"]
# M_DROP（例 "w,b2,b2_rank"）で M から列を外す。12/9 の検証（verify_m_eval.py の群の抜き、事前登録 2026-12-09/verify-m-prereg.md の V5・V6）で外した M2 を作るため
ADD = [c for c in ADD if c not in os.environ.get("M_DROP", "").split(",")]
CANDS = {"FULL": FULL, "M": FULL + ADD, "E1": FULL + EX, "MX": FULL + ADD + EX}
# 問い: M は FULL に、MX は E1 に対して比べる（事前登録の審査の直し）
PAIRS = {"M": "FULL", "MX": "E1"}
PERIODS = {"confirm": ("2024-01-01", "2025-12-02"), "main": ("2025-12-03", "2026-12-05")}


def num(x):
    try:
        return float(x)
    except (TypeError, ValueError):
        return np.nan


def load() -> pd.DataFrame:
    df = load_exh()  # features-all.pkl に展示の列（EX）と気象を足した表
    rows = []
    for r in json.load(open(f"{OUT_DIR}/more.json")):
        for b in range(6):
            g = lambda k: (r[k] or [None] * 6)[b] if len(r[k] or []) > b else None  # noqa: E731
            rows.append((r["race_id"], b + 1, num(g("b2")), num(g("n2")), num(g("l2")), num(g("w")), g("br")))
    m = pd.DataFrame(rows, columns=["race_id", "boat", "b2", "n2", "l2", "w", "br"])
    for c in ("b2", "n2", "l2", "w"):
        m.loc[m[c] <= 0, c] = np.nan  # 0 は欠け（新人の当地2連率など）
    df = df.merge(m, on=["race_id", "boat"], how="left")
    df["home"] = (df["br"].fillna("").str[:2] == df["v"].map(VENUE_PREF).fillna("--")).astype(int)
    df.loc[df["br"].isna(), "home"] = np.nan

    # コース別の成績（その艇番のコースに入った走、直近12か月・前月末まで）と F の数（直近6か月・前月末まで）
    cm = pd.DataFrame(json.load(open(f"{OUT_DIR}/course-monthly.json")))
    for c in ("n", "w1", "t3", "fl"):
        cm[c] = pd.to_numeric(cm[c]).fillna(0)
    cm["mi"] = cm["m"].map(month_index)
    key = pd.MultiIndex.from_arrays([df["rid"], df["mi"]])
    df["c_n"], df["c_win"], df["c_top3"] = np.nan, np.nan, np.nan
    for c in range(1, 7):
        w = window_sums(cm[cm["c"] == c], ["n", "w1", "t3"], 12, 1).reindex(key)
        sel = (df["boat"] == c).to_numpy()
        n = w["n"].to_numpy()
        df.loc[sel, "c_n"] = n[sel]
        df.loc[sel, "c_win"] = np.where(n >= 5, w["w1"].to_numpy() / np.maximum(n, 1), np.nan)[sel]
        df.loc[sel, "c_top3"] = np.where(n >= 5, w["t3"].to_numpy() / np.maximum(n, 1), np.nan)[sel]
    for c in ("st_n", "st_sum"):
        cm[c] = pd.to_numeric(cm[c]).fillna(0)
    w6 = window_sums(cm, ["fl", "st_n", "st_sum"], 6, 1).reindex(key)
    df["f6"] = w6["fl"].to_numpy()
    df["st6"] = np.where(w6["st_n"].to_numpy() >= 10, w6["st_sum"].to_numpy() / np.maximum(w6["st_n"].to_numpy(), 1), np.nan)
    df.loc[df["mi"] < 12, ["c_n", "c_win", "c_top3"]] = np.nan  # 窓が足りない月は欠け
    df.loc[df["mi"] < 6, ["f6", "st6"]] = np.nan

    # 今節の前日までの着: 同じ選手・同じ会場で、レースの日の前の6日以内（前日まで）の走の着順点の平均と走数
    pts = df["pos"].map({1: 10, 2: 8, 3: 6, 4: 4, 5: 2, 6: 1}).fillna(0)
    day = (df.assign(p=pts).groupby(["rid", "v", "d"]).agg(sp=("p", "sum"), sn=("p", "size")).reset_index().sort_values(["rid", "v", "d"]))
    roll = day.set_index("d").groupby(["rid", "v"])[["sp", "sn"]].rolling("6D", closed="left").sum().reset_index()
    df = df.merge(roll.rename(columns={"sp": "_sp", "sn": "sr_n"}), on=["rid", "v", "d"], how="left")
    df["sr_n"] = df["sr_n"].fillna(0)
    df["sr_pts"] = np.where(df["sr_n"] > 0, df["_sp"] / np.maximum(df["sr_n"], 1), np.nan)
    df = df.drop(columns=["_sp"])

    g = df.groupby("race_id")
    df["b2_rank"] = g["b2"].rank(ascending=False, method="min")
    df["n2_minus_b1"] = df["n2"] - df["race_id"].map(df[df["boat"] == 1].set_index("race_id")["n2"])
    y = df["d"].dt.year
    print("年ごとの欠け（b2・n2・c_top3・f6・st6・sr_pts）: " + "  ".join(f"{k} " + "/".join(f"{v:.1%}" for v in row) for k, row in
          df.assign(y=y).groupby("y")[["b2", "n2", "c_top3", "f6", "st6", "sr_pts"]].agg(lambda c: c.isna().mean()).iterrows()), flush=True)
    return df


def dev():
    df = load()
    df = df[df["d"] < CUTOFF]
    res = {}
    for yr in YEARS:
        tr = df[df["d"] < f"{yr}-01-01"]
        te = df[(df["d"] >= f"{yr}-01-01") & (df["d"] < f"{yr + 1}-01-01")].copy()
        for k, cols in CANDS.items():
            for sd in SEEDS:
                te[f"p_{k}_{sd}"] = fit(tr, cols, sd).predict(te[cols])
        s = scores(te, {f"{k}_{sd}": f"p_{k}_{sd}" for k in CANDS for sd in SEEDS})
        res[yr] = {k: dict(ll1=float(np.mean([s[f"{k}_{sd}"][0].mean() for sd in SEEDS])),
                           ll3=float(np.mean([s[f"{k}_{sd}"][1].mean() for sd in SEEDS]))) for k in CANDS}
        print(f"{yr}: {len(s['ids'])}R " + "  ".join(f"{k} 1着 {v['ll1']:.4f}・3連単 {v['ll3']:.4f}" for k, v in res[yr].items()), flush=True)
    passed = []
    for k, base in PAIRS.items():
        diffs = [res[yr][k]["ll1"] - res[yr][base]["ll1"] for yr in YEARS]
        ok = bool(np.mean(diffs) < 0 and sum(d < 0 for d in diffs) >= 3)
        print(f"{k}−{base} の1着 log loss の差（年ごと）{[round(d, 4) for d in diffs]} 平均 {np.mean(diffs):+.4f} → {'通る' if ok else '通らない'}")
        if ok:
            passed.append(k)
    json.dump(dict(years=res, passed=passed, seeds=SEEDS), open(f"{OUT_DIR}/more-dev.json", "w"), ensure_ascii=False, indent=1)


def register():
    passed = json.load(open(f"{OUT_DIR}/more-dev.json"))["passed"]
    if not passed:
        sys.exit("dev で通った候補が無い。事前登録どおり確認の期は測らない")
    df = load()
    tr = df[df["d"] < CUTOFF]
    meta = {}
    for k in passed:
        fit(tr, CANDS[k]).save_model(f"{OUT_DIR}/more_model_{k}.txt")
        meta[k] = dict(features=CANDS[k], base=PAIRS[k], rounds=ROUNDS, seed=7, trained_through="2023-12-31",
                       model_sha256=hashlib.sha256(open(f"{OUT_DIR}/more_model_{k}.txt", "rb").read()).hexdigest())
        print(f"登録 {k} sha256 {meta[k]['model_sha256'][:16]}")
    json.dump(meta, open(f"{OUT_DIR}/more_model.json", "w"), ensure_ascii=False, indent=1)


def test():
    if os.path.exists(MARK):
        sys.exit(f"測り済み（{MARK}）。2回目は回さない")
    meta = json.load(open(f"{OUT_DIR}/more_model.json"))
    files = {k: f"{OUT_DIR}/more_model_{k}.txt" for k in meta}
    shas = {k: m["model_sha256"] for k, m in meta.items()}
    files["FULL"], shas["FULL"] = f"{OUT_DIR}/registered.txt", json.load(open(f"{OUT_DIR}/registered.json"))["model_sha256"]
    e1 = json.load(open(f"{OUT_DIR}/exh_model.json"))["E1"]
    files["E1"], shas["E1"] = f"{OUT_DIR}/exh_model_E1.txt", e1["model_sha256"]
    for k, f in files.items():
        assert hashlib.sha256(open(f, "rb").read()).hexdigest() == shas[k], k
    open(MARK, "w").write(f"measured {sorted(meta)}\n")
    df = load()
    feats = {"FULL": FULL, "E1": e1["features"], **{k: m["features"] for k, m in meta.items()}}
    boosters = {k: lgb.Booster(model_file=f) for k, f in files.items()}
    out = {}
    for key, (a, b) in PERIODS.items():
        te = df[(df["d"] >= a) & (df["d"] <= b)].copy()
        for k, bst in boosters.items():
            te[f"p_{k}"] = bst.predict(te[feats[k]])
        te[["race_id", "d", "boat", "pos", "refund", *[f"p_{k}" for k in boosters]]].to_pickle(f"{OUT_DIR}/more-preds-{key}.pkl")
        s = scores(te, {k: f"p_{k}" for k in boosters})
        blocks = np.array([i[:13] for i in s["ids"]])
        res = dict(races=int(len(s["ids"])), hit1={k: float(s[k][2]) for k in boosters})
        for k in meta:
            base = PAIRS[k]
            for j, name in ((0, "1着"), (1, "3連単")):
                pt, nrm, bs = block_stats(s[k][j] - s[base][j], blocks)
                ok = bool(max(nrm[1], bs[1]) < 0)
                res[f"{k}−{base} {name}"] = dict(base=float(s[base][j].mean()), cand=float(s[k][j].mean()), diff=float(pt),
                                                ci_normal=[float(x) for x in nrm], ci_block=[float(x) for x in bs], improved=ok)
                print(f"{key} {a}〜{b} {len(s['ids'])}R {k}−{base} {name} log loss {s[base][j].mean():.4f} → {s[k][j].mean():.4f}"
                      f" 差 {pt:+.4f} 正規［{nrm[0]:+.4f}, {nrm[1]:+.4f}］ 塊［{bs[0]:+.4f}, {bs[1]:+.4f}］ → {'改善' if ok else '改善とは言えない'}")
        print(f"{key} 1着の的中: " + "・".join(f"{k} {v:.1%}" for k, v in res["hit1"].items()))
        out[key] = res
    json.dump(out, open(f"{OUT_DIR}/more-test.json", "w"), ensure_ascii=False, indent=1)


if __name__ == "__main__":
    {"dev": dev, "register": register, "test": test}[sys.argv[1]]()

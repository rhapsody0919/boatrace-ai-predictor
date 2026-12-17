"""展示の後のモデル: 登録の汎用モデル（FULL）に展示タイム（E1）と気象（E2）を足すと、当たりの確率が良くなるか。

事前登録は非公開の ~/.config/ryujin/private/ai-prediction/2026-12-08/exh-weather-prereg.md（data-scientist の審査を反映）。
  <venv>/bin/python scripts/analysis/stage1-condition-search/exh_model.py dev       # 伸ばす窓 2020〜2023 で FULL・E1・E2 を比べ、候補を選ぶ
  <venv>/bin/python scripts/analysis/stage1-condition-search/exh_model.py register  # 選んだ候補を 2023 年までで学んで登録
  <venv>/bin/python scripts/analysis/stage1-condition-search/exh_model.py test      # 確認の期（主）と本体の期（副）を1回だけ
入力は features-all.pkl（features.py の MAIN つき）と exh.json（fetch_exh.js）。出力は OUT_DIR の exh-*.json・exh_model.txt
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
from evaluate import COMBOS  # noqa: E402
from register import LAMBDA  # noqa: E402
from train_eval import CAT, CUTOFF, FULL, PARAMS, race_matrix, trifecta_probs  # noqa: E402

OUT_DIR = os.environ.get("OUT_DIR", os.path.expanduser("~/.config/ryujin/private/ai-prediction/stage1"))
MARK = os.path.expanduser("~/.config/ryujin/private/ai-prediction/2026-12-08/exh-model.MEASURED")
YEARS = [2020, 2021, 2022, 2023]
ROUNDS = 400
SEEDS = [7, 8, 9]
EX = ["ex", "ex_rank", "ex_minus_min", "ex_minus_mean", "ex_minus_b1"]
WX = ["ws", "wh", "wsec"]
CANDS = {"FULL": FULL, "E1": FULL + EX, "E2": FULL + EX + WX}
WSEC = {"calm_cross": 0, "tail": 1, "tail_strong": 2, "head": 3, "head_strong": 4}
PERIODS = {"confirm": ("2024-01-01", "2025-12-02"), "main": ("2025-12-03", "2026-12-05")}


def load() -> pd.DataFrame:
    df = pd.read_pickle(f"{OUT_DIR}/features-all.pkl")
    exh = pd.DataFrame(json.load(open(f"{OUT_DIR}/exh.json")))
    rows = []
    for r in exh.itertuples():
        ex = [np.nan if x is None else float(x) for x in (r.ex or [None] * 6)] + [np.nan] * 6
        # 本体の期の気象は直前情報（before_race）だけ。結果（race_result）の値は本番の朝の条件でないので欠けにする（審査 P1）
        wx_ok = r.csrc in ("k_file", "before_race")
        for b in range(6):
            rows.append((r.race_id, b + 1, ex[b], float(r.ws) if wx_ok and r.ws is not None else np.nan,
                         float(r.wh) if wx_ok and r.wh is not None else np.nan, WSEC.get(r.wsec, np.nan) if wx_ok else np.nan))
    e = pd.DataFrame(rows, columns=["race_id", "boat", "ex", "ws", "wh", "wsec"])
    e.loc[(e["ex"] < 6.0) | (e["ex"] > 8.0), "ex"] = np.nan  # 6.0〜8.0 秒の外は欠け（事前登録）
    g = e.groupby("race_id")["ex"]
    e["ex_rank"] = g.rank(method="min")
    e["ex_minus_min"] = e["ex"] - g.transform("min")
    e["ex_minus_mean"] = e["ex"] - g.transform("mean")
    e["ex_minus_b1"] = e["ex"] - e["race_id"].map(e[e["boat"] == 1].set_index("race_id")["ex"])
    out = df.merge(e, on=["race_id", "boat"], how="left")
    y = out["d"].dt.year
    print("年ごとの欠け（展示・風速）: " + "  ".join(f"{k} {a:.2%}/{b:.2%}" for k, (a, b) in
          out.assign(y=y).groupby("y")[["ex", "ws"]].agg(lambda c: c.isna().mean()).iterrows()), flush=True)
    return out


def fit(train: pd.DataFrame, cols, seed=7) -> lgb.Booster:
    ds = lgb.Dataset(train[cols], (train["pos"] == 1).astype(int), categorical_feature=[c for c in CAT if c in cols])
    return lgb.train({**PARAMS, "seed": seed}, ds, num_boost_round=ROUNDS)


def scores(te: pd.DataFrame, cols_pred: dict) -> dict:
    """候補ごとの、レースの 1着 log loss と 3連単 log loss（返還・着の欠けを除く）"""
    pos = te.pivot(index="race_id", columns="boat", values="pos").reindex(columns=range(1, 7))
    ref = te.pivot(index="race_id", columns="boat", values="refund").reindex(columns=range(1, 7)).fillna(0)
    ok = ((pos == 1).sum(1) == 1) & ((pos == 2).sum(1) == 1) & ((pos == 3).sum(1) == 1) & (ref.sum(1) == 0)
    P = pos[ok].to_numpy()
    w = np.argmax(P == 1, 1)
    order = np.argsort(np.where(P > 0, P, 99), 1)[:, :3] + 1
    idx = {c: n for n, c in enumerate(COMBOS)}
    act = np.array([idx["-".join(map(str, o))] for o in order])
    out = {"ids": pos.index[ok].to_numpy()}
    for k, col in cols_pred.items():
        M = race_matrix(te, col)[ok.to_numpy()]
        T = trifecta_probs(M, *LAMBDA)
        out[k] = (-np.log(M[np.arange(len(M)), w] + 1e-12), -np.log(T[np.arange(len(T)), act] + 1e-12), float((M.argmax(1) == w).mean()))
    return out


def dev():
    """seed 7・8・9 の平均で、4年の平均が FULL より小さく、かつ4年中3年以上で小さい候補を通す（事前登録の審査の直し）"""
    df = load()
    df = df[df["d"] < CUTOFF]
    res = {}
    for y in YEARS:
        tr = df[df["d"] < f"{y}-01-01"]
        te = df[(df["d"] >= f"{y}-01-01") & (df["d"] < f"{y + 1}-01-01")].copy()
        for k, cols in CANDS.items():
            for sd in SEEDS:
                te[f"p_{k}_{sd}"] = fit(tr, cols, sd).predict(te[cols])
        s = scores(te, {f"{k}_{sd}": f"p_{k}_{sd}" for k in CANDS for sd in SEEDS})
        res[y] = {k: dict(ll1=float(np.mean([s[f"{k}_{sd}"][0].mean() for sd in SEEDS])),
                          ll3=float(np.mean([s[f"{k}_{sd}"][1].mean() for sd in SEEDS]))) for k in CANDS}
        print(f"{y}: {len(s['ids'])}R " + "  ".join(f"{k} 1着 {v['ll1']:.4f}・3連単 {v['ll3']:.4f}" for k, v in res[y].items()), flush=True)
    passed = []
    for k in ("E1", "E2"):
        diffs = [res[y][k]["ll1"] - res[y]["FULL"]["ll1"] for y in YEARS]
        ok = np.mean(diffs) < 0 and sum(d < 0 for d in diffs) >= 3
        print(f"{k}−FULL の1着 log loss の差（年ごと）{[round(d, 4) for d in diffs]} 平均 {np.mean(diffs):+.4f} → {'通る' if ok else '通らない'}")
        if ok:
            passed.append(k)
    json.dump(dict(years=res, passed=passed, seeds=SEEDS), open(f"{OUT_DIR}/exh-dev.json", "w"), ensure_ascii=False, indent=1)


def register():
    passed = json.load(open(f"{OUT_DIR}/exh-dev.json"))["passed"]
    if not passed:
        sys.exit("dev で通った候補が無い。事前登録どおり確認の期は測らない")
    df = load()
    tr = df[df["d"] < CUTOFF]
    meta = {}
    for k in passed:
        fit(tr, CANDS[k]).save_model(f"{OUT_DIR}/exh_model_{k}.txt")
        meta[k] = dict(features=CANDS[k], rounds=ROUNDS, seed=7, trained_through="2023-12-31",
                       model_sha256=hashlib.sha256(open(f"{OUT_DIR}/exh_model_{k}.txt", "rb").read()).hexdigest())
        print(f"登録 {k} sha256 {meta[k]['model_sha256'][:16]}")
    json.dump(meta, open(f"{OUT_DIR}/exh_model.json", "w"), ensure_ascii=False, indent=1)


def test():
    if os.path.exists(MARK):
        sys.exit(f"測り済み（{MARK}）。2回目は回さない")
    meta = json.load(open(f"{OUT_DIR}/exh_model.json"))
    for k, m in meta.items():
        assert hashlib.sha256(open(f"{OUT_DIR}/exh_model_{k}.txt", "rb").read()).hexdigest() == m["model_sha256"], k
    reg = json.load(open(f"{OUT_DIR}/registered.json"))
    assert hashlib.sha256(open(f"{OUT_DIR}/registered.txt", "rb").read()).hexdigest() == reg["model_sha256"]
    open(MARK, "w").write(f"measured {sorted(meta)}\n")
    df = load()
    full = lgb.Booster(model_file=f"{OUT_DIR}/registered.txt")
    cands = {k: lgb.Booster(model_file=f"{OUT_DIR}/exh_model_{k}.txt") for k in meta}
    out = {}
    for key, (a, b) in PERIODS.items():
        te = df[(df["d"] >= a) & (df["d"] <= b)].copy()
        te["p_FULL"] = full.predict(te[FULL])
        for k, m in cands.items():
            te[f"p_{k}"] = m.predict(te[meta[k]["features"]])
        # 5号艇・6号艇アラートの比べ（記述、オーナー 12/8「アラートも気象・波で変わる」）に使うので艇ごとの予測を残す
        te[["race_id", "d", "boat", "pos", "refund", "p_FULL", *[f"p_{k}" for k in cands]]].to_pickle(f"{OUT_DIR}/exh-preds-{key}.pkl")
        s = scores(te, {"FULL": "p_FULL", **{k: f"p_{k}" for k in cands}})
        blocks = np.array([i[:13] for i in s["ids"]])
        res = dict(races=int(len(s["ids"])), hit1={k: float(s[k][2]) for k in ["FULL", *cands]})
        for k in cands:
            for j, name in ((0, "1着"), (1, "3連単")):
                pt, nrm, bs = block_stats(s[k][j] - s["FULL"][j], blocks)
                ok = bool(max(nrm[1], bs[1]) < 0)
                res[f"{k} {name}"] = dict(full=float(s["FULL"][j].mean()), cand=float(s[k][j].mean()), diff=float(pt),
                                          ci_normal=[float(x) for x in nrm], ci_block=[float(x) for x in bs], improved=ok)
                print(f"{key} {a}〜{b} {len(s['ids'])}R {k} {name} log loss FULL {s['FULL'][j].mean():.4f} → {s[k][j].mean():.4f}"
                      f" 差 {pt:+.4f} 正規［{nrm[0]:+.4f}, {nrm[1]:+.4f}］ 塊［{bs[0]:+.4f}, {bs[1]:+.4f}］ → {'改善' if ok else '改善とは言えない'}")
        print(f"{key} 1着の的中: " + "・".join(f"{k} {v:.1%}" for k, v in res["hit1"].items()))
        out[key] = res
    json.dump(out, open(f"{OUT_DIR}/exh-test.json", "w"), ensure_ascii=False, indent=1)


if __name__ == "__main__":
    {"dev": dev, "register": register, "test": test}[sys.argv[1]]()

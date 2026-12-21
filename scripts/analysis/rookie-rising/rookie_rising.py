"""新人の「伸び盛り」の札が C1 の見込み（1着・2着内・3着内）に足して効くかを確かめる（記述と1回の判定）。

母集団: 新人（登録番号 > 5069 かつ初出から730日以内、本番 predict.is_rookie と同じ）の艇。同着・不成立・返還のレースは除く。
学ぶ: 確認の期 2024-01-01〜2025-12-02（C1 は joint-confirm.npz）。試す: 本体の期 2025-12-03〜2026-12-05（joint-main.npz）。
札（前日までの走だけで作る）:
  A   成長モデル（本番の rookie_growth_v1 と同じ作り。2020〜2022 で学ぶ・193回）の3着内 > C1 の3着内
  B30 直近30走の平均の着 < その前の30走（各15走以上）
  B10 直近10走の平均の着 < その前の10走（各5走以上）
  C90 初1着の日から90日以内（前日までに1着がある）
主: 本体の期の log loss(logit C1 + 札) − log loss(logit C1 だけ)。係数は確認の期で学ぶ。幅は選手の塊のブートストラップ。
  PY=~/.config/ryujin/private/ai-prediction/stage1/venv/bin/python
  $PY scripts/analysis/rookie-rising/rookie_rising.py > ~/.config/ryujin/private/ai-prediction/stage1/cond/rookie-rising.txt   # 結果の JSON は RESULT へ
"""
import json
import os
import sys

import lightgbm as lgb
import numpy as np
import pandas as pd
from sklearn.linear_model import LogisticRegression

ROOT = os.environ.get("REPO") or os.path.dirname(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))))
sys.path.insert(0, os.path.join(ROOT, "scripts/analysis/stage1-condition-search"))
from register import LAMBDA  # noqa: E402
from rookie_growth import GBM_COLS, history  # noqa: E402
from rookie_top3 import top3_prob  # noqa: E402
from train_eval import PERMS, race_matrix, trifecta_probs  # noqa: E402

SRC = os.path.expanduser("~/.config/ryujin/private/ai-prediction/stage1")
# 結果は stage1 の研究の先例（rookie-growth.json・rookie-calib.txt）に合わせて非公開の置き場へ
RESULT = os.environ.get("RESULT", os.path.join(SRC, "cond/rookie-rising.json"))
RID_OVER, DAYS, ROUNDS = 5069, 730, 193
GBM_PARAMS = dict(objective="binary", learning_rate=0.03, num_leaves=15, min_data_in_leaf=200, feature_fraction=0.8, bagging_fraction=0.8,
                  bagging_freq=1, lambda_l2=1.0, verbose=-1, seed=0, deterministic=True, num_threads=1)  # build_artifacts.py と同じ
NB = 2000
LABELS = ["A", "B30", "B10", "C90"]
TARGETS = ["1着", "2着内", "3着内"]


def p3_long(te, col):
    ids = te.pivot(index="race_id", columns="boat", values=col).index
    p3 = top3_prob(trifecta_probs(race_matrix(te, col), *LAMBDA))
    return pd.DataFrame(p3, index=ids, columns=range(1, 7)).stack().rename("p3").rename_axis(["race_id", "boat"]).reset_index()


def lgt(p):
    p = np.clip(p, 1e-4, 1 - 1e-4)
    return np.log(p / (1 - p))


def ll(p, y):
    p = np.clip(p, 1e-6, 1 - 1e-6)
    return -(y * np.log(p) + (1 - y) * np.log(1 - p))


def features(f):
    """前日までの走から 成長の列・直近10走の前の10走・初1着の日"""
    h = history(f)
    s = f[["rid", "d", "rn", "race_id", "boat", "pos"]].sort_values(["rid", "d", "rn"]).copy()
    s["p"] = s["pos"].clip(upper=6).astype(float)
    prev = s.groupby("rid")["p"].shift(1)
    g = prev.groupby(s["rid"])
    s["last10"] = g.transform(lambda x: x.rolling(10, min_periods=5).mean())
    s["prior10"] = g.transform(lambda x: x.shift(10).rolling(10, min_periods=5).mean())
    s[["last10", "prior10"]] = s.groupby(["rid", "d"])[["last10", "prior10"]].transform("first")
    fw = s[s["pos"] == 1].groupby("rid")["d"].min().rename("first_win")
    s = s.join(fw, on="rid")
    s.loc[s["first_win"] >= s["d"], "first_win"] = pd.NaT  # 前日までに無ければ無し
    s["days_fw"] = (s["d"] - s["first_win"]).dt.days
    return h.join(s.set_index(["race_id", "boat"])[["last10", "prior10", "days_fw"]])


def growth_model(f, hist):
    tr = f[(f["d"] >= "2020-01-01") & (f["d"] <= "2022-12-31")]
    base = p3_long(pd.read_pickle(f"{SRC}/m2/m-preds-explore.pkl"), "p_M")
    tr = tr.join(hist, on=["race_id", "boat"]).merge(base, on=["race_id", "boat"], how="inner")
    tr = tr.assign(lp3=lgt(tr["p3"]), days=tr["days_since_debut"], y=(tr["pos"] <= 3).astype(int))
    return lgb.train(GBM_PARAMS, lgb.Dataset(tr[GBM_COLS], tr["y"]), ROUNDS)


def period(name, npz, mfile, f, hist, gm):
    z = np.load(f"{SRC}/cond/{npz}", allow_pickle=True)
    ids, c1 = z["ids"], z["c1"]
    win, top2 = np.zeros((len(c1), 6)), np.zeros((len(c1), 6))
    for k, (a, b, _) in enumerate(PERMS):
        win[:, a] += c1[:, k]
        top2[:, a] += c1[:, k]
        top2[:, b] += c1[:, k]
    top3 = top3_prob(c1)
    c = pd.DataFrame({"race_id": np.repeat(ids, 6), "boat": np.tile(np.arange(1, 7), len(ids)),
                      "q1": win.ravel(), "q2": top2.ravel(), "q3": top3.ravel()})
    d = f[f["race_id"].isin(set(ids))]
    d = d[(d["rid"] > RID_OVER) & (d["days_since_debut"] <= DAYS)]
    d = d.merge(c, on=["race_id", "boat"]).join(hist, on=["race_id", "boat"])
    d = d.merge(p3_long(pd.read_pickle(f"{SRC}/m2/{mfile}"), "p_M"), on=["race_id", "boat"], how="inner")
    d = d.assign(lp3=lgt(d["p3"]), days=d["days_since_debut"])
    d["pg"] = gm.predict(d[GBM_COLS])
    d["y1"], d["y2"], d["y3"] = (d["pos"] == 1).astype(int), (d["pos"] <= 2).astype(int), (d["pos"] <= 3).astype(int)
    d["A"] = (d["pg"] > d["q3"]).astype(int)
    d["B30"] = (d["trend"] < 0).astype(int)  # NaN（走が足りない）は 0
    d["B10"] = (d["last10"] < d["prior10"]).astype(int)
    d["C90"] = (d["days_fw"] <= 90).astype(int)
    print(f"{name}: 新人の艇 {len(d):,}（{d['rid'].nunique()}人・{d['race_id'].nunique():,}R）", flush=True)
    return d.reset_index(drop=True)


def cluster_idx(rid, rng):
    ub, inv = np.unique(rid, return_inverse=True)
    members = [np.where(inv == i)[0] for i in range(len(ub))]
    for _ in range(NB):
        yield np.concatenate([members[i] for i in rng.integers(0, len(ub), len(ub))])


def fit(tr, t, lab):
    X0 = lgt(tr[f"q{t}"].to_numpy())[:, None]
    m0 = LogisticRegression(C=1e6, max_iter=1000).fit(X0, tr[f"y{t}"])
    m1 = LogisticRegression(C=1e6, max_iter=1000).fit(np.c_[X0, tr[lab]], tr[f"y{t}"])
    return m0, m1


def main():
    f = pd.read_pickle(f"{SRC}/m2/features-all.pkl")
    assert f.loc[f["d"] < "2019-05-01", "rid"].max() == RID_OVER
    hist = features(f)
    gm = growth_model(f[(f["rid"] > RID_OVER) & (f["days_since_debut"] <= DAYS)], hist)
    cf = period("確認の期 2024-01-01〜2025-12-02", "joint-confirm.npz", "more-preds-confirm.pkl", f, hist, gm)
    mn = period("本体の期 2025-12-03〜2026-12-05", "joint-main.npz", "more-preds-main.pkl", f, hist, gm)
    out = dict(at=pd.Timestamp.now(tz="Asia/Tokyo").isoformat(), rookie=f"rid>{RID_OVER} かつ初出から{DAYS}日以内", nb=NB,
               periods={"confirm": dict(boats=len(cf), racers=int(cf["rid"].nunique()), races=int(cf["race_id"].nunique())),
                        "main": dict(boats=len(mn), racers=int(mn["rid"].nunique()), races=int(mn["race_id"].nunique()))})
    # 0. 成長モデルと C1 の3着内（どちらが新人に合うか）
    out["growth_vs_c1"] = {}
    for nm, d in (("confirm", cf), ("main", mn)):
        y = d["y3"].to_numpy()
        diff = ll(d["pg"].to_numpy(), y) - ll(d["q3"].to_numpy(), y)
        rng = np.random.default_rng(1)
        bs = [diff[ix].mean() for ix in cluster_idx(d["rid"].to_numpy(), rng)]
        out["growth_vs_c1"][nm] = dict(ll_c1=float(ll(d["q3"].to_numpy(), y).mean()), ll_growth=float(ll(d["pg"].to_numpy(), y).mean()),
                                       diff=float(diff.mean()), ci=[float(x) for x in np.percentile(bs, [2.5, 97.5])],
                                       mean_c1=float(d["q3"].mean()), mean_growth=float(d["pg"].mean()), actual=float(y.mean()))
        print(f"成長 − C1 の3着内 log loss（{nm}）{diff.mean():+.4f} {np.percentile(bs, [2.5, 97.5]).round(4)}", flush=True)
    # 1. 札ごとの付く割合と 実際 − C1（記述）
    out["labels"] = {}
    for lab in LABELS:
        r = out["labels"][lab] = {}
        for nm, d in (("confirm", cf), ("main", mn)):
            r[nm] = dict(share=float(d[lab].mean()), n_on=int(d[lab].sum()))
            for t in (1, 2, 3):
                for on in (1, 0):
                    s = d[d[lab] == on]
                    res = (s[f"y{t}"] - s[f"q{t}"]).to_numpy()
                    rng = np.random.default_rng(2)
                    bs = [res[ix].mean() for ix in cluster_idx(s["rid"].to_numpy(), rng)]
                    r[nm][f"{TARGETS[t - 1]}_{'on' if on else 'off'}"] = dict(n=len(s), pred=float(s[f"q{t}"].mean()), actual=float(s[f"y{t}"].mean()),
                                                                             gap_pt=float(res.mean() * 100), ci_pt=[float(x * 100) for x in np.percentile(bs, [2.5, 97.5])])
            print(lab, nm, json.dumps(r[nm], ensure_ascii=False), flush=True)
    # 2. 主: 確認の期で学び、本体の期で log loss の差（札あり − 札なしの再較正）
    out["incremental"] = {}
    rid = mn["rid"].to_numpy()
    for lab in LABELS:
        for t in (1, 2, 3):
            m0, m1 = fit(cf, t, lab)
            X0 = lgt(mn[f"q{t}"].to_numpy())[:, None]
            y = mn[f"y{t}"].to_numpy()
            l0, l1 = ll(m0.predict_proba(X0)[:, 1], y), ll(m1.predict_proba(np.c_[X0, mn[lab]])[:, 1], y)
            lraw = ll(mn[f"q{t}"].to_numpy(), y)
            dd = l1 - l0
            rng = np.random.default_rng(3)
            bs = np.array([dd[ix].mean() for ix in cluster_idx(rid, rng)])
            k = f"{lab}_{TARGETS[t - 1]}"
            out["incremental"][k] = dict(coef=float(m1.coef_[0][1]), odds_ratio=float(np.exp(m1.coef_[0][1])), ll_raw=float(lraw.mean()), ll_recal=float(l0.mean()),
                                         ll_label=float(l1.mean()), diff=float(dd.mean()), ci95=[float(x) for x in np.percentile(bs, [2.5, 97.5])],
                                         ci_bonf=[float(x) for x in np.percentile(bs, [0.2083, 99.7917])], rel_pct=float(dd.mean() / lraw.mean() * 100))
            print(k, json.dumps(out["incremental"][k], ensure_ascii=False), flush=True)
    os.makedirs(os.path.dirname(RESULT), exist_ok=True)
    json.dump(out, open(RESULT, "w"), ensure_ascii=False, indent=1)


if __name__ == "__main__":
    main()

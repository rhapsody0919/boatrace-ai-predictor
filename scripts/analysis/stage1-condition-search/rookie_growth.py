"""新人（デビュー2年以内）が3着内に入るかを、成長の特徴を足したモデルで今のモデルより当てられるかを確かめる。

  <venv>/bin/python scripts/analysis/stage1-condition-search/rookie_growth.py dev    # 学習 2020〜2022・調整 2023 だけ
  <venv>/bin/python scripts/analysis/stage1-condition-search/rookie_growth.py test   # 確認の期（主）と本体の期（副）を1回だけ（印で2回目を止める）
事前登録: ~/.config/ryujin/private/ai-prediction/2026-12-07/rookie-growth-prereg.md（data-scientist の審査を反映した改訂版）
新人＝登録番号が 2019-04 に出た選手の最大より大きい選手で、表で初めて出た日から730日以内（初出の日＝デビュー）。
履歴の特徴はレースの前日までの出走だけで作る（朝の予想と同じ。同じ日の前のレースも使わない）。
"""
import json
import os
import sys

import lightgbm as lgb
import numpy as np
import pandas as pd
from sklearn.linear_model import LogisticRegression

sys.path.insert(0, os.path.dirname(__file__))
from hitrate import OUT, auc, boot  # noqa: E402
from register import LAMBDA  # noqa: E402
from rookie_top3 import top3_prob  # noqa: E402
from train_eval import trifecta_probs  # noqa: E402

ROOKIE_DAYS = 730
MARK = os.path.expanduser("~/.config/ryujin/private/ai-prediction/2026-12-07/rookie-growth.MEASURED")
PERIODS = dict(train=("2020-01-01", "2022-12-31"), tune=("2023-01-01", "2023-12-31"), confirm=("2024-01-01", "2025-12-02"),
               main=("2025-12-03", "2026-12-05"))
INNER_VAL = "2022-07-01"  # GBM の回数は学習の内側（最後の半年）で決める
RESULT = os.path.expanduser("~/.config/ryujin/private/ai-prediction/stage1/rookie-growth.json")
GBM_COLS = ["lp3", "boat", "nwr", "lwr", "cls", "m2", "days", "n_runs", "avg10", "avg30", "trend", "top3_20"]
GBM_PARAMS = dict(objective="binary", learning_rate=0.03, num_leaves=15, min_data_in_leaf=200, feature_fraction=0.8,
                  bagging_fraction=0.8, bagging_freq=1, lambda_l2=1.0, verbose=-1, seed=0)


def history(f: pd.DataFrame) -> pd.DataFrame:
    """選手ごとに、前日までの出走から成長の特徴を作る"""
    h = f[["rid", "d", "rn", "race_id", "boat", "pos"]].sort_values(["rid", "d", "rn"]).copy()
    h["p"] = h["pos"].clip(upper=6).astype(float)  # 7（失格・欠場など）は最下位と同じに数える
    h["t3"] = (h["pos"] <= 3).astype(float)
    g = h.groupby("rid")
    prev = g["p"].shift(1)
    prev_t3 = g["t3"].shift(1)
    h["n_runs"] = g.cumcount()
    h["avg10"] = prev.groupby(h["rid"]).transform(lambda s: s.rolling(10, min_periods=5).mean())
    h["avg30"] = prev.groupby(h["rid"]).transform(lambda s: s.rolling(30, min_periods=15).mean())
    prior30 = prev.groupby(h["rid"]).transform(lambda s: s.shift(30).rolling(30, min_periods=15).mean())
    h["trend"] = h["avg30"] - prior30  # 負なら着が良くなっている
    h["top3_20"] = prev_t3.groupby(h["rid"]).transform(lambda s: s.rolling(20, min_periods=10).mean())
    cols = ["n_runs", "avg10", "avg30", "trend", "top3_20"]
    # 同じ日の2走目以降も、その日の1走目の値（＝前日まで）にそろえる
    h[cols] = h.groupby(["rid", "d"])[cols].transform("first")
    return h.set_index(["race_id", "boat"])[cols]


def p3_table(pred_file: str) -> pd.DataFrame:
    pr = pd.read_pickle(f"{OUT}/{pred_file}")
    P = np.stack(pr["p_full"].to_numpy())
    p3 = top3_prob(trifecta_probs(P, *LAMBDA))
    out = pd.DataFrame(p3, index=pr["race_id"].to_numpy(), columns=range(1, 7)).stack()
    out.index.names = ["race_id", "boat"]
    return out.rename("p3").to_frame()


def build() -> pd.DataFrame:
    f = pd.read_pickle(f"{OUT}/features-all.pkl")
    thr = f.loc[f["d"] < "2019-05-01", "rid"].max()
    hist = history(f)
    # 返還のあったレース・1〜3着がそろわないレースは除く（alert.py の prep と同じ）
    g = f.groupby("race_id")
    ok = (g["refund"].max() == 0) & g["pos"].apply(lambda s: set(s) >= {1, 2, 3})
    f = f[f["race_id"].map(ok)]
    f = f[(f["rid"] > thr) & (f["days_since_debut"] <= ROOKIE_DAYS)].copy()
    print(f"新人の登録番号の線 > {thr}")
    f = f.join(hist, on=["race_id", "boat"])
    p3 = pd.concat([p3_table(x) for x in ("preds.pkl", "preds-2024-01-01-2025-12-02.pkl", "preds-2025-12-03-2026-12-05.pkl")])
    p3 = p3[~p3.index.duplicated()]
    f = f.join(p3, on=["race_id", "boat"], how="inner")
    f["lp3"] = np.log(f["p3"].clip(1e-4, 1 - 1e-4) / (1 - f["p3"].clip(1e-4, 1 - 1e-4)))
    f["days"] = f["days_since_debut"]
    f["y"] = (f["pos"] <= 3).astype(int)
    f["block"] = f["race_id"].str[:13]
    return f


def period(f, key):
    a, b = PERIODS[key]
    return f[(f["d"] >= a) & (f["d"] <= b)]


def ll(p, y):
    p = np.clip(p, 1e-6, 1 - 1e-6)
    return -(y * np.log(p) + (1 - y) * np.log(1 - p))


def fit_recal(tr):
    X = np.c_[tr["lp3"], np.log1p(tr["days"]), tr["lp3"] * np.log1p(tr["days"])]
    m = LogisticRegression(C=1e6, max_iter=1000).fit(X, tr["y"])
    return lambda d: m.predict_proba(np.c_[d["lp3"], np.log1p(d["days"]), d["lp3"] * np.log1p(d["days"])])[:, 1]


def fit_naive(tr):
    m = LogisticRegression(C=1e6, max_iter=1000).fit(tr[["nwr"]].fillna(0), tr["y"])
    return lambda d: m.predict_proba(d[["nwr"]].fillna(0))[:, 1]


def gbm_rounds(tr):
    """回数は学習の内側（最後の半年を検証）で早止めして決める。2023 は候補の選びだけに使う"""
    a, b = tr[tr["d"] < INNER_VAL], tr[tr["d"] >= INNER_VAL]
    bst = lgb.train(GBM_PARAMS, lgb.Dataset(a[GBM_COLS], a["y"]), 3000,
                    valid_sets=[lgb.Dataset(b[GBM_COLS], b["y"])], callbacks=[lgb.early_stopping(100, verbose=False)])
    return max(1, int(round(bst.best_iteration * len(tr) / len(a))))  # 行の数に比例させる


def fit_gbm(tr, rounds):
    m = lgb.train(GBM_PARAMS, lgb.Dataset(tr[GBM_COLS], tr["y"]), rounds)
    return lambda d: m.predict(d[GBM_COLS])


def fit_all(tr):
    it = gbm_rounds(tr)
    return {"較正し直し": fit_recal(tr), "成長GBM": fit_gbm(tr, it), "素朴(勝率)": fit_naive(tr)}, it


def report(name, d, preds: dict, out: dict):
    """主: 新人の艇の log loss の差（候補 − 今）。幅は選手の塊（主）と日×場の塊（記述）"""
    y = d["y"].to_numpy().astype(bool); rid = d["rid"].to_numpy(); blk = d["block"].to_numpy()
    res = dict(boats=len(d), racers=int(d["rid"].nunique()), races=int(d["race_id"].nunique()), top3=float(y.mean()))
    print(f"\n== {name}: 新人の艇 {len(d)}（{res['racers']}人・{res['races']}R）、3着内 {y.mean():.1%}")
    base = ll(d["p3"].to_numpy(), y)
    one = (d["days"] <= 365).to_numpy()
    for k, p in preds.items():
        l = ll(p, y)
        lo, hi = boot(lambda i: l[i].mean() - base[i].mean(), rid, 1000)
        blo, bhi = boot(lambda i: l[i].mean() - base[i].mean(), blk, 300)
        q = pd.qcut(p, 5, labels=False, duplicates="drop")
        cal = pd.DataFrame({"q": q, "p": p, "y": y}).groupby("q").agg(p=("p", "mean"), y=("y", "mean"))
        gaps = boot(lambda i: np.max(np.abs(pd.DataFrame({"q": q[i], "p": p[i], "y": y[i]}).groupby("q").mean().eval("p - y"))), rid, 300)
        res[k] = dict(logloss=float(l.mean()), diff=float(l.mean() - base.mean()), ci_racer=[float(lo), float(hi)],
                      ci_day_venue=[float(blo), float(bhi)], auc=float(auc(p, y)), mean_pred=float(p.mean()),
                      cal=[[float(r.p), float(r.y)] for r in cal.itertuples()], cal_maxgap_ci=[float(x) for x in gaps],
                      one_year=dict(n=int(one.sum()), auc=float(auc(p[one], y[one])), mean_pred=float(p[one].mean()), actual=float(y[one].mean())))
        print(f"  {k}: log loss {l.mean():.4f}（今との差 {l.mean() - base.mean():+.4f}、選手の塊 [{lo:+.4f}, {hi:+.4f}]・日×場 [{blo:+.4f}, {bhi:+.4f}]）"
              f"｜AUC {auc(p, y):.3f}｜平均 {p.mean():.3f}")
        print("     較正（5分位 予測→実際）: " + "  ".join(f"{r.p:.2f}→{r.y:.2f}" for r in cal.itertuples())
              + f"｜最大のずれの幅（選手の塊）[{gaps[0]:.3f}, {gaps[1]:.3f}]"
              + f"｜1年以内 {one.sum()}艇 AUC {auc(p[one], y[one]):.3f}・予測 {p[one].mean():.3f} 対 実際 {y[one].mean():.3f}")
    print(f"  素朴（全国勝率の順）AUC {auc(d['nwr'].fillna(0).to_numpy(), y):.3f}")
    # レース単位（新人のどれかが3着内、独立の近似）
    r = d.assign(**{f"q_{k}": 1 - p for k, p in preds.items()}, nw=d["nwr"].fillna(0))
    agg = r.groupby("race_id").agg(y=("y", "max"), nw=("nw", "max"), **{f"q_{k}": (f"q_{k}", "prod") for k in preds})
    yy = agg["y"].to_numpy().astype(bool); k5 = max(1, int(len(agg) * 0.05))
    msg = [f"素朴 AUC {auc(agg['nw'].to_numpy(), yy):.3f}・上位5% {yy[np.argsort(-agg['nw'].to_numpy(), kind='stable')[:k5]].mean():.1%}"]
    for k in preds:
        s = 1 - agg[f"q_{k}"].to_numpy()
        msg.append(f"{k} AUC {auc(s, yy):.3f}・上位5% {yy[np.argsort(-s, kind='stable')[:k5]].mean():.1%}")
    print(f"  レース単位（{len(agg)}R、新人のどれかが3着内 {yy.mean():.1%}、上位5%={k5}R）: " + "｜".join(msg))
    out[name] = res


def choose(tu, models):
    """2023 の log loss で選ぶ。どちらも今より悪ければ None"""
    y = tu["y"].to_numpy()
    base = ll(tu["p3"].to_numpy(), y).mean()
    sc = {k: ll(models[k](tu), y).mean() for k in ("較正し直し", "成長GBM")}
    k = min(sc, key=sc.get)
    return (k if sc[k] < base else None), {k: v - base for k, v in sc.items()}


def main(mode):
    f = build()
    tr, tu = period(f, "train"), period(f, "tune")
    models, it = fit_all(tr)
    pick, sc = choose(tu, models)
    print(f"学習 {len(tr)}艇（{tr['rid'].nunique()}人）・調整 {len(tu)}艇・GBM の回数 {it}｜2023 の今との差 {sc} → 選び {pick}")
    if mode == "dev":
        report("調整の期 2023", tu, {"今": tu["p3"].to_numpy(), **{k: m(tu) for k, m in models.items()}}, {})
        return
    if pick is None:
        sys.exit("2023 でどちらの候補も今のモデルより悪い。事前登録どおり確認の期は測らない")
    if os.path.exists(MARK):
        sys.exit(f"測り済み（{MARK}）。2回目は回さない")
    open(MARK, "w").write(f"measured choice={pick}\n")
    both = pd.concat([tr, tu])
    m2, it2 = fit_all(both)
    out = dict(choice=pick, rounds=it2, rookie_days=ROOKIE_DAYS, periods=PERIODS, tune_diff=sc,
               at=pd.Timestamp.now(tz="Asia/Tokyo").isoformat())
    for key, label in (("confirm", "確認の期（主）2024-01-01〜2025-12-02"), ("main", "本体の期（副、新人の問いで見たことがある）2025-12-03〜2026-12-05")):
        d = period(f, key)
        report(label, d, {"今": d["p3"].to_numpy(), "素朴(勝率)": m2["素朴(勝率)"](d), pick: m2[pick](d)}, out)
    json.dump(out, open(RESULT, "w"), ensure_ascii=False, indent=1)


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else "dev")

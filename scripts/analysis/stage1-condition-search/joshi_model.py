"""女子戦の専用モデル: 女子戦（6人全員女子）の1着を、今の登録のモデルより当てられるか（事前登録 private の 2026-12-07/joshi-model-prereg.md）。

  <venv>/bin/python scripts/analysis/stage1-condition-search/joshi_model.py dev|dryrun|test
dev: 学習 2020〜2022・調整 2023 だけ。test: 確認の期（主）と本体の期（副）を1回だけ（印 joshi-model.MEASURED）
"""
import json
import os
import sys

import lightgbm as lgb
import numpy as np
import pandas as pd
from scipy.optimize import minimize

sys.path.insert(0, os.path.dirname(__file__))
from hitrate import OUT, auc, boot  # noqa: E402
from register import LAMBDA  # noqa: E402
from rookie_top3 import top3_prob  # noqa: E402
from train_eval import PERMS, trifecta_probs  # noqa: E402

MARK = os.path.expanduser("~/.config/ryujin/private/ai-prediction/2026-12-07/joshi-model.MEASURED")
RESULT = f"{OUT}/joshi-model.json"
PERIODS = dict(train=("2020-01-01", "2022-12-31"), tune=("2023-01-01", "2023-12-31"), confirm=("2024-01-01", "2025-12-02"),
               main=("2025-12-03", "2026-12-05"))
DEBUT_CAP = 1095  # 学習の期の最大（約1280日）を確認の期で超えないように切る（審査 P2-4）
PRED_FILES = ("preds.pkl", "preds-2024-01-01-2025-12-02.pkl", "preds-2025-12-03-2026-12-05.pkl")
JW = ["jw_n", "jw_win30", "jw_avg30"]
COLS_B = ["boat", "nwr", "lwr", "cls", "m2", "age", "nwr_minus_b1", "nwr_rank", "maezuke", "form", "n_a1", "b1_cls",
          "days_since_debut"] + JW
COLS_C = COLS_B + ["lp"]
GBM_PARAMS = dict(objective="binary", learning_rate=0.03, num_leaves=15, min_data_in_leaf=200, feature_fraction=0.8,
                  bagging_fraction=0.8, bagging_freq=1, lambda_l2=1.0, verbose=-1, seed=0)
CANDS = ("A 較正し直し", "B 女子戦だけGBM", "C 上積みGBM")


def history(f: pd.DataFrame) -> pd.DataFrame:
    """選手ごとの女子戦の履歴（前日まで）"""
    h = f.loc[f["fg"] == "female", ["rid", "d", "rn", "race_id", "boat", "pos"]].sort_values(["rid", "d", "rn"]).copy()
    h["p"] = h["pos"].clip(upper=6).astype(float)
    h["w"] = (h["pos"] == 1).astype(float)
    g = h.groupby("rid")
    prev, prev_w = g["p"].shift(1), g["w"].shift(1)
    # 女子戦の出走の数は前日までの365日（2019-04 からの累積は年とともに伸び、期で値の範囲がずれる。審査 P1-1）
    h["jw_n"] = np.concatenate([
        np.searchsorted(x, x, "left") - np.searchsorted(x, x - np.timedelta64(365, "D"), "left")
        for x in (pd.to_datetime(gg["d"]).to_numpy() for _, gg in h.groupby("rid", sort=False))])
    h["jw_avg30"] = prev.groupby(h["rid"]).transform(lambda s: s.rolling(30, min_periods=10).mean())
    h["jw_win30"] = prev_w.groupby(h["rid"]).transform(lambda s: s.rolling(30, min_periods=10).mean())
    h[JW] = h.groupby(["rid", "d"])[JW].transform("first")  # 同じ日の2走目以降も前日までの値に
    return h.set_index(["race_id", "boat"])[JW]


def p_long(files) -> pd.Series:
    rows = []
    for x in files:
        pr = pd.read_pickle(f"{OUT}/{x}")
        P = np.stack(pr["p_full"].to_numpy())
        rows.append(pd.DataFrame(P, index=pr["race_id"], columns=range(1, 7)).stack())
    s = pd.concat(rows)
    s.index.names = ["race_id", "boat"]
    return s[~s.index.duplicated()].rename("p")


def series_block(r: pd.DataFrame) -> pd.Series:
    """節の近似: 場が変わる・日の間が3日を超える・節の日目 sd が前より小さいなら新しい節（順延で割らない、審査 P3-1）"""
    u = r[["v", "d", "sd"]].drop_duplicates(["v", "d"]).sort_values(["v", "d"])
    new = (u["v"] != u["v"].shift()) | ((u["d"] - u["d"].shift()).dt.days > 3) | (u["sd"] < u["sd"].shift())
    u["blk"] = u["v"].astype(str) + "#" + new.cumsum().astype(str)
    return r[["v", "d"]].merge(u[["v", "d", "blk"]], on=["v", "d"], how="left")["blk"].to_numpy()


def build() -> pd.DataFrame:
    f = pd.read_pickle(f"{OUT}/features-all.pkl")
    hist = history(f)
    f = f[f["fg"] == "female"]
    g = f.groupby("race_id")
    ok = (g["refund"].max() == 0) & (g.size() == 6) & g["pos"].apply(lambda s: set(s) >= {1, 2, 3}) & (g["pos"].apply(lambda s: (s == 1).sum()) == 1)
    f = f[f["race_id"].map(ok)].join(hist, on=["race_id", "boat"]).join(p_long(PRED_FILES), on=["race_id", "boat"], how="inner")
    n = f.groupby("race_id")["boat"].transform("size")
    f = f[n == 6].sort_values(["race_id", "boat"]).reset_index(drop=True)
    f["d"] = pd.to_datetime(f["d"])
    f["days_since_debut"] = f["days_since_debut"].clip(upper=DEBUT_CAP)
    f["lp"] = np.log(f["p"].clip(1e-6, 1))
    f["y"] = (f["pos"] == 1).astype(int)
    return f


def period(f, key):
    a, b = PERIODS[key]
    return f[(f["d"] >= a) & (f["d"] <= b)].reset_index(drop=True)


def mat(d, col):
    return d[col].to_numpy().reshape(-1, 6)


def softmax(s):
    s = s - s.max(1, keepdims=True)
    e = np.exp(s)
    return e / e.sum(1, keepdims=True)


def fit_recal(tr):
    LP, W = mat(tr, "lp"), mat(tr, "y").argmax(1)
    r = np.arange(len(W))

    def nll(th):
        P = softmax(th[0] * LP + np.r_[0, th[1:]])
        return -np.log(P[r, W] + 1e-12).mean()

    th = minimize(nll, np.r_[1.0, np.zeros(5)], method="BFGS").x
    return lambda d: softmax(th[0] * mat(d, "lp") + np.r_[0, th[1:]])


def gbm_rounds(tr, cols):
    """回数は学習の最後の半年を検証にして早止めし、行の数に比例（学び直しでも同じ定義、審査 P2-2）"""
    inner = tr["d"].max() - pd.DateOffset(months=6)
    a, b = tr[tr["d"] <= inner], tr[tr["d"] > inner]
    bst = lgb.train(GBM_PARAMS, lgb.Dataset(a[cols], a["y"]), 3000,
                    valid_sets=[lgb.Dataset(b[cols], b["y"])], callbacks=[lgb.early_stopping(100, verbose=False)])
    return max(1, int(round(bst.best_iteration * len(tr) / len(a))))


def fit_gbm(tr, cols):
    it = gbm_rounds(tr, cols)
    m = lgb.train(GBM_PARAMS, lgb.Dataset(tr[cols], tr["y"]), it)

    def pred(d):
        q = m.predict(d[cols]).reshape(-1, 6)
        return q / q.sum(1, keepdims=True)
    return pred, it


def fit_all(tr):
    b, ib = fit_gbm(tr, COLS_B)
    c, ic = fit_gbm(tr, COLS_C)
    return {CANDS[0]: fit_recal(tr), CANDS[1]: b, CANDS[2]: c}, {"B": ib, "C": ic}


def ll1(P, W):
    return -np.log(np.clip(P[np.arange(len(W)), W], 1e-9, 1))


def report(name, d, preds: dict, out: dict):
    """主: 女子戦の1着の log loss の差（候補 − 今）。幅は節の塊（主）と日×場の塊（記述）"""
    W = mat(d, "y").argmax(1)
    pos = mat(d, "pos")
    top3 = [tuple(np.argsort(np.where(pos[i] > 0, pos[i], 99), kind="stable")[:3]) for i in range(len(pos))]
    perm_idx = {tuple(p): k for k, p in enumerate(PERMS.tolist())}
    tri = np.array([perm_idx[t] for t in top3])
    races = d.iloc[::6]
    blk = series_block(races[["v", "d", "sd"]].reset_index(drop=True))
    dv = (races["d"].dt.strftime("%Y%m%d") + races["v"].astype(str)).to_numpy()
    in3 = (pos <= 3)
    res = dict(races=len(W), series=int(len(np.unique(blk))), b1_win=float((W == 0).mean()))
    print(f"\n== {name}: 女子戦 {len(W)}R（節 {res['series']}）、1号艇の1着 {(W == 0).mean():.1%}")
    base = ll1(preds["今"], W)
    base3 = -np.log(np.clip(trifecta_probs(preds["今"], *LAMBDA)[np.arange(len(W)), tri], 1e-12, 1))
    for k, P in preds.items():
        l = ll1(P, W)
        T = trifecta_probs(P, *LAMBDA)
        l3 = -np.log(np.clip(T[np.arange(len(W)), tri], 1e-12, 1))
        lo, hi = boot(lambda i: l[i].mean() - base[i].mean(), blk, 1000)
        blo, bhi = boot(lambda i: l[i].mean() - base[i].mean(), dv, 300)
        lo3, hi3 = boot(lambda i: l3[i].mean() - base3[i].mean(), blk, 300)
        p, y = P.ravel(), (np.arange(6)[None, :] == W[:, None]).ravel()
        q = pd.qcut(p, 5, labels=False, duplicates="drop")
        cal = pd.DataFrame({"q": q, "p": p, "y": y}).groupby("q").mean()
        rb = np.repeat(blk, 6)
        gaps = boot(lambda i: np.max(np.abs(pd.DataFrame({"q": q[i], "p": p[i], "y": y[i]}).groupby("q").mean().eval("p - y"))), rb, 300)
        P3 = top3_prob(T)
        hit = float((P.argmax(1) == W).mean())
        a5, a6 = auc(P3[:, 4], in3[:, 4]), auc(P3[:, 5], in3[:, 5])
        res[k] = dict(logloss=float(l.mean()), diff=float(l.mean() - base.mean()), ci_series=[float(lo), float(hi)],
                      ci_day_venue=[float(blo), float(bhi)], tri_logloss=float(l3.mean()), tri_diff=float(l3.mean() - base3.mean()),
                      tri_ci_series=[float(lo3), float(hi3)], hit1=hit, b1_pred=float(P[:, 0].mean()), b1_actual=float((W == 0).mean()),
                      cal=[[float(r.p), float(r.y)] for r in cal.itertuples()], cal_maxgap_ci=[float(x) for x in gaps],
                      auc5_top3=float(a5), auc6_top3=float(a6))
        print(f"  {k}: 1着 log loss {l.mean():.4f}（今との差 {l.mean() - base.mean():+.4f}、節の塊 [{lo:+.4f}, {hi:+.4f}]・日×場 [{blo:+.4f}, {bhi:+.4f}]）"
              f"｜3連単 {l3.mean():.4f}（差 {l3.mean() - base3.mean():+.4f} [{lo3:+.4f}, {hi3:+.4f}]）｜1着の的中 {hit:.1%}"
              f"｜1号艇 予測 {P[:, 0].mean():.3f} 対 実際 {(W == 0).mean():.3f}｜3着内の AUC 5号艇 {a5:.3f}・6号艇 {a6:.3f}")
        print("     較正（1着の確率の5分位 予測→実際）: " + "  ".join(f"{r.p:.3f}→{r.y:.3f}" for r in cal.itertuples())
              + f"｜最大のずれの幅（節の塊）[{gaps[0]:.3f}, {gaps[1]:.3f}]")
    out[name] = res


def choose(tu, models):
    W = mat(tu, "y").argmax(1)
    base = ll1(softmax(mat(tu, "lp")), W).mean()
    sc = {k: float(ll1(models[k](tu), W).mean() - base) for k in CANDS}
    k = min(sc, key=sc.get)
    return (k if sc[k] < 0 else None), sc


def main(mode):
    f = build()
    tr, tu = period(f, "train"), period(f, "tune")
    models, it = fit_all(tr)
    pick, sc = choose(tu, models)
    print(f"学習 {len(tr) // 6}R・調整 {len(tu) // 6}R・GBM の回数 {it}｜2023 の今との差 {sc} → 選び {pick}")
    if mode == "dev":
        for y in range(2020, 2024):  # 1号艇の過大予測は確認の期を見なくても出ている（審査 P2-1 の出典）
            x = f[(f["d"].dt.year == y) & (f["boat"] == 1)]
            print(f"  {y}: 1号艇の1着 予測 {x['p'].mean():.3f} 対 実際 {x['y'].mean():.3f}（{len(x)}R）"
                  f"｜jw_n 中央値 {f.loc[f['d'].dt.year == y, 'jw_n'].median():.0f}・最大 {f.loc[f['d'].dt.year == y, 'jw_n'].max():.0f}")
        report("調整の期 2023", tu, {"今": softmax(mat(tu, "lp")), **{k: m(tu) for k, m in models.items()}}, {})
        return
    dry = mode == "dryrun"  # test の道を 2023 で空回し（印も結果も書かない、審査 P3-2）
    if pick is None:
        sys.exit("2023 でどの候補も今のモデルより悪い。事前登録どおり確認の期は測らない")
    if not dry and os.path.exists(MARK):
        sys.exit(f"測り済み（{MARK}）。2回目は回さない")
    if not dry:
        open(MARK, "w").write(f"measured choice={pick}\n")
    m2, it2 = fit_all(pd.concat([tr, tu], ignore_index=True))
    out = dict(choice=pick, rounds=it2, periods=PERIODS, tune_diff=sc, at=pd.Timestamp.now(tz="Asia/Tokyo").isoformat())
    for key, label in (("confirm", "確認の期（主）2024-01-01〜2025-12-02"), ("main", "本体の期（副）2025-12-03〜2026-12-05")):
        d = period(f, "tune" if dry else key)
        report(label, d, {"今": softmax(mat(d, "lp")), pick: m2[pick](d)}, out)
    json.dump(out, open(RESULT.replace(".json", "-dryrun.json") if dry else RESULT, "w"), ensure_ascii=False, indent=1)


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else "dev")

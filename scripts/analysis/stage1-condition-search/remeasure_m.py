"""朝の汎用モデルを M に差し替えた後の測り直し（事前登録 2026-12-08/morning-plus-prereg.md の「差し替えたら測り直す物」）。

1. 5号艇・6号艇アラートの線: 2023 年の M の予測（2022 年までで学んだ M、seed 7）の、その艇の3着内の見込みの上位5%
2. 帯: 2023 の M のアラートを見込みで3分位に分けた境目（事前登録どおり。確認の期の3分位は参考に残す）と、帯ごとの実績（確認の期・本体の期）。普段の率、1日と30日のぶれ
3. 新人の成長モデル: M の見込みを入力に、学習 2020〜2022・回数は学習の内側の早止め（rookie_growth.py と同じ）。本体の期の記述だけで、M と比べる
4. 女子戦: 本体の期の女子戦で、M の 1号艇の1着と5号艇・6号艇の3着内の較正（記述）
確認の期の結果は more_model.py test が残した more-preds-confirm.pkl・more-preds-main.pkl を読むだけ（確認の期を新しく使わない）。
  <venv>/bin/python scripts/analysis/stage1-condition-search/remeasure_m.py
出力: 標準出力と OUT_DIR/remeasure-m.json
"""
import json
import os
import sys

import numpy as np
import pandas as pd

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from exh_model import fit  # noqa: E402
from hitrate import auc  # noqa: E402
from more_model import CANDS, load  # noqa: E402
from register import LAMBDA  # noqa: E402
from rookie_growth import GBM_COLS, fit_gbm, gbm_rounds, history, ll  # noqa: E402
from rookie_top3 import top3_prob  # noqa: E402
from train_eval import race_matrix, trifecta_probs  # noqa: E402

OUT_DIR = os.environ.get("OUT_DIR", os.path.expanduser("~/.config/ryujin/private/ai-prediction/stage1"))
ROOKIE_DAYS = 730


def p3_long(te: pd.DataFrame, col: str) -> pd.DataFrame:
    """艇ごとの1着の見込み → 艇ごとの3着内の見込み（race_id, boat, p3）"""
    ids = te.pivot(index="race_id", columns="boat", values=col).index
    p3 = top3_prob(trifecta_probs(race_matrix(te, col), *LAMBDA))
    out = pd.DataFrame(p3, index=ids, columns=range(1, 7)).stack().rename("p3").reset_index()
    return out.rename(columns={"level_1": "boat"}) if "level_1" in out else out


def valid_races(te: pd.DataFrame) -> pd.Index:
    pos = te.pivot(index="race_id", columns="boat", values="pos").reindex(columns=range(1, 7))
    ref = te.pivot(index="race_id", columns="boat", values="refund").reindex(columns=range(1, 7)).fillna(0)
    ok = ((pos == 1).sum(1) == 1) & ((pos == 2).sum(1) == 1) & ((pos == 3).sum(1) == 1) & (ref.sum(1) == 0)
    return pos.index[ok]


def alerts(name, te, col, line, out, edges=None):
    ok = valid_races(te)
    t = te[te["race_id"].isin(ok)]
    p = p3_long(t, col).merge(t[["race_id", "boat", "pos", "d"]], on=["race_id", "boat"])
    p["in3"] = (p["pos"] <= 3).astype(int)
    res = {"races": int(len(ok))}
    days_all = pd.DatetimeIndex(sorted(p["d"].unique()))
    rows = []
    for b in (5, 6):
        q = p[p["boat"] == b]
        a = q[q["p3"] >= line[b]]
        e = edges[b] if edges else list(np.quantile(a["p3"], [1 / 3, 2 / 3]))
        band = np.digitize(a["p3"], e)
        bands = [dict(n=int((band == k).sum()), top3=int(a["in3"][band == k].sum()), pred=float(a["p3"][band == k].mean()),
                      actual=float(a["in3"][band == k].mean())) for k in range(3)]
        res[b] = dict(alerts=int(len(a)), share=float(len(a) / len(q)), pred=float(a["p3"].mean()), actual=float(a["in3"].mean()),
                      base=float(q["in3"].mean()), auc=float(auc(q["p3"].to_numpy(), q["in3"].to_numpy().astype(bool))), band_edges=[float(x) for x in e], bands=bands)
        print(f" {name} {b}号艇: アラート {len(a)}R（{len(a) / len(q):.1%}）予測 {a['p3'].mean():.3f}→実際 {a['in3'].mean():.3f}｜普段 {q['in3'].mean():.3f}"
              f"｜AUC {res[b]['auc']:.3f}｜帯の境目 {e[0]:.4f}・{e[1]:.4f}｜" + "・".join(f"帯{k} {x['top3']}/{x['n']}（{x['actual']:.1%}）" for k, x in enumerate(bands)))
        rows.append(a[["d", "in3"]])
    al = pd.concat(rows)
    g = pd.DataFrame(index=days_all).join(al.groupby("d").agg(n=("in3", "size"), m=("in3", "sum"))).fillna(0)
    r = g.m / g.n.replace(0, np.nan)
    w30 = (g.m.rolling(30).sum() / g.n.rolling(30).sum()).dropna()
    res["daily"] = dict(n_mean=float(g.n.mean()), n_p05=float(g.n.quantile(.05)), n_p95=float(g.n.quantile(.95)),
                        rate_p05=float(r.quantile(.05)), rate_p95=float(r.quantile(.95)), w30_p05=float(w30.quantile(.05)), w30_p95=float(w30.quantile(.95)))
    print(f" {name} 1日: 件数 平均 {g.n.mean():.1f}（5〜95% {g.n.quantile(.05):.0f}〜{g.n.quantile(.95):.0f}）、率 5〜95% {r.quantile(.05):.1%}〜{r.quantile(.95):.1%}｜30日 {w30.quantile(.05):.1%}〜{w30.quantile(.95):.1%}")
    out[name] = res
    return {b: res[b]["band_edges"] for b in (5, 6)}


def rookie(df, explore_preds, main_te, out):
    """新人の成長モデルを M の見込みを入力に作り直し、本体の期で M と比べる（記述）"""
    thr = df.loc[df["d"] < "2019-05-01", "rid"].max()
    hist = history(df)
    base = pd.concat([explore_preds, p3_long(main_te, "p_M")])
    base = base[~base.duplicated(["race_id", "boat"])]
    ok = set(valid_races(df[df["d"] >= "2020-01-01"]))
    f = df[(df["rid"] > thr) & (df["days_since_debut"] <= ROOKIE_DAYS) & df["race_id"].isin(ok)].copy()
    f = f.join(hist, on=["race_id", "boat"]).merge(base, on=["race_id", "boat"], how="inner")
    f["lp3"] = np.log(f["p3"].clip(1e-4, 1 - 1e-4) / (1 - f["p3"].clip(1e-4, 1 - 1e-4)))
    f["days"] = f["days_since_debut"]
    f["y"] = (f["pos"] <= 3).astype(int)
    tr = f[(f["d"] >= "2020-01-01") & (f["d"] <= "2022-12-31")]
    tu = f[(f["d"] >= "2023-01-01") & (f["d"] <= "2023-12-31")]
    mn = f[(f["d"] >= "2025-12-03") & (f["d"] <= "2026-12-05")]
    it = gbm_rounds(tr)
    model = fit_gbm(tr, it)
    res = {"threshold_rid": int(thr), "rounds": int(it)}
    for name, d in (("調整の期 2023", tu), ("本体の期", mn)):
        y = d["y"].to_numpy()
        pm, pg = d["p3"].to_numpy(), model(d)
        one = (d["days"] <= 365).to_numpy()
        res[name] = dict(boats=int(len(d)), racers=int(d["rid"].nunique()), top3=float(y.mean()), ll_M=float(ll(pm, y).mean()), ll_growth=float(ll(pg, y).mean()),
                         auc_M=float(auc(pm, y.astype(bool))), auc_growth=float(auc(pg, y.astype(bool))),
                         one_year=dict(n=int(one.sum()), pred_M=float(pm[one].mean()), pred_growth=float(pg[one].mean()), actual=float(y[one].mean())))
        print(f" 新人 {name}: {len(d)}艇・{d['rid'].nunique()}人、3着内 {y.mean():.3f}｜log loss M {ll(pm, y).mean():.4f} → 成長 {ll(pg, y).mean():.4f}（差 {ll(pg, y).mean() - ll(pm, y).mean():+.4f}）"
              f"｜1年以内 {one.sum()}艇 予測 M {pm[one].mean():.3f}・成長 {pg[one].mean():.3f} 対 実際 {y[one].mean():.3f}")
    out["rookie"] = res


def joshi(main_te, out):
    t = main_te[main_te["race_id"].isin(valid_races(main_te))]
    fem = t.groupby("race_id")["fg"].first() == "female"
    ids = fem.index[fem]
    tf = t[t["race_id"].isin(ids)]
    M = race_matrix(tf, "p_M")
    pos = tf.pivot(index="race_id", columns="boat", values="pos").reindex(columns=range(1, 7)).to_numpy()
    p3 = top3_prob(trifecta_probs(M, *LAMBDA))
    res = dict(races=int(len(ids)), b1_pred=float(M[:, 0].mean()), b1_actual=float((pos[:, 0] == 1).mean()),
               b5_pred=float(p3[:, 4].mean()), b5_actual=float((pos[:, 4] <= 3).mean()), b6_pred=float(p3[:, 5].mean()), b6_actual=float((pos[:, 5] <= 3).mean()))
    print(f" 女子戦（本体の期）{len(ids)}R: 1号艇の1着 予測 {res['b1_pred']:.3f}・実際 {res['b1_actual']:.3f}｜5号艇の3着内 {res['b5_pred']:.3f}・{res['b5_actual']:.3f}｜6号艇 {res['b6_pred']:.3f}・{res['b6_actual']:.3f}")
    out["joshi_main"] = res


def main():
    df = load()
    out = {}
    # 1. 伸ばす窓の M（seed 7）で 2020〜2023 を予測（線は 2023、新人の学習は 2020〜2022 の見込みを使う）
    ex = []
    cache, key = f"{OUT_DIR}/m-preds-explore.pkl", f"{OUT_DIR}/m-preds-explore.key.json"
    reuse = os.path.exists(cache) and os.path.exists(key) and json.load(open(key)) == CANDS["M"]
    for yr in () if reuse else (2020, 2021, 2022, 2023):
        tr = df[df["d"] < f"{yr}-01-01"]
        te = df[(df["d"] >= f"{yr}-01-01") & (df["d"] < f"{yr + 1}-01-01")].copy()
        te["p_M"] = fit(tr, CANDS["M"], 7).predict(te[CANDS["M"]])
        ex.append(te[["race_id", "boat", "pos", "refund", "d", "p_M"]])
        print(f"{yr}: M の予測 {te['race_id'].nunique()}R", flush=True)
    ex = pd.read_pickle(cache) if not ex else pd.concat(ex)
    ex.to_pickle(cache)
    json.dump(CANDS["M"], open(key, "w"))
    y23 = ex[ex["d"] >= "2023-01-01"]
    p23 = p3_long(y23[y23["race_id"].isin(valid_races(y23))], "p_M")
    line = {b: float(np.quantile(p23[p23["boat"] == b]["p3"], 0.95)) for b in (5, 6)}
    # 帯の境目も 2023 の M のアラートの3分位（事前登録どおり。確認の期の値で決めない）
    edges = {b: [float(x) for x in np.quantile(p23[(p23["boat"] == b) & (p23["p3"] >= line[b])]["p3"], [1 / 3, 2 / 3])] for b in (5, 6)}
    out["line"], out["band_edges_2023"] = line, edges
    print(f"線（2023 の M の上位5%）: 5号艇 {line[5]:.4f}・6号艇 {line[6]:.4f}｜帯の境目（2023 の3分位）5号艇 {edges[5]}・6号艇 {edges[6]}")
    # 2. 帯の実績（確認の期・本体の期とも 2023 の境目で数える）。確認の期の3分位の版は参考に別のキーへ
    cf = pd.read_pickle(f"{OUT_DIR}/more-preds-confirm.pkl")
    mn = pd.read_pickle(f"{OUT_DIR}/more-preds-main.pkl")
    alerts("確認の期", cf, "p_M", line, out, edges)
    alerts("本体の期", mn, "p_M", line, out, edges)
    ref = {}
    alerts("参考 確認の期（境目は確認の期の3分位）", cf, "p_M", line, ref)
    out["参考"] = ref
    # 3. 新人 4. 女子戦（本体の期）
    mn_full = df[(df["d"] >= "2025-12-03") & (df["d"] <= "2026-12-05")].merge(mn[["race_id", "boat", "p_M"]], on=["race_id", "boat"])
    rookie(df, p3_long(ex, "p_M"), mn_full, out)
    joshi(mn_full, out)
    json.dump(out, open(f"{OUT_DIR}/remeasure-m.json", "w"), ensure_ascii=False, indent=1, default=float)


if __name__ == "__main__":
    main()

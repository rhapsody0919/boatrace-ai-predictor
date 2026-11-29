"""前走からの日数（休み明け）は、勝率・級・艇番・モーターをそろえた上で着順と ST に効くか（scripts/analysis/k-course-st-rest-days/analyze_rest_days.py）。
入力: work/rows.pkl（prep.py）。出力: data/analysis/k-course-st-rest-days/rest-days.json
前走は会場を問わないその選手の前の走（データは 2020-02 から。試す期間は 2025・2026 年なので、5年より長い空きの他は全て見える）
分け方（common.FOLDS）: 基準のモデル 3/1〜5/31、係数 6/1〜7/31、試す 8/1〜9/14。区間は日ごとに引き直すブートストラップ（1,000回）の95%
"""
import sys, os, json, numpy as np, pandas as pd
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))  # -I でも同じ場所の common.py を読む
from datetime import datetime, timezone
from sklearn.linear_model import LogisticRegression
from common import prepare_base, ll, mci, OUTC, SOURCE, FOLDS
rows = pd.read_pickle(sys.argv[1]); OUT = sys.argv[2]; rng = np.random.default_rng(2)
CATS = ["sameDay2nd", "meetNextDay", "meetSkip1", "new2-3", "new4-6", "new7-13", "new14-29", "new30-59", "new60-119", "new120+"]
def cat(df):
    c = pd.Series("unknown", index=df.index)
    c[df.gap == 0] = "sameDay2nd"
    c[df.same_meet & (df.gap == 1)] = "meetNextDay"
    c[df.same_meet & (df.gap == 2)] = "meetSkip1"
    nm = ~df.same_meet & (df.gap >= 1)
    for lo, hi, name in [(1, 3, "new2-3"), (4, 6, "new4-6"), (7, 13, "new7-13"), (14, 29, "new14-29"), (30, 59, "new30-59"), (60, 119, "new60-119"), (120, 10 ** 6, "new120+")]:
        c[nm & (df.gap >= lo) & (df.gap <= hi)] = name
    return c
res = {"generatedAt": datetime.now(timezone.utc).isoformat(), "source": SOURCE, "folds": FOLDS,
       "categories": {"sameDay2nd": "同じ日の2走目", "meetNextDay": "同じ節の前日から（連日）", "meetSkip1": "同じ節で中1日（順延など）", "newA-B": "前の節から A〜B 日（節の最初の走）"},
       "folds_result": {}}
pool = []
for fold in FOLDS:
    d, B, tr0, te0 = prepare_base(rows, fold)
    E = d[(tr0 | te0) & d.gap.notna()].copy(); tr = tr0[E.index]; te = te0[E.index]
    E["cat"] = cat(E); E["fold"] = fold
    E["f_recent"] = (E.days_since_f <= E.gap + 180)  # 前の走の前180日の内に F（F 休み明けの見込み）
    R = {"population": {"rows": int(len(E)), "train": int(tr.sum()), "test": int(te.sum()), "racers": int(E.racer_id.nunique()), "catCounts": E.cat.value_counts().to_dict()}}
    out = {}
    for scope, msk in [("all", pd.Series(True, index=E.index)), ("meetFirstRunsOnly", E.cat.str.startswith("new"))]:
        Es = E[msk]; trs = tr[msk]; tes = te[msk]
        ref = "meetNextDay" if scope == "all" else "new4-6"
        D = pd.get_dummies(Es.cat).astype(float).drop(columns=[ref, "unknown"], errors="ignore")
        sc = {"ref": ref}
        for o in OUTC:
            y = Es[o].values; X = pd.concat([Es[f"lp_{o}"].rename("lp"), D], axis=1)
            mdl = LogisticRegression(C=1e4, max_iter=2000).fit(X[trs], y[trs.values])
            diff = ll(y[tes.values], mdl.predict_proba(X[tes])[:, 1]) - ll(y[tes.values], Es.loc[tes, f"p_{o}"].values)
            sc[o] = {"baseLogloss": round(float(ll(y[tes.values], Es.loc[tes, f"p_{o}"].values).mean()), 5), "dLogloss_vs_base": mci(diff, Es.race_date[tes].values, rng),
                     "coef_train": {k: round(float(v), 3) for k, v in zip(X.columns[1:], mdl.coef_[0][1:])}}
        out[scope] = sc
    R["finish_logloss"] = out
    # ST: 平均ST（30走）に「区分ごとのずれ（学習期の平均）」を足すと次の走の ST の当たりが良くなるか。
    # 粗い区分（同じ日の2走目・節の中・節の最初の走）に対し、節の最初の走を空きの日数で細かく分けると上乗せがあるか
    S = E[E.st.notna() & E.st_r30.notna()].copy(); trS = tr[S.index]; teS = te[S.index]
    S["coarse"] = np.where(S.cat.str.startswith("new"), "meetFirst", S.cat)
    S["fine"] = S.cat.where(~S.cat.isin(["new60-119", "new120+"]), "new60+")
    r_ = S.st - S.st_r30; e0 = r_ ** 2
    def adj(col):
        off = r_[trS].groupby(S.loc[trS, col]).mean(); return (r_ - S[col].map(off).fillna(0)) ** 2
    ec = adj("coarse"); ef = adj("fine"); dts = S.race_date[teS].values
    R["st_mse"] = {"rows_test": int(teS.sum()), "mse_r30": round(float(e0[teS].mean()), 7),
                   "coarse_vs_r30": mci((ec - e0)[teS], dts, rng), "fine_vs_coarse": mci((ef - ec)[teS], dts, rng),
                   "fine_vs_coarse_meetFirstOnly": mci((ef - ec)[teS & S.cat.str.startswith("new")], S.race_date[teS & S.cat.str.startswith("new")].values, rng),
                   "trainOffsets_fine": {k: round(float(v), 4) for k, v in r_[trS].groupby(S.loc[trS, "fine"]).mean().items()}}
    res["folds_result"][fold] = R
    pool.append(E)
# 区分ごとの「実際 − 基準の見込み」（pt）と ST の「その走 − 平均ST（30走）」。2年の 6/1〜9/14 を合わせる（係数を作らない記述なので学習・試験を分けない）
P = pd.concat(pool); days = P.race_date.values
desc = {}
for c in CATS + ["new30+_Frecent", "new30+_noF"]:
    if c.endswith("_Frecent"): m = (P.gap >= 30) & ~P.same_meet & P.f_recent
    elif c.endswith("_noF"): m = (P.gap >= 30) & ~P.same_meet & ~P.f_recent
    else: m = P.cat == c
    r = {"rows": int(m.sum())}
    for o in OUTC:
        r[f"{o}_rate"] = round(float(P.loc[m, o].mean()), 4)
        r[f"{o}_resid_pt"] = {k: (round(v * 100, 3) if k == "v" else ([round(x * 100, 3) for x in v] if k == "ci95" else v)) for k, v in mci((P[o] - P[f"p_{o}"])[m], days[m.values], rng).items()}
    sm = m & P.st.notna() & P.st_r30.notna()
    r["st_minus_r30"] = mci((P.st - P.st_r30)[sm], days[sm.values], rng)
    r["flyingRate"] = round(float(P.loc[m, "flying"].mean()), 4)
    desc[c] = r
res["byCategory_pooled_0601_0914_2025_2026"] = desc
json.dump(res, open(OUT, "w"), ensure_ascii=False, indent=1)
for f, R in res["folds_result"].items():
    print("==", f, R["population"]); print("st_mse", R["st_mse"])
    for s, sc in R["finish_logloss"].items():
        for o in OUTC: print(s, o, sc[o]["baseLogloss"], sc[o]["dLogloss_vs_base"], sc[o]["coef_train"])
for c, r in desc.items(): print(c, r["rows"], "win", r["win_resid_pt"]["v"], r["win_resid_pt"]["ci95"], "top2", r["top2_resid_pt"]["v"], r["top2_resid_pt"]["ci95"], "top3", r["top3_resid_pt"]["v"], r["top3_resid_pt"]["ci95"], "st", r["st_minus_r30"]["v"], r["st_minus_r30"]["ci95"], "F", r["flyingRate"])

"""進入コース別の平均ST（過去の走の実進入で作る）は、全コースの平均ST（30走）より次の走の ST と着順を当てるか（scripts/analysis/k-course-st-rest-days/analyze_course_st.py）。
入力: work/rows.pkl（prep.py）。出力: data/analysis/k-course-st-rest-days/course-st.json
分け方（common.FOLDS）: 基準のモデル 3/1〜5/31、混ぜの強さ・係数 6/1〜7/31、試す 8/1〜9/14。主は 2026 年、副は 2025 年。区間は日ごとに引き直すブートストラップ（1,000回）の95%
当てる側のコースは艇番（事前に分かる。画面の本命）と実進入（事前には分からない。上限の参考）の2通り
"""
import sys, os, json, numpy as np, pandas as pd
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))  # -I でも同じ場所の common.py を読む
from datetime import datetime, timezone
from sklearn.linear_model import LogisticRegression
from common import prepare_base, ll, mci, OUTC, SOURCE, FOLDS
rows = pd.read_pickle(sys.argv[1]); OUT = sys.argv[2]; rng = np.random.default_rng(0)
res = {"generatedAt": datetime.now(timezone.utc).isoformat(), "source": SOURCE, "folds": FOLDS,
       "estimators": {"overall30": "全コースの平均ST（直近30走、F・L を除く。出走表の値）", "overall30+popOffset": "overall30 + 全選手のコースごとのずれ（学習期）",
                      "rawCourseExp": "そのコースに入った過去の走の ST の平均（2020-02 から全部）", "rawCourseR{N}": "そのコースに入った直近 N 走の ST の平均",
                      "shrunk": "overall30 + popOffset + n/(n+k)×（コースの平均 − 全走の平均 − popOffset）。k は学習期で選ぶ"}, "folds_result": {}}
for fold in FOLDS:
    d, B, tr0, te0 = prepare_base(rows, fold)
    keep = d.st_r30.notna() & d.st_exp.notna() & (tr0 | te0)
    E = d[keep].copy(); tr = tr0[keep]; te = te0[keep]
    R = {"population": {"condition": "直近30走のうち ST のある走が24以上・F と L の走は目的の ST から外す", "rows": int(len(E)), "train": int(tr.sum()), "test": int(te.sum()), "racers": int(E.racer_id.nunique()),
                        "notWakunariShare_test": round(float((E.loc[te, "course"] != E.loc[te, "boat_number"]).mean()), 4)}}
    ref = E[tr & E.st.notna()]
    off = (ref.st - ref.st_exp).groupby(ref.course).mean().reindex(range(1, 7)).fillna(0)
    R["popCourseOffset_train"] = {str(k): round(float(v), 4) for k, v in off.items()}
    q = {}
    for tag in ["b", "a"]:
        key = E.boat_number if tag == "b" else E.course
        o = key.map(off).fillna(0); n = E[f"cs_n_{tag}"]
        def est(k):
            dev = (E[f"cs_exp_{tag}"] - E.st_exp - o).fillna(0)
            return E.st_r30 + o + n / (n + k) * dev
        m = E.st.notna()
        ks = [2, 5, 10, 20, 30, 50, 80, 120, 200]
        trm = {k: float(((E.st - est(k)) ** 2)[m & tr].mean()) for k in ks}; kb = min(trm, key=trm.get)
        e0 = (E.st - E.st_r30) ** 2; e1 = (E.st - E.st_r30 - o) ** 2; ec = (E.st - est(kb)) ** 2
        t = m & te; days = E.race_date
        out = {"rows_test": int(t.sum()), "kBest": kb, "kGrid_trainMse": {str(k): round(v, 7) for k, v in trm.items()},
               "mse_overall30": round(float(e0[t].mean()), 7),
               "dMse_popOffset_vs_overall30": mci((e1 - e0)[t], days[t], rng),
               "dMse_shrunk_vs_overall30": mci((ec - e0)[t], days[t], rng),
               "dMse_shrunk_vs_popOffset": mci((ec - e1)[t], days[t], rng)}
        # 生のコース平均（画面にそのまま出す値）。そのコースの過去の走数ごと
        by = {}
        for raw_k in ["exp", "r10", "r20", "r30"]:
            raw = E[f"cs_{raw_k}_{tag}"]; er = (E.st - raw) ** 2
            bb = {}
            for lo, hi in [(1, 4), (5, 9), (10, 19), (20, 49), (50, 99), (100, 10 ** 6)]:
                tb = t & raw.notna() & (n >= lo) & (n <= hi)
                if tb.sum() < 300: continue
                bb[f"{lo}-{hi if hi < 10 ** 6 else ''}"] = {"rows": int(tb.sum()), "vs_overall30": mci((er - e0)[tb], days[tb], rng), "vs_popOffset": mci((er - e1)[tb], days[tb], rng),
                                                         "shrunk_vs_overall30": mci((ec - e0)[tb], days[tb], rng)}
            by[raw_k] = bb
        out["rawCourse_byPastRunsAtCourse"] = by
        if tag == "b":
            for name, msk in [("wakunari", E.course == E.boat_number), ("notWakunari", E.course != E.boat_number)]:
                tm = t & msk
                out[f"{name}_test"] = {"rows": int(tm.sum()), "shrunk_vs_overall30": mci((ec - e0)[tm], days[tm], rng),
                                       "rawExp_vs_overall30": mci(((E.st - E.cs_exp_b) ** 2 - e0)[tm & E.cs_exp_b.notna()], days[tm & E.cs_exp_b.notna()], rng)}
        q[tag] = out; E[f"stc_{tag}"] = est(kb).fillna(E.st_r30)  # 実進入の無い走（転覆の記録など）は全コースの値
    R["st_next_race"] = q
    # 着順: 基準 + 平均ST（30走）×艇番 に対して、平均STをコース別（混ぜた値）に替えると当たりが良くなるか
    fin = {}
    for o_ in OUTC:
        y = E[o_].values; Bx = B.loc[E.index]
        def X(col): return pd.concat([E[f"lp_{o_}"].rename("lp")] + [(E[col] * Bx[f"b_{b}"]).rename(f"st_b{b}") for b in range(1, 7)], axis=1)
        fits = {}
        for name, col in [("overall30", "st_r30"), ("courseByBoat", "stc_b"), ("courseByActual_oracle", "stc_a")]:
            Xm = X(col); mdl = LogisticRegression(C=1e4, max_iter=2000).fit(Xm[tr], y[tr.values]); fits[name] = ll(y[te.values], mdl.predict_proba(Xm[te])[:, 1])
        base = ll(y[te.values], E.loc[te, f"p_{o_}"].values); days = E.race_date[te].values
        fin[o_] = {"baseLogloss": round(float(base.mean()), 5), "overall30_vs_base": mci(fits["overall30"] - base, days, rng),
                   "courseByBoat_vs_overall30": mci(fits["courseByBoat"] - fits["overall30"], days, rng),
                   "courseByActual_oracle_vs_overall30": mci(fits["courseByActual_oracle"] - fits["overall30"], days, rng)}
    R["finish_next_race"] = fin
    res["folds_result"][fold] = R
# 選手のコースの差は本物か: 2024-09-15〜2026-09-14 の走を交互に2つに分け、選手×コースの「コースの平均 − 全体の平均」の相関（各半分で20走以上）
A = rows[(rows.race_date >= "2024-09-15") & (rows.race_date <= "2026-09-14") & rows.st.notna()].copy()
A["half"] = A.groupby("racer_id").cumcount() % 2
A["dev"] = A.st - A.groupby(["racer_id", "half"]).st.transform("mean")
agg = A.groupby(["racer_id", "half", "course"]).dev.agg(["mean", "size"]).unstack("half")
rel = {}
for c in range(1, 7):
    x = agg.xs(c, level="course"); x = x[(x[("size", 0)] >= 20) & (x[("size", 1)] >= 20)]
    r = float(np.corrcoef(x[("mean", 0)], x[("mean", 1)])[0, 1])
    rel[str(c)] = {"racers": int(len(x)), "splitHalfCorr": round(r, 3), "sdDev": round(float(x[("mean", 0)].std()), 4), "medianRunsPerHalf": float(x[("size", 0)].median())}
res["racerCourseDeviation_splitHalf_2y"] = rel
# 1走の ST の選手の中の標準偏差（偶然の幅）
sd = float(rows[(rows.race_date >= "2025-09-15") & rows.st.notna()].groupby("racer_id").st.std().median())
res["noise"] = {"withinRacerSdMedian_1y": round(sd, 4), **{f"halfWidth95_N{n}": round(1.96 * sd / np.sqrt(n), 4) for n in [5, 10, 20, 30, 50, 100]}}
# 1年（2025-09-15〜2026-09-14）で1人がそのコースに入る走数の中央値（生のコース平均が100走に届くまでの年数の目安）
Y = rows[(rows.race_date >= "2025-09-15") & (rows.race_date <= "2026-09-14")]
res["runsPerYear"] = {"perRacerMedian": float(Y.groupby("racer_id").size().median()),
                      "perRacerCourseMedian": {str(int(k)): float(v) for k, v in Y.groupby(["racer_id", "course"]).size().groupby("course").median().items()}}
json.dump(res, open(OUT, "w"), ensure_ascii=False, indent=1)
print(json.dumps(res, ensure_ascii=False)[:200])

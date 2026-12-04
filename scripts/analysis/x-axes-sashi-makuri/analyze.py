#!/usr/bin/env python3
"""③ 2コースからの差し1着率・① 凹みの外隣のまくり系1着率は、自分の1着に効くか（事前登録 docs/design/course-grid-six-boats/analysis/x-axes-prereg.md）。

  python3 -I scripts/analysis/x-axes-sashi-makuri/analyze.py <work_dir> <out_json>

入力は extract-runs.py の runs.pkl。本番 DB には繋がない。ロジット・AUC・層の差・信頼性は BOA-1280（scripts/analysis/nigashi-makurare/analyze.py）と同じ作り。
率の数え方: 過去の走は、その選手がそのコースに入った全ての走。F・出遅れ・事故の艇も走に数え、着が無いので勝ちにならない（同じレースの他の艇の1着は勝ちに数える）。同じ日の前のレースは使わない
直し（data-scientist の審査 2026-12-04、やり直しの2回目）: ①の信頼性を級×コースで、K2 の nmin を事前登録の10に、nmin30 の感度、①の層にコース、①のブートストラップをレース単位に、Δlogloss を足した
"""
import sys, os, json, hashlib, datetime
import numpy as np, pandas as pd

W, OUT = sys.argv[1], sys.argv[2]
TEST_FROM = pd.Timestamp("2024-01-01")
SEAM = pd.Timestamp("2025-12-03")
B = int(os.environ.get("XA_BOOT", "200"))
rng = np.random.default_rng(1204)
CLS = ["A1", "A2", "B1", "B2"]
MK = {"まくり", "まくり差し"}

R = pd.read_pickle(os.path.join(W, "runs.pkl"))
R = R[R.course.notna() & R.racer_id.notna()].copy()
R["course"] = R.course.astype(int)
R["dn"] = (R.d - pd.Timestamp("2000-01-01")).dt.days.astype(int)
R["win"] = (R["rank"] == 1).astype(float)
R["top2"] = (R["rank"].isin([1, 2])).astype(float)
R["win_sashi"] = ((R.win == 1) & (R.technique == "差し")).astype(float)
R["win_mk"] = ((R.win == 1) & R.technique.isin(MK)).astype(float)

# 凹み（analogyScenario.js の1段目、dent = 5/100秒）。race_ok のレースだけ
st = R[R.race_ok].pivot_table(index="race_key", columns="course", values="st")
cent = (st * 100).round()
dent = pd.DataFrame({
    2: cent[1] - cent[2] >= 5,                                   # d1: 1コースが2コースより遅い → 外隣は2コース
    3: cent[2] - np.maximum(cent[1], cent[3]) >= 5,              # d2 → 外隣は3コース
    4: cent[3] - np.maximum(cent[2], cent[4]) >= 5,              # d3 → 外隣は4コース
}).stack().rename("inner_dent").reset_index().rename(columns={"level_1": "course"})
R = R.merge(dent, on=["race_key", "course"], how="left")
R["inner_dent"] = R.inner_dent.fillna(False).astype(bool)
R["dent_n"] = R.inner_dent.astype(float)
R["dent_mk"] = (R.inner_dent & (R.win_mk == 1)).astype(float)
R["one"] = 1.0
# ③-D2（票の直しによる追加の軸）: 自分が2コースで凹んだか（d2）。分母は ST のそろった race_ok の走
d2race = (cent[2] - np.maximum(cent[1], cent[3]) >= 5).rename("self_d2")
R = R.merge(d2race, left_on="race_key", right_index=True, how="left")
R["ok_n"] = R.race_ok.astype(float)
R["d2_n"] = ((R.course == 2) & R.self_d2.fillna(False).astype(bool) & R.race_ok).astype(float)
R["st_ok"] = np.where(R.race_ok, R.st.fillna(0), 0.0)


def past(df, keys, cols, window=None):
    """keys の組ごとに、その行の日より前（同じ日は含めない）の cols の和。window 日なら [d−window, d)"""
    out = {c: np.zeros(len(df)) for c in cols}
    for _, idx in df.groupby(keys, sort=False).indices.items():
        g = df.iloc[idx]
        o = np.argsort(g.dn.values, kind="stable")
        dn = g.dn.values[o]
        lo = np.searchsorted(dn, dn, "left")
        lo2 = np.searchsorted(dn, dn - window, "left") if window else np.zeros(len(dn), int)
        for c in cols:
            cs = np.concatenate([[0.0], np.cumsum(g[c].values[o])])
            v = cs[lo] - cs[lo2]
            res = np.empty(len(dn)); res[o] = v
            out[c][idx] = res
    return out


COLS = ["one", "win", "win_sashi", "win_mk", "dent_n", "dent_mk", "ok_n", "d2_n", "st_ok"]
for win, wd in [("all", None), ("365d", 365)]:
    p = past(R, ["racer_id", "course"], COLS, wd)
    for c in COLS: R[f"{win}_{c}"] = p[c]
v = past(R, ["venue", "course"], ["one", "win", "win_sashi", "win_mk", "dent_n", "dent_mk"], 365)
for c in v: R[f"ven_{c}"] = v[c]

# レースの中の相手: 1コースの艇・内隣の艇
byc = R.set_index(["race_key", "course"])
c1 = list(zip(R.race_key, [1] * len(R))); inner = list(zip(R.race_key, R.course - 1))
R["c1_nwr"] = byc["nwr"].reindex(c1).values
R["c1_cls"] = byc["cls"].reindex(c1).values
R["in_nwr"] = byc["nwr"].reindex(inner).values
R["in_cls"] = byc["cls"].reindex(inner).values
R["c1_motor"] = byc["motor2"].reindex(c1).values
R["c3_nwr"] = byc["nwr"].reindex(list(zip(R.race_key, [3] * len(R)))).values
R["ven_c1rate"] = (byc["ven_win"] / byc["ven_one"].clip(lower=1)).reindex(c1).values
R["c1_boat"] = byc["boat"].reindex(c1).values
wc = R[R["rank"] == 1].groupby("race_key").course.min()
R["y_c1win"] = (R.race_key.map(wc) == 1).astype(float)
R["y_outwin"] = (R.race_key.map(wc) >= 3).astype(float)


def logit_fit(X, y, l2=1e-4, it=30):
    X = np.column_stack([np.ones(len(X)), X]); w = np.zeros(X.shape[1])
    for _ in range(it):
        p = 1 / (1 + np.exp(-X @ w)); g = X.T @ (y - p) - l2 * w
        H = (X * (p * (1 - p))[:, None]).T @ X + l2 * np.eye(len(w))
        step = np.linalg.solve(H, g); w += step
        if np.abs(step).max() < 1e-8: break
    return w, np.sqrt(np.diag(np.linalg.inv(H)))


def predict(w, X): return 1 / (1 + np.exp(-(np.column_stack([np.ones(len(X)), X]) @ w)))


def auc(y, s):
    o = np.argsort(s); r = np.empty(len(s)); r[o] = np.arange(1, len(s) + 1)
    n1 = y.sum(); n0 = len(y) - n1
    return (r[y == 1].sum() - n1 * (n1 + 1) / 2) / (n1 * n0)


def design(D, cols):
    X = []
    for c in cols:
        if c in ("cls", "c1_cls", "in_cls"): X += [(D[c] == k).astype(float).values for k in CLS[1:]]
        elif c == "course_dummy": X += [(D.course == k).astype(float).values for k in (3, 4)]
        else: X.append(D[c].astype(float).values)
    return np.column_stack(X)


def ll(y, p):
    p = np.clip(p, 1e-9, 1 - 1e-9); return -np.mean(y * np.log(p) + (1 - y) * np.log(1 - p))


def compare(D, base, add, yname, zline, boot=True):
    tr, te = D[D.d < TEST_FROM], D[D.d >= TEST_FROM]
    y_tr, y_te = tr[yname].values, te[yname].values
    w0, _ = logit_fit(design(tr, base), y_tr); w1, se1 = logit_fit(design(tr, base + add), y_tr)
    p0 = predict(w0, design(te, base)); p1 = predict(w1, design(te, base + add))
    a0, a1 = auc(y_te, p0), auc(y_te, p1)
    n = len(te); boots = []; boots_ll = []
    # レース単位のブートストラップ（①は1レースに3行ある。事前登録どおり）
    codes, uniq = pd.factorize(te.race_key.values)
    order = np.argsort(codes, kind="stable"); starts = np.searchsorted(codes[order], np.arange(len(uniq)))
    sizes = np.diff(np.append(starts, len(codes)))
    for _ in range(B if boot else 0):
        r = rng.integers(0, len(uniq), len(uniq))
        i = order[np.repeat(starts[r], sizes[r]) + (np.arange(sizes[r].sum()) - np.repeat(np.cumsum(sizes[r]) - sizes[r], sizes[r]))]
        boots.append(auc(y_te[i], p1[i]) - auc(y_te[i], p0[i])); boots_ll.append(ll(y_te[i], p1[i]) - ll(y_te[i], p0[i]))
    if not boot:
        return {"n_test": int(n), "d_auc": round(a1 - a0, 4), "d_logloss": round(float(ll(y_te, p1) - ll(y_te, p0)), 6)}
    boots = np.array(boots); boots_ll = np.array(boots_ll); z = (a1 - a0) / boots.std()
    seam = {}
    for name, m in [("2024-01..2025-12-02", te.d < SEAM), ("2025-12-03..", te.d >= SEAM)]:
        if m.sum() > 1000: seam[name] = round(float(auc(y_te[m.values], p1[m.values]) - auc(y_te[m.values], p0[m.values])), 4)
    k = design(tr, base).shape[1] + 1
    return {"n_train": int(len(tr)), "n_test": int(n), "test_rate": round(float(y_te.mean()), 4),
            "auc_base": round(a0, 4), "auc_added": round(a1, 4), "d_auc": round(a1 - a0, 4),
            "d_auc_ci95": [round(float(np.percentile(boots, 2.5)), 4), round(float(np.percentile(boots, 97.5)), 4)],
            "d_auc_z": round(float(z), 2), "d_auc_by_seam": seam,
            "d_logloss": round(float(ll(y_te, p1) - ll(y_te, p0)), 6),
            "d_logloss_ci95": [round(float(np.percentile(boots_ll, 2.5)), 6), round(float(np.percentile(boots_ll, 97.5)), 6)],
            "coef_train": {c: {"coef": round(float(w1[k + j]), 4), "z": round(float(w1[k + j] / se1[k + j]), 2)} for j, c in enumerate(add)},
            "pass_b": bool(np.percentile(boots, 2.5) > 0 and z >= zline and a1 - a0 >= 0.001)}


def strat_diff(D, rate, yname, zline, keys=("cls", "band"), band_col="nwr"):
    T = D[(D.d >= TEST_FROM) & D[rate].notna()].copy()
    T["band"] = np.floor(T[band_col].astype(float) * 2)
    q = T[rate].quantile([1 / 3, 2 / 3]).values
    T["tert"] = np.where(T[rate] <= q[0], "low", np.where(T[rate] > q[1], "high", "mid"))
    num = var = wsum = 0.0
    for _, s in T.groupby(list(keys)):
        h, l = s[s.tert == "high"][yname], s[s.tert == "low"][yname]
        if len(h) < 10 or len(l) < 10: continue
        w = len(h) * len(l) / (len(h) + len(l))
        num += w * (h.mean() - l.mean()); wsum += w
        var += w ** 2 * (h.mean() * (1 - h.mean()) / len(h) + l.mean() * (1 - l.mean()) / len(l))
    d = num / wsum; se = np.sqrt(var) / wsum
    return {"cut_low_high": [round(float(x), 4) for x in q], "adjusted_high_minus_low": round(float(d), 4),
            "ci95": [round(float(d - 1.96 * se), 4), round(float(d + 1.96 * se), 4)], "z": round(float(d / se), 2), "pass_c": bool(d / se >= zline)}


def reliability(D, ncol, kcol, nmin=10):
    """データの最後の日までの365日で、1行1選手×コース（級は最後の走の級）。級×コースごとの信頼性を、その組の走数の中央値で。
    コースをまとめると、コースによる率の差が選手の差に混ざる（審査 P1-1）"""
    end = D.d.max(); S = D[D.d > end - pd.Timedelta(days=365)]
    g = S.groupby(["racer_id", "course"]).agg(n=(ncol, "sum"), k=(kcol, "sum"), cls=("cls", "last")).reset_index()
    res = {}
    for c, co in [(c, co) for c in ["A1", "A2", "B1"] for co in sorted(g.course.unique())]:
        key = f"{c}_c{co}"
        s = g[(g.cls == c) & (g.course == co) & (g.n >= nmin)]
        if len(s) < 30: res[key] = None; continue
        p = s.k / s.n; pbar = s.k.sum() / s.n.sum(); nmed = float(s.n.median())
        tv = p.var() - (p * (1 - p) / s.n).mean() * len(s) / (len(s) - 1)
        rel = float(tv / (tv + pbar * (1 - pbar) / nmed)) if tv > 0 else 0.0
        res[key] = {"n_racers": int(len(s)), "median_runs": nmed, "pbar": round(float(pbar), 4),
                  "true_sd": round(float(np.sqrt(max(tv, 0))), 4), "rel_at_median": round(rel, 3),
                  "runs_for_rel_0.5": int(np.ceil(pbar * (1 - pbar) / tv)) if tv > 0 else None}
    res["pass_a"] = all(v is not None and v["rel_at_median"] >= 0.5 for v in res.values())
    return res


def add_rate(D, win, k, n, vk, vn, nmin=10):
    """率（n>=nmin）と欠けの印。足りない選手は会場×コースの期待値で埋める（BOA-1280 と同じ）"""
    nn, kk = D[f"{win}_{n}"], D[f"{win}_{k}"]
    exp = (D[f"ven_{vk}"] / D[f"ven_{vn}"].clip(lower=1)).fillna(0)
    ok = nn >= nmin
    return np.where(ok, kk / nn.clip(lower=1), exp), (~ok).astype(float), np.where(ok, kk / nn.clip(lower=1), np.nan)


PARTS = os.environ.get("XA_PARTS", "q3,q1,d2").split(",")
out = json.load(open(OUT)) if os.environ.get("XA_MERGE") == "1" and os.path.exists(OUT) else {}
out |= {"prereg": "docs/design/course-grid-six-boats/analysis/x-axes-prereg.md",
       "generated_at": datetime.datetime.now(datetime.timezone.utc).isoformat(),
       "data": {"source": "公式 K・B ファイルの写し（~/boatrace-archive-backup/kb-archive/parsed）", "date_min": str(R.d.min().date()), "date_max": str(R.d.max().date()),
                "train": f"2020-02-01..{(TEST_FROM - pd.Timedelta(days=1)).date()}", "test": f"{TEST_FROM.date()}..{R.d.max().date()}",
                "note_vs_ticket": "票の学習の始まり 2019-04 → 写しの最古の 2020-02（取りまとめの判断 2026-12-04）",
                "sha256_runs_pkl": hashlib.sha256(open(os.path.join(W, "runs.pkl"), "rb").read()).hexdigest()[:16]}}
P = R[R.race_ok & R.nwr.notna() & R.c1_nwr.notna() & R.motor2.notna()].copy()
P["ven_rate"] = P.ven_win / P.ven_one.clip(lower=1)

# ③
Q3 = P[P.course == 2].copy() if "q3" in PARTS else P.iloc[:0].copy(); res3 = {"population": "2コースの艇（race_ok）", "n": int(len(Q3)), "z_line": 2.73, "axes": {}}
for axis, kc in ([("S2_sashi", "win_sashi"), ("M2_makuri", "win_mk")] if "q3" in PARTS else []):
    res3["axes"][axis] = {"reliability_365d": reliability(Q3, "one", kc)}
    for win in ["all", "365d"]:
        Q3["sub_rate"], Q3["sub_miss"], _ = add_rate(Q3, win, "win", "one", "win", "one")
        Q3["x_rate"], Q3["x_miss"], Q3["x_raw"] = add_rate(Q3, win, kc, "one", kc, "one")
        Q3["x_rate10"] = Q3.x_rate * 10; Q3["sub10"] = Q3.sub_rate * 10
        base = ["cls", "nwr", "motor2", "c1_cls", "c1_nwr", "ven_rate", "sub10", "sub_miss"]
        # x_miss は sub_miss と同じ分母なので同じ列になる（係数は意味を持たない。害は無い、審査 P3-3）
        r = {}
        for y in ["win", "top2"]:
            r[y] = {"compare": compare(Q3, base, ["x_rate10", "x_miss"], y, 2.73), "strat": strat_diff(Q3, "x_raw", y, 2.73)}
        Q3["x_rate"], Q3["x_miss"], _ = add_rate(Q3, win, kc, "one", kc, "one", nmin=30)
        Q3["x_rate10"] = Q3.x_rate * 10
        r["sensitivity_nmin30"] = compare(Q3, base, ["x_rate10", "x_miss"], "win", 2.73, boot=False)
        r["pass"] = bool(res3["axes"][axis]["reliability_365d"]["pass_a"] and r["win"]["compare"]["pass_b"] and r["win"]["strat"]["pass_c"])
        res3["axes"][axis][win] = r
if "q3" in PARTS: out["q3_course2"] = res3

# ①
Q1 = P[P.course.isin([2, 3, 4]) & P.in_nwr.notna()].copy() if "q1" in PARTS else P.iloc[:0].copy(); res1 = {"population": "2〜4コースの艇（race_ok、凹んだレースだけに絞らない）", "n": int(len(Q1)), "z_line": 2.50, "axes": {}}

for axis, kc, nc in ([("K1_makuri", "win_mk", "one"), ("K2_makuri_when_inner_dent", "dent_mk", "dent_n")] if "q1" in PARTS else []):
    res1["axes"][axis] = {"reliability_365d": reliability(Q1, nc, kc, nmin=10), "reliability_365d_nmin3": reliability(Q1, nc, kc, nmin=3) if nc != "one" else None}
    for win in ["all", "365d"]:
        Q1["sub_rate"], Q1["sub_miss"], _ = add_rate(Q1, win, "win", "one", "win", "one")
        Q1["x_rate"], Q1["x_miss"], Q1["x_raw"] = add_rate(Q1, win, kc, nc, kc, nc, nmin=10)
        Q1["x_rate10"] = Q1.x_rate * 10; Q1["sub10"] = Q1.sub_rate * 10
        base = ["cls", "nwr", "motor2", "ex_rank_f", "in_cls", "in_nwr", "c1_nwr", "course_dummy", "ven_rate", "sub10", "sub_miss"]
        Q1["ex_rank_f"] = Q1.ex_rank.fillna(3.5)
        r = {"win": {"compare": compare(Q1, base, ["x_rate10", "x_miss"], "win", 2.50), "strat": strat_diff(Q1, "x_raw", "win", 2.50, keys=("cls", "band", "course"))}}
        for sens_n in ([3, 30] if nc != "one" else [30]):
            Q1["x_rate"], Q1["x_miss"], _ = add_rate(Q1, win, kc, nc, kc, nc, nmin=sens_n)
            Q1["x_rate10"] = Q1.x_rate * 10
            r[f"sensitivity_nmin{sens_n}"] = compare(Q1, base, ["x_rate10", "x_miss"], "win", 2.50, boot=False)
        r["d_auc_by_course"] = {}
        Q1["x_rate"], Q1["x_miss"], _ = add_rate(Q1, win, kc, nc, kc, nc, nmin=10); Q1["x_rate10"] = Q1.x_rate * 10
        for co in (2, 3, 4):
            r["d_auc_by_course"][co] = compare(Q1[Q1.course == co], [b for b in base if b != "course_dummy"], ["x_rate10", "x_miss"], "win", 2.50, boot=False)
        r["pass"] = bool(res1["axes"][axis]["reliability_365d"]["pass_a"] and r["win"]["compare"]["pass_b"] and r["win"]["strat"]["pass_c"])
        res1["axes"][axis][win] = r
if "q1" in PARTS: res1["inner_dent_share"] = {int(c): round(float(Q1[Q1.course == c].inner_dent.mean()), 4) for c in (2, 3, 4)}
if "q1" in PARTS: out["q1_dent_outer"] = res1

# ③-D2（票の直しによる追加の軸）と、前付けの事実の1枚
if "d2" in PARTS:
    QD = P[(P.course == 2) & P.c1_nwr.notna() & P.c3_nwr.notna() & P.c1_motor.notna()].copy()
    resd = {"population": "2コースの艇（race_ok）", "n": int(len(QD)), "z_line": 2.50,
            "reliability_365d": reliability(QD, "ok_n", "d2_n"), "reliability_365d_nmin30": reliability(QD, "ok_n", "d2_n", nmin=30)}
    for win in ["all", "365d"]:
        n_ok = QD[f"{win}_ok_n"]
        QD["sub_st"] = np.where(n_ok >= 10, QD[f"{win}_st_ok"] / n_ok.clip(lower=1), np.nan)
        QD["sub_miss"] = QD.sub_st.isna().astype(float); QD["sub_st100"] = QD.sub_st.fillna(QD.sub_st.mean()) * 100
        QD["x_raw"] = np.where(n_ok >= 10, QD[f"{win}_d2_n"] / n_ok.clip(lower=1), np.nan)
        QD["x_rate10"] = QD.x_raw.fillna(np.nanmean(QD.x_raw)) * 10
        base = ["c1_cls", "c1_nwr", "c1_motor", "cls", "nwr", "motor2", "c3_nwr", "ven_c1rate", "sub_st100", "sub_miss"]
        r = {}
        for y in ["y_c1win", "y_outwin"]:
            r[y] = {"compare": compare(QD, base, ["x_rate10"], y, 2.50),
                    "strat": strat_diff(QD, "x_raw", y, 2.50, keys=("c1_cls", "band"), band_col="c1_nwr")}
        QD["x_raw30"] = np.where(n_ok >= 30, QD[f"{win}_d2_n"] / n_ok.clip(lower=1), np.nan)
        QD["x_rate10"] = QD.x_raw30.fillna(np.nanmean(QD.x_raw30)) * 10
        r["sensitivity_nmin30"] = compare(QD, base, ["x_rate10"], "y_c1win", 2.50, boot=False)
        r["pass"] = bool(resd["reliability_365d"]["pass_a"] and r["y_c1win"]["compare"]["pass_b"] and r["y_c1win"]["strat"]["pass_c"])
        resd[win] = r
    out["q3_d2_dent_rate"] = resd
    # D2 の層の差の感度（審査 2026-12-04。結果を見た後の追加で、合否には使わない）: 2コースの選手自身の級・勝率・平均 ST もそろえる
    def strat_keys(T, x, y, keys):
        """層 keys の中の、x の上位1/3 − 下位1/3 の y の差（件数で重みつき）。band は1コースの艇、band2 は自分の勝率の0.5刻み"""
        T = T[T[x].notna()].copy(); T["band"] = np.floor(T.c1_nwr.astype(float) * 2); T["band2"] = np.floor(T.nwr.astype(float) * 2)
        q = T[x].quantile([1 / 3, 2 / 3]).values
        T["tert"] = np.where(T[x] <= q[0], "low", np.where(T[x] > q[1], "high", "mid"))
        num = var = wsum = 0.0
        for _, g in T.groupby(list(keys)):
            h, l = g[g.tert == "high"][y], g[g.tert == "low"][y]
            if len(h) < 10 or len(l) < 10: continue
            w = len(h) * len(l) / (len(h) + len(l)); num += w * (h.mean() - l.mean()); wsum += w
            var += w ** 2 * (h.mean() * (1 - h.mean()) / len(h) + l.mean() * (1 - l.mean()) / len(l))
        d = num / wsum; se = np.sqrt(var) / wsum
        return {"d": round(float(d), 4), "z": round(float(d / se), 2)}
    n_ok = QD["all_ok_n"]
    QD["x_raw"] = np.where(n_ok >= 10, QD["all_d2_n"] / n_ok.clip(lower=1), np.nan)
    QD["sub_st"] = np.where(n_ok >= 10, QD["all_st_ok"] / n_ok.clip(lower=1), np.nan)
    T = QD[QD.d >= TEST_FROM].copy(); T["st_t"] = pd.qcut(T.sub_st, 5, labels=False)
    resd["sensitivity_strata_all"] = {
        "corr_with_self_nwr": round(float(T[["x_raw", "nwr"]].corr().iloc[0, 1]), 3),
        "corr_with_self_avg_st": round(float(T[["x_raw", "sub_st"]].corr().iloc[0, 1]), 3),
        "mean_by_self_cls": {k: round(float(v), 4) for k, v in T.groupby("cls").x_raw.mean().items()},
        **{y: {lab: strat_keys(T, "x_raw", y, keys) for lab, keys in [
            ("c1", ("c1_cls", "band")), ("c1_self_cls", ("c1_cls", "band", "cls")),
            ("c1_self_cls_nwr", ("c1_cls", "band", "cls", "band2")), ("c1_self_cls_nwr_st5", ("c1_cls", "band", "cls", "band2", "st_t"))]}
           for y in ["y_c1win", "y_outwin"]},
    }
    # 前付けの事実: 3号艇以上が2コース vs 2号艇が2コース（検証の期間）
    # 主は1コースの艇と2コースの艇（自分）の両方の級×勝率0.5刻みでそろえた差。1コースの艇だけでそろえた値は副（審査 2026-12-04、前付けする選手は強い）
    F2 = P[(P.course == 2) & (P.d >= TEST_FROM) & P.c1_nwr.notna() & (P.boat >= 2)].copy()
    F2["maeduke"] = (F2.boat >= 3).astype(float)
    F2["y_c2win"] = (F2.race_key.map(wc) == 2).astype(float)
    F2["band"] = np.floor(F2.c1_nwr.astype(float) * 2); F2["band2"] = np.floor(F2.nwr.astype(float) * 2)
    def fd(T, y, keys):
        num = var = wsum = 0.0; nh = 0
        for _, g in T.groupby(list(keys)):
            h, l = g[g.maeduke == 1][y], g[g.maeduke == 0][y]
            if len(h) < 10 or len(l) < 10: continue
            w = len(h) * len(l) / (len(h) + len(l)); num += w * (h.mean() - l.mean()); wsum += w; nh += len(h)
            var += w ** 2 * (h.mean() * (1 - h.mean()) / len(h) + l.mean() * (1 - l.mean()) / len(l))
        d = num / wsum; se = np.sqrt(var) / wsum
        return {"adjusted_diff": round(float(d), 4), "ci95": [round(float(d - 1.96 * se), 4), round(float(d + 1.96 * se), 4)], "n_maeduke_used": int(nh)}
    C1, BOTH = ("c1_cls", "band"), ("c1_cls", "band", "cls", "band2")
    fact = {"n_maeduke": int(F2.maeduke.sum()), "n_normal": int((F2.maeduke == 0).sum()), "period": f"{TEST_FROM.date()}..{R.d.max().date()}",
            "note": "関連で、原因は言えない。race_ok（F・出遅れのレースを外す）。会場は層に入れていない",
            "self_cls_share": {k: F2[F2.maeduke == m].cls.value_counts(normalize=True).round(3).to_dict() for k, m in [("maeduke", 1), ("normal", 0)]},
            "self_nwr_mean": {k: round(float(F2[F2.maeduke == m].nwr.mean()), 3) for k, m in [("maeduke", 1), ("normal", 0)]}}
    for y in ["y_c1win", "y_outwin", "y_c2win"]:
        fact[y] = {"raw_maeduke": round(float(F2[F2.maeduke == 1][y].mean()), 4), "raw_normal": round(float(F2[F2.maeduke == 0][y].mean()), 4),
                   "main_c1_and_self": fd(F2, y, BOTH), "sub_c1_only": fd(F2, y, C1), "boat1_in_c1_only": fd(F2[F2.c1_boat == 1], y, BOTH)}
    # 前付けの常連か（検証の期間より前の前付けの回数 20 以上）
    R2 = R[(R.course == 2) & R.race_ok]
    prior = R2[(R2.boat >= 3) & (R2.d < TEST_FROM)].groupby("racer_id").size()
    F2["heavy"] = F2.racer_id.map(prior).fillna(0) >= 20
    fact["by_inya_prior20"] = {lab: {"n_maeduke": int(sub.maeduke.sum()), "y_c1win": fd(sub, "y_c1win", BOTH), "y_outwin": fd(sub, "y_outwin", BOTH)}
                               for lab, sub in [("20回以上", F2[(F2.maeduke == 0) | F2.heavy]), ("20回未満", F2[(F2.maeduke == 0) | ~F2.heavy])]}
    out["fact_maeduke_course2"] = fact

json.dump(out, open(OUT, "w"), ensure_ascii=False, indent=1)
for q in [k for k in ["q3_course2", "q1_dent_outer"] if k in out and k.split("_")[0] in PARTS]:
    for a, x in out[q]["axes"].items():
        rel = {k: (v or {}).get("rel_at_median") for k, v in x["reliability_365d"].items() if k != "pass_a"}
        for win in ["all", "365d"]:
            c = x[win]["win"]["compare"]; s = x[win]["win"]["strat"]
            print(q, a, win, "rel", rel, "dAUC", c["d_auc"], c["d_auc_ci95"], "z", c["d_auc_z"], "seam", c["d_auc_by_seam"], "strat", s["adjusted_high_minus_low"], "z", s["z"], "PASS" if x[win]["pass"] else "-")
if "d2" in PARTS:
    x = out["q3_d2_dent_rate"]
    print("D2 rel", {k: (v or {}).get("rel_at_median") for k, v in x["reliability_365d"].items() if k != "pass_a"})
    for win in ["all", "365d"]:
        for y in ["y_c1win", "y_outwin"]:
            c = x[win][y]["compare"]; st_ = x[win][y]["strat"]
            print("D2", win, y, "dAUC", c["d_auc"], c["d_auc_ci95"], "z", c["d_auc_z"], "strat", st_["adjusted_high_minus_low"], "z", st_["z"], "PASS" if x[win]["pass"] else "-")
    print("D2 感度", out["q3_d2_dent_rate"]["sensitivity_strata_all"])
    print("前付け", json.dumps(out["fact_maeduke_course2"], ensure_ascii=False))

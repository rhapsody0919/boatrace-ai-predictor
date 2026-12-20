#!/usr/bin/env python3
"""2・3コースが壁になるか（外の艇のまくり系1着）は選手の特徴として効くか（事前登録 docs/design/course-grid-six-boats/analysis/wall-course23-prereg.md）。

  python3 -I scripts/analysis/wall-course23/analyze.py <work_dir> <out_json>

入力は extract-runs.py の runs.pkl。本番 DB には繋がない。ロジット・AUC・層の差・信頼性は x-axes-sashi-makuri / BOA-1280 と同じ作り。
軸 W2: 2コースの過去の走のうち、3〜6コースの艇がまくり系で1着だった割合。W3: 3コースの過去の走のうち、4〜6コースの艇がまくり系で1着だった割合
"""
import sys, os, json, hashlib, datetime
import numpy as np, pandas as pd

W, OUT = sys.argv[1], sys.argv[2]
TEST_FROM = pd.Timestamp("2024-01-01")
SEAM = pd.Timestamp("2025-12-03")
B = int(os.environ.get("WC_BOOT", "200"))
ZL = 2.73
rng = np.random.default_rng(1220)
CLS = ["A1", "A2", "B1", "B2"]
MK = {"まくり", "まくり差し"}

R0 = pd.read_pickle(os.path.join(W, "runs.pkl"))
R0 = R0[R0.course.notna() & R0.racer_id.notna() & R0.race_ok].copy()
R0["course"] = R0.course.astype(int)
R0["dn"] = (R0.d - pd.Timestamp("2000-01-01")).dt.days.astype(int)
win = R0[R0["rank"] == 1].groupby("race_key").agg(wc=("course", "min"), tech=("technique", "first"))
R0 = R0.merge(win, left_on="race_key", right_index=True, how="left")
R0["mk"] = R0.tech.isin(MK)
R0["is_a1"] = (R0.cls == "A1").astype(float)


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
            res = np.empty(len(dn)); res[o] = cs[lo] - cs[lo2]
            out[c][idx] = res
    return out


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


def ll(y, p):
    p = np.clip(p, 1e-9, 1 - 1e-9); return -np.mean(y * np.log(p) + (1 - y) * np.log(1 - p))


def design(D, cols):
    X = []
    for c in cols:
        if c in ("cls", "c1_cls"): X += [(D[c] == k).astype(float).values for k in CLS[1:]]
        else: X.append(D[c].astype(float).values)
    return np.column_stack(X)


def compare(D, base, add, yname, boot=True):
    tr, te = D[D.d < TEST_FROM], D[D.d >= TEST_FROM]
    y_tr, y_te = tr[yname].values, te[yname].values
    w0, _ = logit_fit(design(tr, base), y_tr); w1, se1 = logit_fit(design(tr, base + add), y_tr)
    p0 = predict(w0, design(te, base)); p1 = predict(w1, design(te, base + add))
    a0, a1 = auc(y_te, p0), auc(y_te, p1)
    if not boot:
        return {"n_test": int(len(te)), "d_auc": round(a1 - a0, 4), "d_logloss": round(float(ll(y_te, p1) - ll(y_te, p0)), 6)}
    boots, boots_ll = [], []
    codes, uniq = pd.factorize(te.race_key.values)   # レース単位のブートストラップ
    order = np.argsort(codes, kind="stable"); starts = np.searchsorted(codes[order], np.arange(len(uniq)))
    sizes = np.diff(np.append(starts, len(codes)))
    for _ in range(B):
        r = rng.integers(0, len(uniq), len(uniq))
        i = order[np.repeat(starts[r], sizes[r]) + (np.arange(sizes[r].sum()) - np.repeat(np.cumsum(sizes[r]) - sizes[r], sizes[r]))]
        boots.append(auc(y_te[i], p1[i]) - auc(y_te[i], p0[i])); boots_ll.append(ll(y_te[i], p1[i]) - ll(y_te[i], p0[i]))
    boots = np.array(boots); boots_ll = np.array(boots_ll); z = (a1 - a0) / boots.std()
    seam = {}
    for name, m in [("2024-01..2025-12-02", te.d < SEAM), ("2025-12-03..", te.d >= SEAM)]:
        if m.sum() > 1000: seam[name] = round(float(auc(y_te[m.values], p1[m.values]) - auc(y_te[m.values], p0[m.values])), 4)
    k = design(tr, base).shape[1] + 1
    return {"n_train": int(len(tr)), "n_test": int(len(te)), "test_rate": round(float(y_te.mean()), 4),
            "auc_base": round(a0, 4), "auc_added": round(a1, 4), "d_auc": round(a1 - a0, 4),
            "d_auc_ci95": [round(float(np.percentile(boots, 2.5)), 4), round(float(np.percentile(boots, 97.5)), 4)],
            "d_auc_z": round(float(z), 2), "d_auc_by_seam": seam,
            "d_logloss": round(float(ll(y_te, p1) - ll(y_te, p0)), 6),
            "d_logloss_ci95": [round(float(np.percentile(boots_ll, 2.5)), 6), round(float(np.percentile(boots_ll, 97.5)), 6)],
            "coef_train": {c: {"coef": round(float(w1[k + j]), 4), "z": round(float(w1[k + j] / se1[k + j]), 2)} for j, c in enumerate(add)},
            "pass_b": bool(np.percentile(boots, 2.5) > 0 and z >= ZL and a1 - a0 >= 0.001)}


def strat_diff(T, rate, yname, keys):
    """層 keys の中の、rate の上位1/3 − 下位1/3 の yname の差（件数で重みつき）。三分位の線は検証期間の rate のある行で決める"""
    T = T[(T.d >= TEST_FROM) & T[rate].notna()].copy()
    q = T[rate].quantile([1 / 3, 2 / 3]).values
    T["tert"] = np.where(T[rate] <= q[0], "low", np.where(T[rate] > q[1], "high", "mid"))
    num = var = wsum = 0.0; used = 0
    for _, s in T.groupby(list(keys)):
        h, l = s[s.tert == "high"][yname], s[s.tert == "low"][yname]
        if len(h) < 10 or len(l) < 10: continue
        w = len(h) * len(l) / (len(h) + len(l)); num += w * (h.mean() - l.mean()); wsum += w; used += len(h) + len(l)
        var += w ** 2 * (h.mean() * (1 - h.mean()) / len(h) + l.mean() * (1 - l.mean()) / len(l))
    d = num / wsum; se = np.sqrt(var) / wsum
    return {"cut_low_high": [round(float(x), 4) for x in q], "adjusted_high_minus_low": round(float(d), 4),
            "ci95": [round(float(d - 1.96 * se), 4), round(float(d + 1.96 * se), 4)], "z": round(float(d / se), 2),
            "n_rows_used": int(used), "pass_c": bool(d / se >= ZL)}


def reliability(D, nmin=10):
    """データの最後の日までの365日で、1行1選手（級は最後の走の級）。級ごとの信頼性を、走数の中央値で"""
    end = D.d.max(); S = D[D.d > end - pd.Timedelta(days=365)]
    g = S.groupby("racer_id").agg(n=("one", "sum"), k=("ev", "sum"), cls=("cls", "last")).reset_index()
    res = {}
    for c in ["A1", "A2", "B1"]:
        s = g[(g.cls == c) & (g.n >= nmin)]
        if len(s) < 30: res[c] = None; continue
        p = s.k / s.n; pbar = s.k.sum() / s.n.sum(); nmed = float(s.n.median())
        tv = p.var() - (p * (1 - p) / s.n).mean() * len(s) / (len(s) - 1)
        rel = float(tv / (tv + pbar * (1 - pbar) / nmed)) if tv > 0 else 0.0
        res[c] = {"n_racers": int(len(s)), "median_runs": nmed, "pbar": round(float(pbar), 4),
                  "true_sd": round(float(np.sqrt(max(tv, 0))), 4), "rel_at_median": round(rel, 3),
                  "runs_for_rel_0.5": int(np.ceil(pbar * (1 - pbar) / tv)) if tv > 0 else None}
    res["pass_a"] = all(v is not None and v["rel_at_median"] >= 0.5 for v in res.values())
    return res


def reliability_all_window(Q, nmin=10):
    """事前登録の外の記述（合否なし）: 全期間の窓の率の信頼性。検証期間の各選手の最後の走の時点の全期間の走数と事象数、級ごと"""
    L = Q[Q.d >= TEST_FROM].groupby("racer_id").tail(1)
    res = {}
    for c in ["A1", "A2", "B1"]:
        s = L[(L.cls == c) & (L.all_one >= nmin)]
        p = s.all_ev / s.all_one; pbar = s.all_ev.sum() / s.all_one.sum(); nmed = float(s.all_one.median())
        tv = p.var() - (p * (1 - p) / s.all_one).mean() * len(s) / (len(s) - 1)
        res[c] = {"n_racers": int(len(s)), "median_runs": nmed, "true_sd": round(float(np.sqrt(max(tv, 0))), 4),
                  "rel_at_median": round(float(tv / (tv + pbar * (1 - pbar) / nmed)), 3) if tv > 0 else 0.0}
    return res


def build(course):
    """course（2 か 3）の母集団。外の艇は course+1〜6。事象 ev: 1着が外のコースでまくり系"""
    outer = R0[R0.course > course]
    og = outer.groupby("race_key").agg(out_a1=("is_a1", "sum"), out_nwr_mean=("nwr", "mean"), out_nwr_max=("nwr", "max"), out_motor_max=("motor2", "max"))
    c1 = R0[R0.course == 1].set_index("race_key")[["cls", "nwr"]].rename(columns={"cls": "c1_cls", "nwr": "c1_nwr"})
    Q = R0[R0.course == course].merge(og, left_on="race_key", right_index=True, how="left").merge(c1, left_on="race_key", right_index=True, how="left")
    Q = Q[Q.nwr.notna() & Q.motor2.notna() & Q.c1_nwr.notna() & Q.out_nwr_max.notna() & Q.cls.notna() & Q.c1_cls.notna()].copy()
    Q = Q.sort_values(["racer_id", "dn"]).reset_index(drop=True)
    Q["ev"] = ((Q.wc > course) & Q.mk).astype(float)
    Q["y_out"] = Q.ev
    Q["y_c1"] = (Q.wc == 1).astype(float)
    Q["one"] = 1.0
    Q["st_ok"] = Q.st.fillna(0.0)
    for wn, wd in [("all", None), ("365d", 365)]:
        p = past(Q, ["racer_id"], ["one", "ev", "st_ok"], wd)
        for c in p: Q[f"{wn}_{c}"] = p[c]
    v = past(Q, ["venue"], ["one", "ev"], 365)
    for c in v: Q[f"ven_{c}"] = v[c]
    Q["ven_rate"] = (Q.ven_ev / Q.ven_one.clip(lower=1)) * 10
    Q["band"] = np.floor(Q.nwr.astype(float) * 2); Q["oband"] = np.floor(Q.out_nwr_max.astype(float))
    return Q


out = {"prereg": "docs/design/course-grid-six-boats/analysis/wall-course23-prereg.md",
       "generated_at": datetime.datetime.now(datetime.timezone.utc).isoformat(),
       "data": {"source": "公式 K・B ファイルの写し（~/boatrace-archive-backup/kb-archive/parsed）", "date_min": str(R0.d.min().date()), "date_max": str(R0.d.max().date()),
                "train": f"2020-02-01..{(TEST_FROM - pd.Timedelta(days=1)).date()}", "test": f"{TEST_FROM.date()}..{R0.d.max().date()}",
                "n_race_ok": int(R0.race_key.nunique()), "sha256_runs_pkl": hashlib.sha256(open(os.path.join(W, "runs.pkl"), "rb").read()).hexdigest()[:16]}}

for axis, course in [("W2", 2), ("W3", 3)]:
    Q = build(course)
    res = {"population": f"{course}コースの艇（race_ok）", "event": f"1着が{course + 1}〜6コースで決まり手がまくり・まくり差し", "n": int(len(Q)),
           "z_line": ZL, "reliability_365d": reliability(Q), "reliability_365d_nmin30": reliability(Q, 30)}
    res["reliability_all_window_descriptive"] = reliability_all_window(Q)
    te = Q[Q.d >= TEST_FROM]
    res["fact_test_event_rate_by_cls"] = {c: {"n": int((te.cls == c).sum()), "rate": round(float(te[te.cls == c].ev.mean()), 4)} for c in CLS}
    res["fact_test_event_rate"] = round(float(te.ev.mean()), 4)
    for wn in ["all", "365d"]:
        n = Q[f"{wn}_one"]
        Q["sub_st"] = np.where(n >= 10, Q[f"{wn}_st_ok"] / n.clip(lower=1), np.nan)
        Q["sub_miss"] = Q.sub_st.isna().astype(float); Q["sub_st100"] = Q.sub_st.fillna(Q.sub_st.mean()) * 100
        Q["x_raw"] = np.where(n >= 10, Q[f"{wn}_ev"] / n.clip(lower=1), np.nan)
        Q["x_rate10"] = Q.x_raw.fillna(Q.ven_rate / 10) * 10   # 足りない選手は会場の期待値で埋める
        Q["x_miss"] = Q.x_raw.isna().astype(float)
        base = ["cls", "nwr", "motor2", "sub_st100", "sub_miss", "out_a1", "out_nwr_mean", "out_nwr_max", "out_motor_max", "c1_cls", "c1_nwr", "ven_rate"]
        r = {}
        T = Q.copy(); T["st_q5"] = pd.qcut(T.sub_st.where(T.d >= TEST_FROM), 5, labels=False)
        T["motor_q3"] = pd.qcut(T.motor2.where(T.d >= TEST_FROM), 3, labels=False)
        K0 = ("cls", "band", "oband"); T["all_rows"] = 1
        for y in ["y_out", "y_c1"]:
            r[y] = {"compare": compare(Q, base, ["x_rate10", "x_miss"], y), "strat": strat_diff(T, "x_raw", y, K0),
                    "strat_plus_st5": strat_diff(T, "x_raw", y, K0 + ("st_q5",)),
                    "strat_plus_st5_motor3": strat_diff(T, "x_raw", y, K0 + ("st_q5", "motor_q3")),
                    # 結果を見た後の追加（審査 2026-12-20）: 層の差が何で減るかの分解。合否に使わない
                    "decomp_none": strat_diff(T, "x_raw", y, ("all_rows",)), "decomp_cls": strat_diff(T, "x_raw", y, ("cls",)),
                    "decomp_cls_band": strat_diff(T, "x_raw", y, ("cls", "band")),
                    # 結果を見た後の追加の感度（合否に使わない）: 会場の違い（選手の主な会場の癖）が混ざっていないか
                    "strat_plus_st5_venue": strat_diff(T, "x_raw", y, K0 + ("st_q5", "venue"))}
        n30 = np.where(n >= 30, Q[f"{wn}_ev"] / n.clip(lower=1), np.nan)
        Q["x_rate10"] = pd.Series(n30).fillna(Q.ven_rate / 10).values * 10; Q["x_miss"] = np.isnan(n30).astype(float)
        r["sensitivity_nmin30"] = compare(Q, base, ["x_rate10", "x_miss"], "y_out", boot=False)
        Tt = T[(T.d >= TEST_FROM) & T.x_raw.notna()]
        r["copy_check"] = {"corr_avg_st": round(float(Tt[["x_raw", "sub_st"]].corr().iloc[0, 1]), 3),
                           "corr_nwr": round(float(Tt[["x_raw", "nwr"]].corr().iloc[0, 1]), 3),
                           "mean_by_cls": {k: round(float(v), 4) for k, v in Tt.groupby("cls").x_raw.mean().items()},
                           "avg_st_by_cls": {k: round(float(v), 4) for k, v in Tt.groupby("cls").sub_st.mean().items()}}
        r["pass"] = bool(res["reliability_365d"]["pass_a"] and r["y_out"]["compare"]["pass_b"] and r["y_out"]["strat"]["pass_c"])
        r["copy_flag_st5"] = bool(abs(r["y_out"]["strat_plus_st5"]["z"]) < ZL)
        res[wn] = r
    out[axis] = res
    print(axis, "rel", {k: (v or {}).get("rel_at_median") for k, v in res["reliability_365d"].items() if k != "pass_a"}, "event rate", res["fact_test_event_rate"])
    for wn in ["all", "365d"]:
        r = res[wn]; c = r["y_out"]["compare"]
        print(axis, wn, "dAUC", c["d_auc"], c["d_auc_ci95"], "z", c["d_auc_z"], "seam", c["d_auc_by_seam"], "strat", r["y_out"]["strat"]["adjusted_high_minus_low"], "z", r["y_out"]["strat"]["z"],
              "+st5", r["y_out"]["strat_plus_st5"]["adjusted_high_minus_low"], "z", r["y_out"]["strat_plus_st5"]["z"], "PASS" if r["pass"] else "-", "COPY" if r["copy_flag_st5"] else "")
        print("   c1:", r["y_c1"]["compare"]["d_auc"], r["y_c1"]["compare"]["d_auc_ci95"], "corr", r["copy_check"]["corr_avg_st"], r["copy_check"]["corr_nwr"])

json.dump(out, open(OUT, "w"), ensure_ascii=False, indent=1)

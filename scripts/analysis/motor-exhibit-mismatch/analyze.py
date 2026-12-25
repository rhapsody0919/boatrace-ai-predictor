"""モーター（公式・自前90日）／ボート × 展示タイムの食い違いの検証（事前登録の線は docs/design/race-detail-ui-unify/analysis/motor-exhibit-mismatch.md）。
使い方: .venv/bin/python -I analyze.py <prepped.pkl> <result.json>"""
import sys, json, datetime, numpy as np, pandas as pd
import statsmodels.api as sm, statsmodels.formula.api as smf
from scipy import stats
RNG = np.random.default_rng(20261225); NB = 1000
d = pd.read_pickle(sys.argv[1])
d = d[["race_id", "race_date", "venue_code", "course", "grade", "w_rank", "wr_band", "M", "MO", "B", "E", "win", "top2", "top3", "month", "half", "split"]].copy()
d["race_key"] = d.groupby("race_id", sort=False).ngroup(); d = d.drop(columns=["race_id"])
for c in ["grade", "wr_band", "M", "MO", "B", "E", "month", "half", "split"]:
    d[c] = d[c].astype(str)
d = d.reset_index(drop=True)
OUTS = ["win", "top2", "top3"]
# 会場×コースの基準（全期間の経験率のロジット）を offset に。A・B の両方に同じく入るので差には効かない
for y in OUTS:
    p = d.groupby(["venue_code", "course"])[y].transform("mean").clip(0.002, 0.998)
    d[f"off_{y}"] = np.log(p / (1 - p))
CTRL = "C(course):C(grade) + C(course):C(w_rank) + C(wr_band)"

_GID = {}
def _gid(df, keys):
    k = tuple(keys)
    if k not in _GID:
        g = df.groupby(keys, observed=True, sort=False)
        _GID[k] = (g.ngroup().values, g.size().reset_index()[keys])
    return _GID[k]

def predict_rows(df, y, terms, keys, train=None):
    """keys の組（venue×course を含むので offset も決まる）で束ねて GLM。train は学習に使う行の真偽（None は全行）"""
    gid, cells = _gid(df, keys)
    w = np.ones(len(df)) if train is None else train.astype(float)
    n = np.bincount(gid, weights=w, minlength=len(cells)); sy = np.bincount(gid, weights=w * df[y].values, minlength=len(cells))
    off = np.bincount(gid, weights=df[f"off_{y}"].values, minlength=len(cells)) / np.bincount(gid, minlength=len(cells))
    c = cells.copy(); c["p"] = np.where(n > 0, sy / np.maximum(n, 1), 0); c["off"] = off
    fitc = c[n > 0]
    m = smf.glm(f"p ~ {CTRL}{' + ' + terms if terms else ''}", data=fitc, family=sm.families.Binomial(),
                var_weights=n[n > 0], offset=fitc["off"]).fit()
    pred = np.clip(m.predict(c, offset=c["off"]).values, 1e-6, 1 - 1e-6)
    return pred[gid]

def boot_ci(num_by_m, den_by_m):
    months = num_by_m.index; idx = RNG.integers(0, len(months), (NB, len(months)))
    a, b = num_by_m.values[idx].sum(1), den_by_m.values[idx].sum(1)
    return np.percentile(a / b, [2.5, 97.5])

def cell_excess(df, mask, pred, y):
    """セルの 実測−予測（pt）と月ブロックの 95% 区間、前半・後半"""
    s = df.loc[mask].assign(o=df.loc[mask, y], e=pred[mask.values])
    num = (s.o - s.e).groupby(s.month).sum(); den = s.groupby("month").size()
    lo, hi = boot_ci(num, den)
    halves = {h: round(float((x.o - x.e).sum() / len(x) * 100), 2) for h, x in s.groupby("half")}
    return {"n": int(len(s)), "rate": round(float(s.o.mean() * 100), 2), "expected": round(float(s.e.mean() * 100), 2),
            "excess_pt": round(float((s.o - s.e).mean() * 100), 2), "ci95": [round(lo * 100, 2), round(hi * 100, 2)], "halves": halves}

def diff_excess(df, m1, m2, pred, y):
    """2つのセルの (実測−予測) の差（pt）と区間"""
    r = df.assign(res=df[y] - pred)
    a = r[m1.values].groupby("month").res.agg(["sum", "size"]); b = r[m2.values].groupby("month").res.agg(["sum", "size"])
    j = a.join(b, lsuffix="a", rsuffix="b", how="outer").fillna(0)
    idx = RNG.integers(0, len(j), (NB, len(j)))
    v = j.values[idx].sum(1); stat = v[:, 0] / v[:, 1] - v[:, 2] / v[:, 3]
    pt = a["sum"].sum() / a["size"].sum() - b["sum"].sum() / b["size"].sum()
    halves = {}
    for h, x in r.groupby("half"):
        ma, mb = m1[x.index] if False else m1.values[r.half.values == h], m2.values[r.half.values == h]
        halves[h] = round(float((x.res.values[ma].mean() - x.res.values[mb].mean()) * 100), 2)
    return {"diff_pt": round(float(pt * 100), 2), "ci95": [round(float(np.percentile(stat, 2.5) * 100), 2), round(float(np.percentile(stat, 97.5) * 100), 2)],
            "n": [int(m1.sum()), int(m2.sum())], "halves": halves}

def logloss_gain(df, y, t_a, t_b, keys):
    trm = (df.split == "train").values; tem = ~trm
    pa = predict_rows(df, y, t_a, keys, train=trm)[tem]; pb = predict_rows(df, y, t_b, keys, train=trm)[tem]
    te = df.loc[tem, ["month", y]].copy(); o = te[y].values
    ll = lambda p: -(o * np.log(p) + (1 - o) * np.log(1 - p))
    te["d"] = ll(pb) - ll(pa)
    s = te.groupby("month").d.agg(["sum", "size"]); idx = RNG.integers(0, len(s), (NB, len(s)))
    v = s.values[idx].sum(1); stat = v[:, 0] / v[:, 1] * 6
    return {"per_race_logloss_diff": round(float(te.d.sum() / len(te) * 6), 6),
            "ci95": [round(float(np.percentile(stat, 2.5)), 6), round(float(np.percentile(stat, 97.5)), 6)], "test_races": int(len(te) / 6)}

KEYS0 = ["course", "grade", "w_rank", "wr_band"]
res = {"generated_at": datetime.datetime.now().isoformat(timespec="seconds"),
       "source": "~/boatrace-archive-backup/kb-archive/parsed（公式 K・B の写し）", "period": [d.race_date.min(), d.race_date.max()],
       "races": int(d.race_key.nunique()), "rows": int(len(d)), "prereg": "prereg.md", "bootstrap": f"月ブロック {NB} 回"}

# 1) 3x3 の生の率（モーター公式×展示）
for MV in ["M", "MO", "B"]:
    tab = d.groupby([MV, "E"])[OUTS].agg(["mean", "size"])
    res[f"cells_raw_{MV}xE"] = {f"{a}{b}": {"n": int(tab.loc[(a, b), ("win", "size")]), **{y: round(float(tab.loc[(a, b), (y, "mean")] * 100), 2) for y in OUTS}}
                                for a in ["上", "中", "下"] for b in ["上", "中", "下"]}

# 2) 交互作用（上乗せ）と 3) どちらに寄るか と 会場差
for MV, others in [("M", ""), ("MO", ""), ("B", " + C(M)")]:
    keys = KEYS0 + [MV, "E"] + (["M"] if MV == "B" else []) + ["venue_code"]
    out = {}
    for y in OUTS:
        tA = f"C({MV}) + C(E){others}"; tB = f"C({MV})*C(E){others}"
        pA = predict_rows(d, y, tA, keys)
        pC = predict_rows(d, y, others.replace(" + ", "", 1) if others else "", keys)  # そろえる条件だけ（+M）
        mUL = (d[MV] == "上") & (d.E == "下"); mLU = (d[MV] == "下") & (d.E == "上")
        mUU = (d[MV] == "上") & (d.E == "上"); mLL = (d[MV] == "下") & (d.E == "下")
        r = {"interaction_excess": {"上下": cell_excess(d, mUL, pA, y), "下上": cell_excess(d, mLU, pA, y),
                                    "上上": cell_excess(d, mUU, pA, y), "下下": cell_excess(d, mLL, pA, y)},
             "vs_controls_only": {k: cell_excess(d, m, pC, y) for k, m in [("上下", mUL), ("下上", mLU), ("上上", mUU), ("下下", mLL)]},
             "mismatch_上下_minus_下上": diff_excess(d, mUL, mLU, pC, y),
             "timesplit": logloss_gain(d, y, tA, tB, keys)}
        # 会場ごとの上乗せ（モデル A の予測から）
        ven = {}
        for nm, m in [("上下", mUL), ("下上", mLU)]:
            s = d.loc[m].assign(e=pA[m.values]); g = s.groupby("venue_code")
            ex = (g[y].sum() - g.e.sum()) / g.size(); se = np.sqrt(g.e.apply(lambda e: (e * (1 - e)).sum())) / g.size()
            w = 1 / se ** 2; mu = (ex * w).sum() / w.sum(); Q = float(((ex - mu) ** 2 * w).sum())
            ven[nm] = {"Q": round(Q, 1), "df": int(len(ex) - 1), "p": float(stats.chi2.sf(Q, len(ex) - 1)),
                       "by_venue_pt": {int(k): [round(float(ex[k] * 100), 2), round(float(se[k] * 196), 2), int(g.size()[k])] for k in ex.index}}
        r["venue_heterogeneity"] = ven
        out[y] = r
        print(MV, y, "done", r["interaction_excess"]["上下"]["excess_pt"], r["interaction_excess"]["下上"]["excess_pt"], r["timesplit"]["per_race_logloss_diff"], flush=True)
    res[f"interaction_{MV}xE"] = out

# 4) 主効果の大きさ: その指標を除いたモデルからの 実測−予測 の 上位−下位
mains = {}
for name, tier, terms, keys in [
    ("boat", "B", "C(M) + C(E)", KEYS0 + ["M", "E", "B", "venue_code"]),
    ("motor_official", "M", "C(E) + C(B)", KEYS0 + ["M", "E", "B", "venue_code"]),
    ("motor_own90", "MO", "C(E) + C(B)", KEYS0 + ["MO", "E", "B", "venue_code"]),
    ("exhibition", "E", "C(M) + C(B)", KEYS0 + ["M", "E", "B", "venue_code"])]:
    mains[name] = {}
    for y in OUTS:
        p = predict_rows(d, y, terms, keys)
        mains[name][y] = diff_excess(d, d[tier] == "上", d[tier] == "下", p, y)
    print(name, {y: mains[name][y]["diff_pt"] for y in OUTS}, flush=True)
res["main_top_minus_bottom_adjusted"] = mains
# 生の上位−下位（A1 のみ6艇の比べの再現用に、全級と全艇A1）
raw = {}
for name, tier in [("boat", "B"), ("motor_official", "M"), ("motor_own90", "MO"), ("exhibition", "E")]:
    for scope, df in [("all", d), ("allA1", d[d.grade.eq("A1").groupby(d.race_key).transform("all")])]:
        raw[f"{name}_{scope}"] = {y: [round(float(df.loc[df[tier] == t, y].mean() * 100), 2) for t in ["上", "下"]] + [int((df[tier] == "上").sum()), int((df[tier] == "下").sum())] for y in OUTS}
res["raw_top_bottom"] = raw
json.dump(res, open(sys.argv[2], "w"), ensure_ascii=False, indent=1)
print("written", sys.argv[2])

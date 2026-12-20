#!/usr/bin/env python3
"""「2・3コースの壁」をレースごとの数字（組み合わせの級の k/n）として出せるか（事前登録 docs/design/race-tenkai-materials/analysis/wall-race-level-prereg.md）。

  python3 -I scripts/analysis/wall-course23/extract-runs.py <写し parsed/> <work_dir>   # runs.pkl を作る（wall-course23 と共通）
  python3 -I scripts/analysis/wall-race-level/analyze.py <work_dir> <out_json>

本番 DB には繋がない。予測の入力は枠番ごとの級（枠なり仮定）だけ。事象は結果から作る。セルの率はそのレースの日より前のレースだけ。
"""
import sys, os, json
import numpy as np, pandas as pd

W, OUT = sys.argv[1], sys.argv[2]
TEST_FROM = pd.Timestamp("2024-01-01")
PERIODS = [("2024", "2024-01-01", "2025-01-01"), ("2025-01〜2025-12-02", "2025-01-01", "2025-12-03"), ("2025-12-03〜", "2025-12-03", "2100-01-01")]
B = int(os.environ.get("WR_BOOT", "200"))
ZL = 2.39
M_MAIN, M_SENS = 30, (10, 100)
rng = np.random.default_rng(1221)
GR = {"A1": 0, "A2": 1, "B1": 2, "B2": 3}
MK = {"まくり", "まくり差し"}
ATK = {"まくり", "差し", "まくり差し"}

R = pd.read_pickle(os.path.join(W, "runs.pkl"))
R = R[R.race_ok & R.course.notna() & R.cls.isin(GR)].copy()
R["course"] = R.course.astype(int)
R["g"] = R.cls.map(GR)
cnt = R.groupby("race_key").size()
R = R[R.race_key.isin(cnt[cnt == 6].index)]
R = R.sort_values(["race_key", "boat"])
keys = R.race_key.values[::6]
NWR = R.nwr.fillna(R.nwr.mean()).values.reshape(-1, 6)   # 全国勝率（B。レース前の値）。連続のモデルとの比較用（合否なし）
G_waku = R.g.values.reshape(-1, 6)          # 枠番 1..6 の級
C = R.course.values.reshape(-1, 6)
G_course = np.empty_like(G_waku)            # 実進入コース 1..6 の級（レース時点では不明。上限の参考）
for i in range(6): G_course[np.arange(len(C)), C[:, i] - 1] = G_waku[:, i]
meta = R.groupby("race_key", sort=True).agg(d=("d", "first"), rank1c=("course", lambda s: 0), tech=("technique", "first"))
rk = R[R["rank"] == 1].groupby("race_key").agg(wc=("course", "min"))
meta = meta.join(rk).loc[keys]
assert meta.wc.notna().all()
d = meta.d.values
dn = ((meta.d - pd.Timestamp("2000-01-01")).dt.days).values.astype(int)
wc = meta.wc.values.astype(int); tech = meta.tech.values
EV = {"E2": (wc >= 3) & np.isin(tech, list(MK)), "E3": (wc >= 4) & np.isin(tech, list(MK)), "A23": np.isin(wc, [2, 3]) & np.isin(tech, list(ATK))}
val = d >= np.datetime64(TEST_FROM)


def a1n(G, lo):  # 枠 lo..6（1始まり）の A1 数を 0/1/2+ に
    return np.minimum((G[:, lo - 1:] == 0).sum(1), 2)


def levels(ev, G):
    g = lambda i: G[:, i - 1]
    if ev == "E2": k1 = g(2); k2 = k1 * 4 + g(1); k3 = k2 * 3 + a1n(G, 3)
    elif ev == "E3": k1 = g(3); k2 = k1 * 4 + g(1); k3 = k2 * 3 + a1n(G, 4)
    else: k1 = g(1); k2 = k1 * 4 + np.minimum(g(2), g(3)); k3 = (g(1) * 4 + g(2)) * 4 + g(3)
    return [np.zeros(len(G), int), k1, k2, k3]


def past(key, y):
    """key ごとの、その行の日より前（同じ日は含めない）の n・k"""
    df = pd.DataFrame({"key": key, "dn": dn, "y": y.astype(float)})
    a = df.groupby(["key", "dn"]).agg(n=("y", "size"), k=("y", "sum"))
    c = a.groupby(level=0).cumsum() - a
    j = c.reindex(pd.MultiIndex.from_arrays([key, dn]))
    return j.n.values, j.k.values


def estimate(ev, G, m):
    y = EV[ev]; L = levels(ev, G)
    nk = [past(l, y) for l in L]
    p = np.where(nk[0][0] > 0, nk[0][1] / np.maximum(nk[0][0], 1), y.mean())
    ps = [p]
    for n, k in nk[1:]:
        p = (k + m * p) / (n + m); ps.append(p)
    raw = np.where(nk[3][0] > 0, nk[3][1] / np.maximum(nk[3][0], 1), ps[2])
    return dict(M1=ps[1], M2=ps[2], M3s=ps[3], M3raw=raw, n3=nk[3][0], n1=nk[1][0], M0=ps[0])


def ll_i(y, p):
    p = np.clip(p, 1e-6, 1 - 1e-6); return -(y * np.log(p) + (1 - y) * np.log(1 - p))


def auc(y, s):
    o = np.argsort(s, kind="stable"); r = np.empty(len(s)); r[o] = np.arange(1, len(s) + 1)
    n1 = y.sum(); n0 = len(y) - n1
    return (r[y == 1].sum() - n1 * (n1 + 1) / 2) / (n1 * n0)


def slope(y, p, it=25):
    x = np.log(np.clip(p, 1e-6, 1 - 1e-6) / (1 - np.clip(p, 1e-6, 1 - 1e-6)))
    X = np.column_stack([np.ones(len(x)), x]); w = np.array([0.0, 1.0])
    for _ in range(it):
        q = 1 / (1 + np.exp(-X @ w)); g = X.T @ (y - q); H = (X * (q * (1 - q))[:, None]).T @ X + 1e-9 * np.eye(2)
        s = np.linalg.solve(H, g); w += s
        if np.abs(s).max() < 1e-8: break
    return float(w[1]), float(w[0])


def decile_table(y, p, q=10):
    o = np.argsort(p, kind="stable"); gs = np.array_split(o, q)
    rows = [dict(n=len(g), pred=float(p[g].mean()), actual=float(y[g].mean())) for g in gs]
    ece = float(np.mean([abs(r["pred"] - r["actual"]) for r in rows]))
    return rows, ece


def zdiff(y, hi, lo):
    a, b = y[hi].mean(), y[lo].mean(); na, nb = hi.sum(), lo.sum()
    se = np.sqrt(a * (1 - a) / na + b * (1 - b) / nb)
    return float(a - b), float((a - b) / se)


def evaluate(ev, est, mask):
    y = EV[ev][mask].astype(float); p = est["M3s"][mask]; p1 = est["M1"][mask]
    dl = ll_i(y, p1) - ll_i(y, p)
    boots = [dl[rng.integers(0, len(dl), len(dl))].mean() for _ in range(B)]
    z = dl.mean() / (dl.std(ddof=1) / np.sqrt(len(dl)))
    out = dict(n=int(len(y)), rate=float(y.mean()), dlogloss_M1_minus_M3s=float(dl.mean()), ci=[float(np.percentile(boots, 2.5)), float(np.percentile(boots, 97.5))], z=float(z),
               logloss=dict(M0=float(ll_i(y, est["M0"][mask]).mean()), M1=float(ll_i(y, p1).mean()), M2=float(ll_i(y, est["M2"][mask]).mean()), M3s=float(ll_i(y, p).mean()), M3raw=float(ll_i(y, est["M3raw"][mask]).mean())),
               auc=dict(M1=float(auc(y, p1)), M3s=float(auc(y, p))), brier=dict(M1=float(((y - p1) ** 2).mean()), M3s=float(((y - p) ** 2).mean())))
    out["dauc"] = out["auc"]["M3s"] - out["auc"]["M1"]
    return out


res = dict(note="事前登録 wall-race-level-prereg.md。検証 2024-01-01〜。予測の入力は枠番の級（枠なり仮定）", races_total=int(len(d)), races_val=int(val.sum()))
# 枠なり率（検証期間）
cv = C[val]
res["wakunari"] = {f"boat{i}": float((cv[:, i - 1] == i).mean()) for i in (1, 2, 3)}
res["wakunari"]["boats123"] = float(((cv[:, :3] == np.array([1, 2, 3])).all(1)).mean())
for basis, G in (("waku", G_waku), ("course", G_course)):
    res[basis] = {}
    for ev in EV:
        est = estimate(ev, G, M_MAIN)
        m = val
        r = evaluate(ev, est, m)
        y = EV[ev][m].astype(float); p = est["M3s"][m]
        rows, ece = decile_table(y, p)
        sl, ic = slope(y, p)
        sb = []
        for _ in range(B):
            ix = rng.integers(0, len(y), len(y)); sb.append(slope(y[ix], p[ix])[0])
        hi = p >= np.quantile(p, 0.9); lo = p <= np.quantile(p, 0.1)
        spread, zs = zdiff(y, hi, lo)
        r.update(deciles=rows, ece=ece, slope=sl, intercept=ic, slope_ci=[float(np.percentile(sb, 2.5)), float(np.percentile(sb, 97.5))], spread_pred=float(p[hi].mean() - p[lo].mean()), spread_actual=spread, spread_z=zs)
        n3 = est["n3"][m]
        bands = []
        for name, a, b in (("<30", 0, 30), ("30-99", 30, 100), ("100-299", 100, 300), (">=300", 300, 10**9)):
            s = (n3 >= a) & (n3 < b)
            if s.sum() < 50: bands.append(dict(band=name, n=int(s.sum()))); continue
            ys, ps = y[s], p[s]; rr, e = decile_table(ys, ps, 5); sl2, _ = slope(ys, ps)
            bands.append(dict(band=name, n=int(s.sum()), pred=float(ps.mean()), actual=float(ys.mean()), ece5=e, slope=sl2, dlogloss_M1_minus_M3s=float((ll_i(ys, est["M1"][m][s]) - ll_i(ys, ps)).mean())))
        r["by_n_band"] = bands
        r["cell_n"] = dict(median=float(np.median(n3)), lt30=float((n3 < 30).mean()), lt100=float((n3 < 100).mean()))
        per = []
        for name, a, b in PERIODS:
            mm = (d >= np.datetime64(a)) & (d < np.datetime64(b))
            e2 = evaluate(ev, est, mm); per.append(dict(period=name, n=e2["n"], rate=e2["rate"], pred_mean=float(est["M3s"][mm].mean()), dlogloss=e2["dlogloss_M1_minus_M3s"], ci=e2["ci"]))
        yr = {}
        for yy in range(2020, 2027):
            mm = (d >= np.datetime64(f"{yy}-01-01")) & (d < np.datetime64(f"{yy + 1}-01-01"))
            if mm.sum(): yr[str(yy)] = float(EV[ev][mm].mean())
        r["rate_by_year"] = yr
        if basis == "waku":  # 事実の1枚（合否なし）: 6艇の全国勝率のロジット（2023年までで1回だけ学習）との比較
            tr = ~val; X = lambda M: np.column_stack([np.ones(len(M)), M])
            w = np.zeros(7); Xt = X(NWR[tr]); yt = EV[ev][tr].astype(float)
            for _ in range(30):
                q = 1 / (1 + np.exp(-Xt @ w)); H = (Xt * (q * (1 - q))[:, None]).T @ Xt + 1e-6 * np.eye(7); st = np.linalg.solve(H, Xt.T @ (yt - q) - 1e-6 * w); w += st
                if np.abs(st).max() < 1e-8: break
            pn = 1 / (1 + np.exp(-X(NWR[val]) @ w)); dn_ = ll_i(y, p) - ll_i(y, pn)
            r["vs_nwr_logit"] = dict(dlogloss_M3s_minus_nwr=float(dn_.mean()), z=float(dn_.mean() / (dn_.std(ddof=1) / np.sqrt(len(dn_)))), auc_nwr=float(auc(y, pn)), auc_M3s=float(auc(y, p)))
        r["periods"] = per
        sens = {}
        for mm_ in M_SENS:
            e3 = estimate(ev, G, mm_); sens[f"m{mm_}"] = float((ll_i(y, est["M1"][m]) - ll_i(y, e3["M3s"][m])).mean())
        r["sens_m"] = sens
        r["gates"] = dict(G1=bool(ece <= 0.01 and 0.8 <= sl <= 1.2), G2=bool(r["ci"][0] > 0 and r["z"] >= ZL), G3=bool(r["spread_pred"] >= 0.05 and zs >= ZL), G4=bool(all(x["dlogloss"] > 0 for x in per)))
        r["gates"]["all"] = bool(all(r["gates"].values()))
        res[basis][ev] = r
        print(basis, ev, r["gates"], f'ece={ece:.4f} slope={sl:.2f} dLL={r["dlogloss_M1_minus_M3s"]:.6f} z={r["z"]:.1f} spread={r["spread_pred"]:.3f}', flush=True)
os.makedirs(os.path.dirname(OUT), exist_ok=True)
json.dump(res, open(OUT, "w"), ensure_ascii=False, indent=1)

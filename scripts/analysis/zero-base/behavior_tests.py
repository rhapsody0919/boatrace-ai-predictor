"""族4（行動の偏り）の試験 T1〜T4（探索期 2019-04〜2023 のみ）。規則と関門は zero-base/behavior/plan.md（回す前に固定）。
  <venv>/bin/python scripts/analysis/zero-base/behavior_tests.py > result_raw.txt
回収は 100円あたりの払戻額＝回収率(%)。返還のあるレース・同着は除く。
"""
import itertools, os, pickle, sys
import numpy as np
import pandas as pd

DST = os.path.expanduser("~/.config/ryujin/private/ai-prediction/zero-base/behavior")
D = pickle.load(open(f"{DST}/explore.pkl", "rb"))
df, nwr, rid, FEM = D["df"], D["nwr"], D["rid"], D["fem"]
n0 = len(df)
ok = (~df["dh"]) & (~df["rf"]) & df["p3"].notna() & df["pw"].notna() & (df["fo0"] > 0) & (df["fo2"] > 0)
print(f"探索期 {n0}R、除外: 同着 {int(df['dh'].sum())}、返還あり {int(df['rf'].sum())}、払戻/着順欠け {int((~df['p3'].notna() | ~df['pw'].notna() | (df['fo0']==0) | (df['fo2']==0)).sum())}、残り {int(ok.sum())}")
keep = ok.values
df, nwr, rid = df[ok].reset_index(drop=True), nwr[keep], rid[keep]
N = len(df)
year = df["d"].dt.year.values
YEARS = [2019, 2020, 2021, 2022, 2023]
fo = df[[f"fo{k}" for k in range(6)]].values
p3 = df["p3"].values.astype(float)
p3f = df["p3f"].fillna(0).values.astype(float)
pw = df["pw"].values.astype(float)
win = fo[:, 0]


def roi(ret, mask=None, npts=1):
    """ret: 1レースの払戻(100円あたり)。mask の中の平均 / npts = 回収率(%)、SE(%)、年別"""
    m = np.ones(len(ret), bool) if mask is None else mask
    r = ret[m] / npts
    n = int(m.sum())
    if n < 2:
        return dict(n=n, roi=np.nan, se=np.nan, yr=[np.nan] * 5)
    yr = [float(ret[m & (year == y)].mean() / npts) if (m & (year == y)).sum() > 0 else np.nan for y in YEARS]
    return dict(n=n, roi=float(r.mean()), se=float(r.std(ddof=1) / np.sqrt(n)), yr=yr)


def fmt(t, name):
    z = (t["roi"] - 100) / t["se"] if t["se"] and t["se"] > 0 else np.nan
    return f"{name:50s} n={t['n']:7d} 回収={t['roi']:6.1f} SE={t['se']:5.1f} z(vs100)={z:6.1f} 年別=" + " ".join(f"{v:5.1f}" for v in t["yr"])


# ---------------- T1 並びの好み ----------------
print("\n===== T1 3連単120組の回収 =====")
combos = ["-".join(map(str, p)) for p in itertools.permutations(range(1, 7), 3)]
c3 = df["c3"].values
rows = []
for c in combos:
    hit = (c3 == c)
    ret = np.where(hit, p3, 0.0)
    t = roi(ret)
    ys = [float(ret[year == y].mean()) for y in YEARS]
    a, b, d = map(int, c.split("-"))
    typ = "A" if c == "1-2-3" else ("B" if (b - a == 1 and d - b == 1) or (a - b == 1 and b - d == 1) else "E")
    rows.append(dict(c=c, hit=float(hit.mean()), roi=t["roi"], se=t["se"], head1=(a == 1), typ=typ, ys=ys))
T1 = pd.DataFrame(rows)
# 型: A=1-2-3, B=連番（昇順・降順）, C=1頭, D=1頭でない。1頭は B/A と重なる→別の列で持つ
T1["B"] = T1["typ"].isin(["A", "B"])
T1["C"] = T1["head1"]
x = np.log(T1["hit"].values)
w = 1 / T1["se"].values ** 2
Xm = np.vstack([np.ones_like(x), x, x ** 2]).T
beta = np.linalg.solve(Xm.T @ (Xm * w[:, None]), Xm.T @ (w * T1["roi"].values))
T1["fit"] = Xm @ beta
T1["resid"] = T1["roi"] - T1["fit"]
print(f"全120組の回収の平均 {T1['roi'].mean():.1f}、最小 {T1['roi'].min():.1f}（{T1.loc[T1['roi'].idxmin(),'c']}）、最大 {T1['roi'].max():.1f}（{T1.loc[T1['roi'].idxmax(),'c']}）、100以上の組 {(T1['roi']>=100).sum()}")
print(f"当たる率の関数（2次）の当てはめの残差SD {T1['resid'].std():.2f}、組の回収のSEの中央値 {T1['se'].median():.2f}（残差SD÷SE の比が1に近い＝組の偏りは誤差程度）")
print(f"chi2 = sum((resid/se)^2) = {((T1['resid']/T1['se'])**2).sum():.1f}（自由度 117 の目安）")
for nm, msk in [("A 1-2-3", T1["typ"] == "A"), ("B 連番（A含む）", T1["B"]), ("C 1頭（20組）", T1["C"]), ("D 1頭でない（100組）", ~T1["C"])]:
    s = T1[msk]
    m = s["resid"].mean()
    se = np.sqrt((s["se"] ** 2).sum()) / len(s)
    print(f"  型 {nm:18s} 組数{len(s):4d} 平均回収 {s['roi'].mean():6.1f} 残差平均 {m:+6.2f} SE {se:5.2f} z={m/se:+5.1f}")
print("上位10・下位10の組:")
print(T1.sort_values("roi", ascending=False).head(10)[["c", "hit", "roi", "se"]].to_string(index=False))
print(T1.sort_values("roi").head(10)[["c", "hit", "roi", "se"]].to_string(index=False))
print("1-2-3 の年別回収:", [round(v, 1) for v in T1.loc[T1["c"] == "1-2-3", "ys"].iloc[0]])
# 学習 2019-2021 の上位 k、検証 2022-2023
for k in (5, 10, 20):
    tr = (year <= 2021)
    sc = {c: np.where((c3 == c) & tr, p3, 0.0).sum() / tr.sum() for c in combos}
    top = sorted(sc, key=sc.get, reverse=True)[:k]
    te = year >= 2022
    ret = np.isin(c3, top) * p3
    t = roi(ret, te, npts=k)
    lo = t["roi"] - 1.96 * t["se"]
    print(f"  学習の上位{k}組 {top[:6]}…: 学習の回収 {np.mean([sc[c] for c in top]):.1f} → 検証(2022-23) 回収 {t['roi']:.1f} SE {t['se']:.1f} 下限95% {lo:.1f}")
# 学習の下位（買われすぎ側）を避けるのではなく、買う側として下位の逆: 全体平均との差
tr, te = year <= 2021, year >= 2022
allret = np.zeros(N)
for c in combos:
    allret += np.where(c3 == c, p3, 0.0)
print(f"  120組を毎回全部買う回収（検証 2022-23）: {roi(allret, te, 120)['roi']:.1f}")
T1.to_csv(f"{DST}/t1_combos.csv", index=False)

# ---------------- 共通: 艇ごとの長い表 ----------------
rank = (-nwr).argsort(axis=1).argsort(axis=1) + 1  # nwr の順位（同値は並び順）
pos = np.zeros((N, 6), int)  # 各艇の着順（0=着なし）
for k in range(6):
    b = fo[:, k]
    m = b > 0
    pos[np.where(m)[0], b[m] - 1] = k + 1
rows = []
dow = df["d"].dt.dayofweek.values
dates = df["d"].values
L = pd.DataFrame({
    "i": np.repeat(np.arange(N), 6), "boat": np.tile(np.arange(1, 7), N), "year": np.repeat(year, 6),
    "nwr": nwr.ravel(), "rank": rank.ravel(), "rid": rid.ravel(), "pos": pos.ravel(),
    "d": np.repeat(dates, 6), "rn": np.repeat(df["rn"].values, 6), "key": np.repeat(df["race_id"].values, 6),
})
L["star"] = L["nwr"] >= 7.5
L["fem"] = L["rid"].isin(FEM)
L["win"] = (L["pos"] == 1)
L["ret_w"] = np.where(L["win"], np.repeat(pw, 6), 0.0)  # 単勝100円の払戻
L["ret_h"] = np.where(L["win"], np.repeat(p3, 6), 0.0)  # 3連単「その艇の頭」全部（20点）の払戻
L["band"] = pd.cut(L["nwr"], [-1, 4, 5, 6, 7, 99], labels=["<4", "4-5", "5-6", "6-7", ">=7"]).astype(str)
alltests = []


def rep(name, g, hdr=True):
    out = []
    for kind, col, npts in (("単勝", "ret_w", 1), ("3連単頭", "ret_h", 20)):
        r = g[col].values / npts
        n = len(r)
        if n < 1000:
            continue
        yr = [float(g.loc[g["year"] == y, col].mean() / npts) if (g["year"] == y).sum() > 0 else np.nan for y in YEARS]
        se = r.std(ddof=1) / np.sqrt(n)
        out.append(dict(name=name, kind=kind, n=n, roi=r.mean(), se=se, z=(r.mean() - 100) / se, yr=yr))
    alltests.extend(out)
    return out


# ---------------- T2 人気・女子スター ----------------
print("\n===== T2 層ごとの回収（艇番 × nwr順位 × nwr帯）。N>=1000 の層を全部数える =====")
T2 = []
for (b, rk, bd), g in L.groupby(["boat", "rank", "band"]):
    T2 += rep(f"T2 艇{b} 順位{rk} 帯{bd}", g)
print(f"T2 の層×券の数 {len(T2)}")
for nm, g in [("スター(nwr>=7.5)", L[L["star"]]), ("非スター", L[~L["star"]])]:
    T2 += rep("T2 " + nm, g)
for b in range(1, 7):
    for nm, msk in [("スター", L["star"]), ("非スター", ~L["star"])]:
        g = L[(L["boat"] == b) & msk]
        T2 += rep(f"T2 艇{b} {nm}", g)
# 女子スター: 同じレースで女子のうち nwr 最高、かつ レース内に女子が2人以上いる混合/女子戦
fm = L[L["fem"]].copy()
fm["frank"] = fm.groupby("i")["nwr"].rank(ascending=False, method="first")
fm["nf"] = fm.groupby("i")["nwr"].transform("size")
for nm, g in [("女子 全レースの女子最上位 かつ nwr>=6.5", fm[(fm["frank"] == 1) & (fm["nwr"] >= 6.5)]),
              ("女子戦（6人全員女子）で nwr最上位", fm[(fm["nf"] == 6) & (fm["frank"] == 1)]),
              ("女子戦で nwr>=6.5", fm[(fm["nf"] == 6) & (fm["nwr"] >= 6.5)]),
              ("女子 混合戦（女子が1〜5人）の女子", fm[fm["nf"] < 6]),
              ("女子 混合戦で nwr>=6.5", fm[(fm["nf"] < 6) & (fm["nwr"] >= 6.5)])]:
    T2 += rep("T2 " + nm, g)
    for b in (1, 2, 3):
        T2 += rep(f"T2 {nm} 艇{b}", g[g["boat"] == b])
print("主な層（全部は t2_all.csv）:")
for r in T2[-60:]:
    pass
sel = [r for r in T2 if not r["name"].startswith("T2 艇") or "スター" in r["name"] or "非" in r["name"]]
for r in T2:
    if r["name"].startswith("T2 スター") or r["name"].startswith("T2 非") or r["name"].startswith("T2 女子") or "スター" in r["name"] and "順位" not in r["name"]:
        print(fmt(dict(n=r["n"], roi=r["roi"], se=r["se"], yr=r["yr"]), f'{r["name"]}[{r["kind"]}]'))
pd.DataFrame(T2).drop(columns="yr").to_csv(f"{DST}/t2_all.csv", index=False)

# ---------------- T3 直前の結果 ----------------
print("\n===== T3 前走の着順（同じ選手の直前の出走。7日以内）=====")
L = L.sort_values(["rid", "d", "rn", "i"]).reset_index(drop=True)
g = L.groupby("rid")
L["prev_pos"] = g["pos"].shift(1)
L["prev_d"] = g["d"].shift(1)
gap = (L["d"] - L["prev_d"]).dt.days
L.loc[~(gap <= 7), "prev_pos"] = np.nan
L["prev_same_day"] = (gap == 0)
L["pp"] = pd.cut(L["prev_pos"].fillna(-1), [-2, -0.5, 0.5, 1.5, 3.5, 6.5], labels=["なし", "着なし", "1着", "2-3着", "4-6着"]).astype(str)
L["pp"] = L["pp"].replace({"nan": "なし"})
# 1着=1, 2-3, 4-6; 着なし(0)=F/失格等
L["pp"] = np.select([L["prev_pos"].isna(), L["prev_pos"] == 0, L["prev_pos"] == 1, L["prev_pos"].isin([2, 3]), L["prev_pos"] >= 4], ["なし", "着なし", "1着", "2-3着", "4-6着"], "なし")
print(L["pp"].value_counts().to_string())
T3 = []
for pp, gg in L.groupby("pp"):
    T3 += rep(f"T3 前走{pp}", gg)
    for sd, g2 in (("同日", gg[gg["prev_same_day"]]), ("別日", gg[~gg["prev_same_day"]])):
        T3 += rep(f"T3 前走{pp}・{sd}", g2)
for (pp, b, bd), gg in L.groupby(["pp", "boat", "band"]):
    T3 += rep(f"T3 前走{pp} 艇{b} 帯{bd}", gg)
# 差: 同じ(艇,帯)での前走問わずの回収との差
base = L.groupby(["boat", "band"])[["ret_w", "ret_h"]].mean()
cell = L.groupby(["pp", "boat", "band"]).agg(n=("ret_w", "size"), w=("ret_w", "mean"), ws=("ret_w", "std"), h=("ret_h", "mean"))
cell = cell[cell["n"] >= 1000].join(base, on=["boat", "band"], rsuffix="_b")
cell["dw"] = cell["w"] - cell["ret_w"]
cell["dw_se"] = cell["ws"] / np.sqrt(cell["n"])
agg = cell.groupby("pp").apply(lambda t: pd.Series(dict(cells=len(t), n=t["n"].sum(), diff_w=(t["dw"] * t["n"]).sum() / t["n"].sum(), se=np.sqrt(((t["dw_se"] * t["n"]) ** 2).sum()) / t["n"].sum())))
print("前走の着順別: 同じ艇番・同じ勝率の帯の平均との回収の差（単勝, pt）:")
print(agg.to_string())
for r in T3:
    if r["name"].count(" ") <= 1 or "・" in r["name"]:
        print(fmt(dict(n=r["n"], roi=r["roi"], se=r["se"], yr=r["yr"]), f'{r["name"]}[{r["kind"]}]'))
pd.DataFrame(T3).drop(columns="yr").to_csv(f"{DST}/t3_all.csv", index=False)

# ---------------- T4 客層 ----------------
print("\n===== T4 客層 × 固定の買い方 =====")
ret = {
    "M1 1号艇単勝": (np.where(win == 1, pw, 0.0), 1),
    "M3 3連単1頭20点": (np.where(win == 1, p3, 0.0), 20),
    "M4 3連単1-2-x 4点": (np.where((fo[:, 0] == 1) & (fo[:, 1] == 2), p3, 0.0), 4),
    "M5 3連複1-2-x 4点": (np.where(((fo[:, :3] == 1).any(1)) & ((fo[:, :3] == 2).any(1)), p3f, 0.0), 4),
    "M6 3連単 全120点": (p3.copy(), 120),
}
for b in range(2, 7):
    ret[f"M2 艇{b}単勝"] = (np.where(win == b, pw, 0.0), 1)
wk = np.isin(dow, [5, 6])
seg = {}
for g_ in ["SG", "G1", "G2", "G3", "ippan"]:
    seg[f"g={g_}"] = (df["g"] == g_).values
seg["土日"] = wk
seg["平日"] = ~wk
seg["最終日"] = df["fd"].values
seg["初日"] = (df["sd"] == 1).values
seg["rn1-4"] = (df["rn"] <= 4).values
seg["rn5-8"] = ((df["rn"] >= 5) & (df["rn"] <= 8)).values
seg["rn9-12"] = (df["rn"] >= 9).values
T4 = []
for sn, m in seg.items():
    if m.sum() < 2000:
        continue
    for mn, (rr, npts) in ret.items():
        t = roi(rr, m, npts)
        T4.append(dict(name=f"T4 {sn} {mn}", kind="-", n=t["n"], roi=t["roi"], se=t["se"], z=(t["roi"] - 100) / t["se"], yr=t["yr"]))
for mn, (rr, npts) in ret.items():
    t = roi(rr, None, npts)
    print(fmt(t, f"全体 {mn}"))
print()
for r in T4:
    print(fmt(dict(n=r["n"], roi=r["roi"], se=r["se"], yr=r["yr"]), r["name"]))
alltests.extend(T4)

# ---------------- 総括 ----------------
A = pd.DataFrame(alltests)
nt = len(A)
print(f"\n===== 総括: T2〜T4 で数えた 層×券 = {nt}（T1 の 120組別に加えて）=====")
A["yr_min"] = [np.nanmin(y) for y in A["yr"]]
A["yr_ge100"] = [int(np.nansum(np.array(y) >= 100)) for y in A["yr"]]
print(f"Bonferroni の線: z>{np.abs(__import__('scipy.stats').stats.norm.ppf(0.025/nt)):.2f}（片側ではなく両側の 5%/{nt}）")
print(f"回収 >=100 の層: {(A['roi']>=100).sum()}、うち z>=2: {((A['roi']>=100)&(A['z']>=2)).sum()}、5年とも >=100: {(A['yr_ge100']==5).sum()}")
print("回収の上位15（全部、n>=1000）:")
print(A.sort_values("roi", ascending=False).head(15)[["name", "kind", "n", "roi", "se", "z", "yr_min", "yr_ge100"]].to_string(index=False))
print("回収の下位10:")
print(A.sort_values("roi").head(10)[["name", "kind", "n", "roi", "se", "z"]].to_string(index=False))
print(f"層の回収の平均 {A['roi'].mean():.1f}（層は重なるので参考）")
A.drop(columns="yr").to_csv(f"{DST}/t234_all.csv", index=False)

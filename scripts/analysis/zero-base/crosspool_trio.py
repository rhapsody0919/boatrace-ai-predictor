"""族2（券種の間の食い違い）: 3連単の和から作った3連複と実際の3連複のずれ（R）の帯別の回収。

何を守るか: 規則と判定の線は crosspool/plan.md に先に固定した。本番は読まない（手元の写しだけ）。
使い方: ~/.config/ryujin/private/ai-prediction/stage1/venv/bin/python crosspool_trio.py
出力: ~/.config/ryujin/private/ai-prediction/zero-base/crosspool/result-raw.txt
"""
import json, itertools, collections, math, sys, os
import numpy as np

BASE = os.path.expanduser("~/.config/ryujin/private/ai-prediction")
S1 = f"{BASE}/stage1"
OUT = f"{BASE}/zero-base/crosspool"

odds = json.load(open(f"{S1}/odds-2026-09-16-2026-12-05.json"))
main = {r["race_id"]: r for r in json.load(open(f"{S1}/main-2025-12-03-2026-12-05.json"))}
rng = np.random.default_rng(20261206)
log = []
def P(*a):
    s = " ".join(str(x) for x in a)
    print(s); log.append(s)

PERMS = {}
def perms_of(trio):  # "1-2-3" -> 6 並びの鍵
    if trio not in PERMS:
        a = trio.split("-")
        PERMS[trio] = ["-".join(p) for p in itertools.permutations(a)]
    return PERMS[trio]

excl = collections.Counter()
rows = []  # レースごと
for o in odds:
    rid = o["race_id"]
    m = main.get(rid)
    if m is None: excl["結果なし"] += 1; continue
    t5, r5, tf, rf = o["t5"], o["r5"], o["tf"], o["rf"]
    if not t5 or len(t5) != 120 or not r5 or len(r5) != 20: excl["t5が全組でない(5艇立て・欠け)"] += 1; continue
    if not tf or len(tf) != 120 or not rf or len(rf) != 20: excl["締切時が全組でない"] += 1; continue
    if m["rf"]: excl["返還艇あり"] += 1; continue
    if m["dh"]: excl["同着"] += 1; continue
    if not m["c3"] or not m["p3f"] or not m["p3"]: excl["払戻なし"] += 1; continue
    if any((v is None or v <= 0) for v in t5.values()) or any((v is None or v <= 0) for v in r5.values()): excl["オッズに0/欠け"] += 1; continue
    if any((v is None or v <= 0) for v in tf.values()) or any((v is None or v <= 0) for v in rf.values()): excl["締切時オッズに0/欠け"] += 1; continue
    hit_trio = "-".join(sorted(m["c3"].split("-")))
    rows.append(dict(rid=rid, mon=rid[:7], t5=t5, r5=r5, tf=tf, rf=rf, c3=m["c3"], hit_trio=hit_trio, p3=m["p3"], p3f=m["p3f"]))
P(f"対象レース {len(rows)} / 入力 {len(odds)}。除外: {dict(excl)}")

# 控除の実測: Σ(1/o)
def inv_sum(rows, key):
    return np.array([sum(1.0 / v for v in r[key].values()) for r in rows])
for k in ["t5", "r5", "tf", "rf"]:
    s = inv_sum(rows, k)
    P(f"Σ(1/o) {k}: 平均 {s.mean():.4f} 中央 {np.median(s):.4f} → 払戻率の実測（1/Σ）≈ {1/s.mean():.4f}  [参考: 75%なら 1.3333]")

# R の計算
def rvals(r, tkey, rkey):
    out = {}
    for trio, ot in r[rkey].items():
        s = sum(1.0 / r[tkey][p] for p in perms_of(trio))
        out[trio] = (ot, 1.0 / s, ot * s)  # (実際, 3連単由来のオッズ, R)
    return out

# 賭けの表: 規則ごとに (レース添字, 賭けた単位数, 戻り)
def run_rule(kind, thr, tkey="t5", rkey="r5"):
    per = []  # (stake, ret) レースごと
    for r in rows:
        rv = rvals(r, tkey, rkey)
        stake = ret = 0.0
        for trio, (ot, oi, R) in rv.items():
            if kind == "L" and R >= thr:
                stake += 1; ret += r["p3f"] / 100.0 if trio == r["hit_trio"] else 0
            elif kind == "S" and R <= thr:
                stake += 6
                if trio == r["hit_trio"]:
                    ret += r["p3"] / 100.0
        per.append((stake, ret))
    return np.array(per)

def summarize(per, label, nboot=5000):
    st, rt = per[:, 0], per[:, 1]
    N = st.sum()
    if N == 0:
        P(f"{label}: 賭け0"); return None
    roi = rt.sum() / N * 100
    n = len(per)
    idx = rng.integers(0, n, size=(nboot, n))
    bs = (rt[idx].sum(1) / np.maximum(st[idx].sum(1), 1e-9)) * 100
    lo, hi = np.percentile(bs, [2.5, 97.5])
    races = int((st > 0).sum())
    P(f"{label}: 賭け単位 {int(N)}、賭けたレース {races}、回収 {roi:.1f}%  95%帯 [{lo:.1f}, {hi:.1f}]  SE≈{bs.std():.1f}pt")
    return dict(roi=roi, lo=lo, hi=hi, N=N, races=races)

def monthly(per, label):
    mons = sorted(set(r["mon"] for r in rows))
    parts = []
    ge = 0; tot = 0
    for mo in mons:
        ix = [i for i, r in enumerate(rows) if r["mon"] == mo]
        s = per[ix, 0].sum(); t = per[ix, 1].sum()
        if s > 0:
            v = t / s * 100; parts.append(f"{mo}:{v:.0f}({int(s)})"); tot += 1; ge += v >= 100
    P(f"   月別 {label}: " + " ".join(parts) + f"  → 100%以上の月 {ge}/{tot}")

P("\n== 基準 ==")
base3 = np.array([(20.0, (r["p3f"] / 100.0)) for r in rows])
summarize(base3, "全3連複20組を均等")
base3t = np.array([(120.0, (r["p3"] / 100.0)) for r in rows])
summarize(base3t, "全3連単120組を均等")

P("\n== 規則 L: R>=閾値の3連複を買う（t5で選び、確定払戻で払う）==")
res = {}
for thr in [1.10, 1.20, 1.30]:
    per = run_rule("L", thr)
    res[("L", thr)] = summarize(per, f"L R>={thr}")
    monthly(per, f"L{thr}")
P("\n== 規則 S: R<=閾値の3連複の6並びを3連単で買う ==")
for thr in [0.90, 0.80, 0.70]:
    per = run_rule("S", thr)
    res[("S", thr)] = summarize(per, f"S R<={thr}")
    monthly(per, f"S{thr}")

# R の10分位別（描写）。全賭け対象を R で並べて10等分
P("\n== R の10分位別（3連複を買う。t5 の R で分ける。描写）==")
allR = []
for i, r in enumerate(rows):
    for trio, (ot, oi, R) in rvals(r, "t5", "r5").items():
        allR.append((R, i, 1 if trio == r["hit_trio"] else 0, ot))
allR.sort(key=lambda x: x[0])
arr = np.array([(a, b, c, d) for a, b, c, d in allR])
edges = np.quantile(arr[:, 0], np.linspace(0, 1, 11))
P(f"R の分布: 最小 {arr[:,0].min():.3f} 5% {np.quantile(arr[:,0],.05):.3f} 50% {np.median(arr[:,0]):.3f} 95% {np.quantile(arr[:,0],.95):.3f} 最大 {arr[:,0].max():.3f}")
for d in range(10):
    lo_e, hi_e = edges[d], edges[d + 1]
    sel = arr[(arr[:, 0] >= lo_e) & ((arr[:, 0] < hi_e) if d < 9 else (arr[:, 0] <= hi_e))]
    n = len(sel)
    racesidx = sel[:, 1].astype(int)
    pay = np.array([rows[i]["p3f"] / 100.0 for i in racesidx]) * sel[:, 2]
    roi = pay.sum() / n * 100
    # レース単位 SE（同じレースの複数組をまとめる）
    byrace = collections.defaultdict(lambda: [0, 0.0])
    for i, p in zip(racesidx, pay):
        byrace[i][0] += 1; byrace[i][1] += p
    st = np.array([v[0] for v in byrace.values()], float); rt = np.array([v[1] for v in byrace.values()])
    nn = len(st)
    idx = rng.integers(0, nn, size=(2000, nn))
    bs = rt[idx].sum(1) / st[idx].sum(1) * 100
    P(f"  decile{d+1}: R[{lo_e:.3f},{hi_e:.3f}] 組数 {n} 的中 {int(sel[:,2].sum())} 実際オッズ中央 {np.median(sel[:,3]):.1f} 回収 {roi:.1f}% SE≈{bs.std():.1f}pt")

# tf で選んだ版（実行できない上限。描写）
P("\n== 参考（実行できない）: 締切時の tf・rf から作った R で選ぶ ==")
for thr in [1.10, 1.20, 1.30]:
    summarize(run_rule("L", thr, "tf", "rf"), f"L(tf選び) R>={thr}")
for thr in [0.90, 0.80, 0.70]:
    summarize(run_rule("S", thr, "tf", "rf"), f"S(tf選び) R<={thr}")

# 3連複の log loss: 3連複オッズ由来 vs 3連単由来 vs 混ぜ
P("\n== 3連複の log loss（当たった組の -log 確率の平均。小さいほど良い）==")
def probs_trio(r, tkey, rkey):
    q_trio = {k: 1.0 / v for k, v in r[rkey].items()}
    s = sum(q_trio.values()); q_trio = {k: v / s for k, v in q_trio.items()}
    qt = {k: 1.0 / v for k, v in r[tkey].items()}; s2 = sum(qt.values())
    q_tri = {k: sum(qt[p] for p in perms_of(k)) / s2 for k in r[rkey]}
    return q_trio, q_tri
for tkey, rkey, nm in [("t5", "r5", "t5"), ("tf", "rf", "締切時")]:
    ll_a = []; ll_b = []; allp = []
    for r in rows:
        a, b = probs_trio(r, tkey, rkey)
        ll_a.append(-math.log(a[r["hit_trio"]])); ll_b.append(-math.log(b[r["hit_trio"]]))
        allp.append((a[r["hit_trio"]], b[r["hit_trio"]]))
    best = None
    for w in np.linspace(0, 1, 21):
        l = np.mean([-math.log(w * x + (1 - w) * y) for x, y in allp])
        if best is None or l < best[1]: best = (w, l)
    d = np.array(ll_a) - np.array(ll_b)
    P(f"  {nm}: 3連複オッズ由来 {np.mean(ll_a):.4f}  3連単由来 {np.mean(ll_b):.4f}  差(3連複-3連単)={d.mean():+.4f} SE {d.std()/math.sqrt(len(d)):.4f}  最良の混ぜ 3連複の重み {best[0]:.2f} → {best[1]:.4f}")

# 買った組の o_trio が薄いプールの影響の見積もりの材料: R>=1.2 の組の o_trio の分布
P("\n== 規則 L(R>=1.20) で買う組の 実際オッズの分布（影響の見積もり用）==")
os_ = [ot for r in rows for trio, (ot, oi, R) in rvals(r, "t5", "r5").items() if R >= 1.20]
if os_:
    P(f"  組数 {len(os_)} オッズ 中央 {np.median(os_):.1f} 25% {np.quantile(os_,.25):.1f} 75% {np.quantile(os_,.75):.1f}")

open(f"{OUT}/result-raw.txt", "w").write("\n".join(log) + "\n")

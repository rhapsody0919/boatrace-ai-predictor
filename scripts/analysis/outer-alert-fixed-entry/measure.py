"""進入固定の印を 0/1 にした時の AI 予想の差と、前の開催日の札で印を付けた時の当たり。
使い方: measure.py <材料の置き場>（札の書き出し ids.out・lab-*.json・xm.full があり、1つ上に特徴量の配列 out/、2つ上に木 outer_alert/）。結果は同じ置き場の result.json"""
import collections, datetime, glob, json, os, re, sys
import numpy as np, lightgbm as lgb
D = os.path.abspath(sys.argv[1]); M = D + "/.."; A = M + "/../outer_alert"
sys.path.insert(0, M + "/repo-copy"); import predict as PR
X = np.load(M + "/out/X.npy", mmap_mode="r"); K = np.load(M + "/out/key.npz"); ids, day, pos, ok = K["ids"], K["day"], K["pos"], K["ok"]
X6 = X.reshape(len(ids), 6, -1); FC = json.load(open(M + "/out/cols.json")).index("fixed_course"); assert FC == 12
L = lambda v, n: lgb.Booster(model_file=f"{A}/{v}/{n}.txt")
V = {v: dict(win=[L(v, n) for n in (["outer_alert_v1"] if v == "v2" else [f"win_seed{s}" for s in (7, 8, 9)])], s2=[L(v, f"cond_s2_seed{s}") for s in (7, 8, 9)], s3=[L(v, f"cond_s3_seed{s}") for s in (7, 8, 9)]) for v in ("v2", "v3", "v4")}
LINE = {4: .6537157391971257, 5: .5903315882585992}  # v2 の線
def out(v, x, flag, n=38):
    x = np.array(x, float); x[:, :, FC] = flag; m = V[v]; w = x if v == "v4" else x[:, :, :34]
    p = np.mean([(q := b.predict(w.reshape(-1, w.shape[2])).reshape(-1, 6)) / q.sum(1, keepdims=True) for b in m["win"]], 0)
    t, _, _ = PR.cond_probs(m["s2"], m["s3"], x[:, :, :34], p); return p, t, PR.top3_prob(t)
def boot(x, d, n=4000):
    u, b = np.unique(d, return_inverse=True); s, c = np.bincount(b, x), np.bincount(b); r = np.random.default_rng(20261231); k = r.integers(0, len(u), (n, len(u))); z = s[k].sum(1) / c[k].sum(1)
    return dict(点=float(x.mean()), 幅=[float(np.quantile(z, .025)), float(np.quantile(z, .975))], 標準誤差=float(z.std()))
def diff(o0, o1):
    e = lambda a: [round(100 * float(q), 2) for q in a.mean(0)]
    d5, d6 = [100 * (o1[2][:, b] - o0[2][:, b]) for b in (4, 5)]; q = lambda a: [round(float(z), 2) for z in np.quantile(a, (.05, .5, .95))]
    return dict(R=len(o0[0]), 一着_印0=e(o0[0]), 一着_印1=e(o1[0]), 三着内_印0=e(o0[2]), 三着内_印1=e(o1[2]), 五号艇の差_5_50_95点=q(d5), 六号艇の差_5_50_95点=q(d6), 三連単の一番手が替わる=int((o0[1].argmax(1) != o1[1].argmax(1)).sum()), v2の線を越える_印0=[int((o0[2][:, b] >= LINE[b]).sum()) for b in LINE], v2の線を越える_印1=[int((o1[2][:, b] >= LINE[b]).sum()) for b in LINE])
def score(i, o0, o1):
    w = (pos[i] == 1).argmax(1); r = {}
    y3 = (pos[i] >= 1) & (pos[i] <= 3)
    r["実際の一着率"] = [round(100 * float((w == b).mean()), 2) for b in range(6)]; r["実際の三着内率"] = [round(100 * float(q), 2) for q in y3.mean(0)]
    for nm, o in (("印0", o0), ("印1", o1)):
        r[f"見込み−実際_一着_{nm}"] = {f"{b+1}": boot(100 * (o[0][:, b] - (w == b)), day[i]) for b in (0, 4, 5)}
        r[f"見込み−実際_三着内_{nm}"] = {f"{b+1}": boot(100 * (o[2][:, b] - y3[:, b]), day[i]) for b in (0, 4, 5)}
    return r
R = dict(取得時刻=datetime.datetime.now().isoformat())
lab = set(re.findall(r"20\d\d-\d\d-\d\d-\d\d-\d\d", open(D + "/ids.out").read())); R["札のR_10-01〜12-30"] = len(lab)
T = lambda s: np.datetime64(s)
a = np.where((day >= T("2024-01-01")) & (day < T("2025-12-03")) & ok & (X6[:, 0, FC] == 1))[0]
o0, o1 = out("v2", X6[a], 0), out("v2", X6[a], 1); R["主_v2_段の名の固定_2024-01〜2025-12-02"] = {**diff(o0, o1), **score(a, o0, o1)}
c = np.where((day >= T("2024-01-01")) & (day < T("2025-12-03")) & ok & (X6[:, 0, FC] == 0) & np.isin(X6[:, 0, 5], np.unique(X6[a, 0, 5])))[0]; c = np.random.default_rng(1).choice(c, 6000, False)
z = out("v2", X6[c], 0); y = (pos[c] >= 1) & (pos[c] <= 3); R["同じ会場の固定でないR（6000R抜き取り）_v2"] = dict(三着内の見込み=[round(100 * float(q), 2) for q in z[2].mean(0)], 実際=[round(100 * float(q), 2) for q in y.mean(0)])
isl = np.isin(ids, list(lab)); q = np.where(isl)[0]; R["札のうち配列にある_10-01〜12-05"] = [len(q), int((X6[q, 0, FC] == 1).sum())]
for v in V:
    o0, o1 = out(v, X6[q], 0), out(v, X6[q], 1); R[f"札_10-01〜12-05_{v}"] = diff(o0, o1)
    if v == "v2": g = ok[q]; R["札_10-01〜12-05_v2"].update(score(q[g], [k[g] for k in o0], [k[g] for k in o1]))  # v3・v4 はこの期間が学習の中なので当たりは見ない
xs, seen = [], set()
for l in (open(D + "/xm.full") if os.path.exists(D + "/xm.full") else []):
    m = re.match(r"\| (\S+) \| (\S+) \| (.*) \|\s*$", l)
    if m and m[2] == "outer_alert_v2" and m[1] not in seen:
        x = json.loads(m[3]); x = x.get("rows", x.get("x")) if isinstance(x, dict) else x; x = np.array([[np.nan if k is None else k for k in r] for r in x], float); assert x.shape == (6, 34), x.shape; xs.append(x); seen.add(m[1])
if xs: x = np.stack(xs); R["札_12-06〜12-30_v2（着は読まない）"] = dict(保存の印が1=int((x[:, 0, FC] == 1).sum()), **diff(out("v2", x, 0), out("v2", x, 1)))
# 前の開催日の同じR番号の札で印を付けた時の当たり（着は読まない）
rows=[]
for f in sorted(glob.glob(D+"/lab-*.json")): t=open(f).read(); rows+=json.loads(t[t.index("{"):])["rows"]
by=collections.defaultdict(list)
for r in rows: l=r["l"]; l=json.loads(l) if isinstance(l,str) and l.startswith("[") else l; by[r["race_id"][11:]].append(dict(d=datetime.date.fromisoformat(r["race_id"][:10]),fx=None if l is None else ("進入固定" in l),s=r["s"] or "",sd=r["sd"],g=r["g"],id=r["race_id"]))
out={"R":len(rows),"札の無い(null)":sum(r["l"] is None for r in rows)}
for name,maxgap,skipday1 in (("今の案_60日",60,0),("30日",30,0),("14日",14,0),("60日_初日は使わない",60,1)):
    c=collections.Counter(); det=[]
    for k,a in by.items():
        for i,r in enumerate(a):
            if not (datetime.date(2026,10,1)<=r["d"]<datetime.date(2026,12,31)) or r["fx"] is None: continue
            p=next((q for q in reversed(a[:i]) if q["fx"] is not None and (r["d"]-q["d"]).days<=maxgap),None)
            g="進入固定" in r["s"] or bool(p and p["fx"] and not (skipday1 and str(r["sd"])=="1"))
            c[("印" if g else "無")+("固定" if r["fx"] else "固定でない")]+=1
            if str(r["sd"])=="1": c[("初日_印" if g else "初日_無")+("固定" if r["fx"] else "固定でない")]+=1
            if g!=r["fx"]: det.append((r["id"],r["s"][:8],r["sd"],r["g"],"逃し" if r["fx"] else "誤り",(r["d"]-p["d"]).days if p else None))
    out[name]=dict(c)
    if maxgap==60: out[name+"_外れ"]=det
R["前の開催日の札"] = out
json.dump(R, open(D + "/result.json", "w"), ensure_ascii=False, indent=1); print(json.dumps(R, ensure_ascii=False, indent=1))

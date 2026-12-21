"""timing_analyze.py の共通部分（定数・読み込み・区間・回収の行・格子）。行の線（300行）に収めるため 2026-12-08 に分けた。中身は変えていない。"""
import itertools


import json


import os


import sys


import numpy as np


HOME = os.path.expanduser("~/.config/ryujin/private/ai-prediction")


TD = f"{HOME}/zero-base/timing"


WINS = [-60, -30, -15, -10, -5, 0]


COMBOS = ["-".join(map(str, c)) for c in itertools.permutations(range(1, 7), 3)]


CIDX = {c: i for i, c in enumerate(COMBOS)}


rng = np.random.default_rng(20261206)


NB = 2000


def f(x):
    try:
        return float(x)
    except (TypeError, ValueError):
        return np.nan


def vec_tf(d):
    if not d:
        return None
    a = np.full(120, np.nan)
    for k, v in d.items():
        if k in CIDX:
            a[CIDX[k]] = f(v)
    return a


def load():
    main = json.load(open(f"{HOME}/stage1/main-2025-12-03-2026-12-05.json"))
    races = {}
    n_all = n_dh = n_rf = 0
    for r in main:
        if r["d"] < "2026-09-21":
            continue
        n_all += 1
        if r["dh"]:
            n_dh += 1
            continue
        if r["rf"]:
            n_rf += 1
            continue
        if not r["fo"] or not r["c3"] or r["p3"] is None or r["pw"] is None:
            continue
        races[r["race_id"]] = r
    meta = dict(n_all=n_all, n_dh=n_dh, n_rf=n_rf, n_used=len(races))
    win = {w: {} for w in WINS}
    dup = {w: 0 for w in WINS}
    for r in json.load(open(f"{TD}/windows.json")):
        w = r["w"]
        d = win[w]
        if r["race_id"] in d:
            dup[w] += 1
            if d[r["race_id"]]["cap"] >= r["captured_at"]:
                continue
        d[r["race_id"]] = dict(cap=r["captured_at"], w6=np.array([f(r[f"w{i}"]) for i in range(1, 7)]), tf=vec_tf(r["tf"]), ex=r["ex"])
    fin = {}
    for r in json.load(open(f"{TD}/final.json")):
        w = r["win"]
        if isinstance(w, dict):
            w6 = np.array([f(w.get(str(i))) for i in range(1, 7)])
        else:
            w6 = np.full(6, np.nan)
        fin[r["race_id"]] = dict(w6=w6, tf=vec_tf(r["tf"]))
    meta["dup"] = dup
    return races, win, fin, meta


def inv_norm(o):
    """オッズ（行=レース, 列=組）→ 暗黙の確率（レース内で正規化）"""
    p = 1.0 / o
    return p / p.sum(axis=1, keepdims=True)


def boot_ci(per_race_stat_fn, N, nb=NB, q=(2.5, 97.5)):
    """per_race_stat_fn(idx) -> 値。レース単位の復元抽出"""
    out = np.empty(nb)
    for b in range(nb):
        out[b] = per_race_stat_fn(rng.integers(0, N, N))
    return np.percentile(out, q), out


def roi_row(name, n, s, hit, extra=""):
    """n: レースごとの買った数, s: レースごとの払戻（100円あたりの円の和）"""
    N = len(n)
    tot_n = n.sum()
    roi = s.sum() / (100.0 * tot_n) * 100 if tot_n else np.nan
    (lo95, hi95), bs = boot_ci(lambda i: s[i].sum() / (100.0 * max(n[i].sum(), 1)) * 100, N)
    lo99, hi99 = np.percentile(bs, [0.5, 99.5])
    return f"{name:34s} 買{int(tot_n):>9d}  的中率 {hit.sum() / max(tot_n, 1) * 100:6.2f}%  回収 {roi:7.2f}%  95%CI[{lo95:6.1f},{hi95:6.1f}]  99%CI[{lo99:6.1f},{hi99:6.1f}] {extra}"


# ---------------------------------------------------------------- 整列
def build():
    races, win, fin, meta = load()
    ids = sorted(races)
    N = len(ids)
    W = {w: np.full((N, 6), np.nan) for w in WINS}
    T = {w: np.full((N, 120), np.nan) for w in WINS}
    EXS = {w: np.full(N, np.nan) for w in WINS}
    for k, rid in enumerate(ids):
        for w in WINS:
            e = win[w].get(rid)
            if e is None:
                continue
            W[w][k] = e["w6"]
            if e["tf"] is not None:
                T[w][k] = e["tf"]
            if e["ex"]:
                v = np.array([f(x) for x in e["ex"].values()])
                if len(v) == 30 and np.all(v > 0):
                    EXS[w][k] = (1.0 / v).sum()
    FW = np.full((N, 6), np.nan)
    FT = np.full((N, 120), np.nan)
    for k, rid in enumerate(ids):
        e = fin.get(rid)
        if e is not None:
            FW[k] = e["w6"]
            if e["tf"] is not None:
                FT[k] = e["tf"]
    yw = np.array([races[i]["fo"][0] - 1 for i in ids])
    yt = np.array([CIDX[races[i]["c3"]] for i in ids])
    pw = np.array([races[i]["pw"] for i in ids], float)
    p3 = np.array([races[i]["p3"] for i in ids], float)
    return dict(ids=ids, N=N, W=W, T=T, EXS=EXS, FW=FW, FT=FT, yw=yw, yt=yt, pw=pw, p3=p3, meta=meta)


def okw(a):
    return np.isfinite(a).all(axis=1) & (a > 0).all(axis=1)


def okt(a):
    return np.isfinite(a).all(axis=1) & (a > 0).all(axis=1)


def ll_win(Wm, y):
    ok = okw(Wm)
    p = np.full(len(y), np.nan)
    pp = inv_norm(Wm[ok])
    p[ok] = pp[np.arange(ok.sum()), y[ok]]
    return -np.log(p)


def ll_tf(Tm, y):
    ok = okt(Tm)
    p = np.full(len(y), np.nan)
    pp = inv_norm(Tm[ok])
    p[ok] = pp[np.arange(ok.sum()), y[ok]]
    return -np.log(p)


def diff_ci(d):
    d = d[np.isfinite(d)]
    n = len(d)
    bs = np.array([d[rng.integers(0, n, n)].mean() for _ in range(NB)])
    return d.mean(), np.percentile(bs, [2.5, 97.5]), n


def pair_ci(n, s_a, s_b):
    """回収の差 (a - b) のレース単位ブートストラップ。s_a・s_b は同じ n の払戻の和"""
    N = len(n)
    def g(i):
        t = max(n[i].sum(), 1)
        return (s_a[i].sum() - s_b[i].sum()) / (100.0 * t) * 100
    est = (s_a.sum() - s_b.sum()) / (100.0 * max(n.sum(), 1)) * 100
    (lo, hi), _ = boot_ci(g, N)
    return est, lo, hi


def lattice(o, tail=40, nmax=600):
    """確定オッズ（120組）から票数の格子を探す。O_i = C / n_i（C = 0.75*S/100、n_i は100円口の票数）。
    オッズの丸め: 1000 以上は整数、未満は0.1刻みと見て（切り捨ての幅＝刻みを許容）、最大側の tail 組が全部整数に近い最小の n_max を返す（推測）"""
    o = np.asarray(o, float)
    top = np.sort(o)[::-1][:tail]
    unit = np.where(top >= 1000, 1.0, 0.1)
    ns = np.arange(1, nmax + 1)[:, None]
    ni = ns * top[0] / top[None, :]
    tol = ni * unit[None, :] / top[None, :] + 0.01
    good = np.all(np.abs(ni - np.round(ni)) <= tol, axis=1)
    if not good.any():
        return None, None
    n = int(ns[good.argmax(), 0])
    return n, n * top[0]


FIRST = np.array([int(c[0]) - 1 for c in COMBOS])


MARG = np.zeros((120, 6))


MARG[np.arange(120), FIRST] = 1.0


def marg(Tm):
    """3連単の暗黙の確率 → 1着の艇の周辺確率（レース内で正規化済みの p を艇ごとに足す）"""
    return inv_norm(Tm) @ MARG


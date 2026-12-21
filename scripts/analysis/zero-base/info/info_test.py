"""族1（情報の優位）の試験。規則は ~/.config/ryujin/private/ai-prediction/zero-base/info/plan.md（試す前に固定）。
読むのは手元の写しだけ（本番へは繋がない）。オッズの期（2026-09-21〜）の記述で、判定にしない。
  python info_test.py            # 24本の試験・織り込みの時刻・件数
  python info_test.py --bet      # 買いの記述（芽が出たときだけ使う）
"""
import json, math, sys
from pathlib import Path
import numpy as np
from scipy.optimize import minimize

ROOT = Path.home() / ".config/ryujin/private/ai-prediction"
S1, INFO = ROOT / "stage1", ROOT / "zero-base/info"
SPLIT = "2026-11-01"  # 前半（学習）< SPLIT <= 後半（測り）
ZLINE = 3.1


def f(x):
    return None if x is None else float(x)


def load():
    main = {r["race_id"]: r for r in json.load(open(S1 / "main-2025-12-03-2026-12-05.json")) if r["d"] >= "2026-09-21"}
    exh = {r["race_id"]: r for r in json.load(open(INFO / "exh.json"))}
    win = {}
    for r in json.load(open(INFO / "win.json")):
        o = [f(r[f"o{i}"]) for i in range(1, 7)]
        win.setdefault(r["w"], {})[r["race_id"]] = o
    fin = {r["race_id"]: [f(r["win_all"].get(str(i))) for i in range(1, 7)] for r in json.load(open(INFO / "fin.json"))}
    tri = {-30: {}, -15: {}}
    for r in json.load(open(INFO / "tf.json")):
        t = r["t"]
        tri[r["w"]][r["race_id"]] = json.loads(t) if isinstance(t, str) else t
    odds = {r["race_id"]: r for r in json.load(open(S1 / "odds-2026-09-16-2026-12-05.json"))}
    tri[-5] = {k: v["t5"] for k, v in odds.items() if v.get("t5")}
    tri["fin"] = {k: v["tf"] for k, v in odds.items() if v.get("tf")}
    win["fin"] = fin
    return main, exh, win, tri


def tri_to_win(t):
    """3連単の全組のオッズ → 1着の周辺の確率（1/オッズの合計の按分）。120組そろわなければ None"""
    if len(t) < 120:
        return None
    s = np.zeros(6)
    for k, o in t.items():
        if not o or o <= 0:
            return None
        s[int(k[0]) - 1] += 1.0 / o
    return s / s.sum()


def implied(odds):
    if odds is None or any(o is None or o <= 0 for o in odds):
        return None
    inv = 1.0 / np.array(odds)
    return inv / inv.sum()


def features(e):
    """4本の特徴（6艇ぶん）。そろわなければ None"""
    out = {}
    et = [f(x) for x in e["et"]]
    if len(et) == 6 and all(x is not None for x in et):
        a = np.array(et)
        out["et"] = a - a.mean()
    for name, key in (("st", "est"), ("tilt", "tilt")):
        v = [f(x) for x in e[key]]
        if len(v) == 6 and all(x is not None for x in v):
            a = np.array(v)
            out[name] = a - a.mean()
    ec = [x for x in e["ec"]]
    if len(ec) == 6 and all(x is not None for x in ec):
        out["ec"] = np.array(ec, dtype=float) - np.array(e["bn"], dtype=float)
    return out


def nll(params, Q, X, W):
    g, b = params
    z = g * np.log(Q) + b * X
    z = z - z.max(axis=1, keepdims=True)
    lp = z - np.log(np.exp(z).sum(axis=1, keepdims=True))
    return -lp[np.arange(len(W)), W].sum()


def fit(Q, X, W, with_beta=True):
    if with_beta:
        r = minimize(nll, [1.0, 0.0], args=(Q, X, W), method="BFGS")
        return r.x, -r.fun
    r = minimize(lambda p: nll([p[0], 0.0], Q, X, W), [1.0], method="BFGS")
    return np.array([r.x[0], 0.0]), -r.fun


def ll_each(params, Q, X, W):
    return -nll(params, Q, X, W) / 1.0


def build(main, exh, win, tri, market, window, feat):
    """(日付, Q, X, W) の配列。除いた理由を数える"""
    cnt = {"結果なし・返還・同着": 0, "展示なし": 0, "特徴がそろわない": 0, "オッズがそろわない": 0}
    rows = []
    for rid, m in main.items():
        if not m.get("fo") or m.get("rf") or m.get("dh") or m["fo"][0] is None:
            cnt["結果なし・返還・同着"] += 1
            continue
        if rid not in exh:
            cnt["展示なし"] += 1
            continue
        fx = features(exh[rid]).get(feat)
        if fx is None:
            cnt["特徴がそろわない"] += 1
            continue
        if market == "win":
            q = implied(win[window].get(rid))
        else:
            t = tri[window].get(rid)
            q = tri_to_win(t) if t else None
        if q is None:
            cnt["オッズがそろわない"] += 1
            continue
        rows.append((m["d"], q, fx, m["fo"][0] - 1, rid))
    return rows, cnt


def arr(rows):
    return (np.array([r[1] for r in rows]), np.array([r[2] for r in rows]), np.array([r[3] for r in rows]))


def one_test(main, exh, win, tri, market, window, feat):
    rows, cnt = build(main, exh, win, tri, market, window, feat)
    if len(rows) < 500:
        return {"market": market, "window": window, "feat": feat, "n": len(rows), "skip": "500未満", "cnt": cnt}
    early = [r for r in rows if r[0] < SPLIT]
    late = [r for r in rows if r[0] >= SPLIT]
    Qa, Xa, Wa = arr(rows)
    sd = float(Xa.std())
    (g1, b1), l1 = fit(Qa, Xa, Wa)
    (_, _), l0 = fit(Qa, Xa, Wa, with_beta=False)
    lr = 2 * (l1 - l0)
    z = math.copysign(math.sqrt(max(lr, 0.0)), b1)
    res = {"market": market, "window": window, "feat": feat, "n": len(rows), "n_early": len(early), "n_late": len(late),
           "beta": b1, "gamma": g1, "sd_x": sd, "z": z, "cnt": cnt}
    if len(early) >= 300 and len(late) >= 300:
        Qe, Xe, We = arr(early)
        Ql, Xl, Wl = arr(late)
        pe, _ = fit(Qe, Xe, We)
        p0, _ = fit(Qe, Xe, We, with_beta=False)
        res["beta_early"] = float(pe[1])
        res["late_dll_per_race"] = float((-nll(pe, Ql, Xl, Wl) + nll(p0, Ql, Xl, Wl)) / len(late))
        pl, ll1 = fit(Ql, Xl, Wl)
        _, ll0 = fit(Ql, Xl, Wl, with_beta=False)
        res["beta_late"] = float(pl[1])
        res["z_late"] = math.copysign(math.sqrt(max(2 * (ll1 - ll0), 0.0)), pl[1])
    return res


def run_tests():
    main, exh, win, tri = load()
    out = []
    for market in ("win", "tri"):
        for window in (-30, -5, "fin"):
            for feat in ("et", "st", "tilt", "ec"):
                r = one_test(main, exh, win, tri, market, window, feat)
                out.append(r)
                print(json.dumps({k: (round(v, 4) if isinstance(v, float) else v) for k, v in r.items() if k != "cnt"}, ensure_ascii=False), flush=True)
    return out


def timing():
    """窓ごとの log q の変化を展示タイムの差に回帰（全窓がそろうレース）。傾き<0 は『速い艇ほど人気が上がる』"""
    main, exh, win, tri = load()
    wins = [-60, -30, -15, -10, -5, 0, "fin"]
    rows = []
    for rid in main:
        if rid not in exh or "et" not in features(exh[rid]):
            continue
        qs = [implied(win[w].get(rid)) for w in wins]
        if any(q is None for q in qs):
            continue
        rows.append((features(exh[rid])["et"], [np.log(q) for q in qs]))
    print(f"窓がそろうレース: {len(rows)}")
    res = []
    for i in range(len(wins) - 1):
        x = np.concatenate([r[0] for r in rows])
        y = np.concatenate([r[1][i + 1] - r[1][i] for r in rows])
        y = y - y.mean()
        x = x - x.mean()
        b = (x * y).sum() / (x * x).sum()
        resid = y - b * x
        se = math.sqrt((resid ** 2).sum() / (len(x) - 2) / (x * x).sum())
        res.append({"from": wins[i], "to": wins[i + 1], "slope": b, "se": se, "t": b / se})
        print(f"{wins[i]:>4}→{wins[i+1]:>4}: 傾き {b:+.3f} (SE {se:.3f}, t {b/se:+.1f})")
    # 累積: -60 → fin
    y = np.concatenate([r[1][-1] - r[1][0] for r in rows]); x = np.concatenate([r[0] for r in rows])
    y = y - y.mean(); x = x - x.mean(); print(f"-60→fin 累積の傾き {(x*y).sum()/(x*x).sum():+.3f}")
    return res


def bet(market="win", window=-5, feat="et", thr=1.10, nboot=2000):
    """plan.md の買いの記述: 前半で推定した (γ, β) の確率 × -5 の単勝オッズ >= thr を後半で買う。払戻は実際の単勝払戻（pw）。
    比べる相手は β=0（γ のみ）。日で再抽出の95%区間。判定にしない（二次の期の記述）"""
    main, exh, win, tri = load()
    rows, cnt = build(main, exh, win, tri, market, window, feat)
    early = [r for r in rows if r[0] < SPLIT]
    late = [r for r in rows if r[0] >= SPLIT]
    pe, _ = fit(*arr(early))
    p0, _ = fit(*arr(early), with_beta=False)
    print(f"前半 {len(early)}R 後半 {len(late)}R  (γ,β)={pe.round(3)}  γのみ={p0.round(3)}")
    def run(params, rule):
        by_day = {}
        for d, q, x, w, rid in late:
            o = win[window][rid]
            z = params[0] * np.log(q) + params[1] * x
            p = np.exp(z - z.max()); p /= p.sum()
            pw = main[rid]["pw"] or 0
            for i in range(6):
                if rule(p[i], o[i], x, i):
                    by_day.setdefault(d, []).append((pw / 100.0) if w == i else 0.0)
        return by_day
    def summarize(name, by_day):
        allr = [v for d in by_day.values() for v in d]
        days = list(by_day)
        rng = np.random.default_rng(1)
        boots = []
        for _ in range(nboot):
            pick = rng.choice(len(days), len(days))
            vs = [v for j in pick for v in by_day[days[j]]]
            boots.append(np.mean(vs) if vs else np.nan)
        lo, hi = np.nanpercentile(boots, [2.5, 97.5])
        print(f"{name}: 賭け {len(allr)}  的中 {sum(1 for v in allr if v>0)}  回収 {100*np.mean(allr):.1f}  95%区間 [{100*lo:.1f}, {100*hi:.1f}]")
    ev = lambda p, o, x, i: p * o >= thr
    summarize(f"β入り EV>={thr}", run(pe, ev))
    summarize(f"β=0   EV>={thr}", run(p0, ev))
    summarize("全艇を買う（参考）", run(p0, lambda p, o, x, i: True))
    summarize("展示タイム最速の艇（参考、事前登録外）", run(p0, lambda p, o, x, i: x[i] == x.min()))
    summarize("展示タイム最遅の艇（参考、事前登録外）", run(p0, lambda p, o, x, i: x[i] == x.max()))


def timing_tri():
    """3連単から作った1着の確率で、窓ごとの log q の変化を展示タイム・展示ST（レース内の差）に回帰（-30・-15・-5・締切時がそろうレース）"""
    main, exh, win, tri = load()
    wins = [-30, -15, -5, "fin"]
    for feat in ("et", "st"):
        rows = []
        for rid in main:
            if rid not in exh:
                continue
            fx = features(exh[rid]).get(feat)
            if fx is None:
                continue
            qs = [tri_to_win(tri[w][rid]) if rid in tri[w] else None for w in wins]
            if any(q is None for q in qs):
                continue
            rows.append((fx, [np.log(q) for q in qs]))
        print(f"[{feat}] 窓がそろうレース: {len(rows)}")
        x = np.concatenate([r[0] for r in rows]); x = x - x.mean()
        for i in range(len(wins) - 1):
            y = np.concatenate([r[1][i + 1] - r[1][i] for r in rows]); y = y - y.mean()
            b = (x * y).sum() / (x * x).sum()
            se = math.sqrt(((y - b * x) ** 2).sum() / (len(x) - 2) / (x * x).sum())
            print(f"  {wins[i]:>4}→{wins[i+1]:>4}: 傾き {b:+.3f} (SE {se:.3f}, t {b/se:+.1f})  1SD={x.std():.3f}")


def extras():
    """事前登録外の参考。選びにオッズを使わない買い: 展示タイム最速・最遅の艇を単勝で買い続ける（全期・窓の欠けに依らない）と、最速の艇の的中率"""
    main, exh, win, tri = load()
    res = {"fast": [], "slow": [], "all": []}
    for rid, m in main.items():
        if rid not in exh or not m.get("fo") or m.get("rf") or m.get("dh"):
            continue
        x = features(exh[rid]).get("et")
        if x is None:
            continue
        pw = (m["pw"] or 0) / 100.0
        w = m["fo"][0] - 1
        for i in range(6):
            r = pw if i == w else 0.0
            res["all"].append(r)
            if x[i] == x.min(): res["fast"].append(r)
            if x[i] == x.max(): res["slow"].append(r)
    for k, v in res.items():
        v = np.array(v); se = v.std() / math.sqrt(len(v))
        print(f"{k}: 賭け {len(v)} 的中率 {100*(v>0).mean():.1f}% 回収 {100*v.mean():.1f} (SE {100*se:.1f})")


if __name__ == "__main__":
    if "--timing" in sys.argv:
        timing_tri()
    elif "--extras" in sys.argv:
        extras()
    elif "--bet" in sys.argv:
        bet()
    else:
        run_tests()

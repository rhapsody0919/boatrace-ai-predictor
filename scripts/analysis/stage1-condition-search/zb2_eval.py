"""ゼロからの研究の2回目: 券種の間の食い違い・オッズの動き・芽B（展示ST）。事前登録 private の zb2-prereg.md の規則のまま。

  <venv>/bin/python scripts/analysis/stage1-condition-search/zb2_eval.py cross|move|st
選びの期で家族の最良の1本を選び、測りの期で1回だけ測る。回収（％）＝ Σ払戻（100円あたり）÷ Σ組の数。
"""
import itertools
import json
import os
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(__file__))
from stage1b_common import block_boot, drop_top, ratio_se  # noqa: E402

D = os.path.expanduser("~/.config/ryujin/private/ai-prediction/zero-base2")
PERMS = list(itertools.permutations(range(1, 7), 3))
PAIRS = list(itertools.combinations(range(1, 7), 2))
DROP = {}  # 除いたレースの数（記述）
TYPES_PAY = {"win": "win", "place": "place", "ex": "2tan", "qu": "2fuku", "wd": "wide", "tr": "3fuku", "tf": "3tan"}


def num(x):
    try:
        v = float(x)
        return v if v > 0 else None
    except (TypeError, ValueError):
        return None


def load_results():
    out = {}
    for r in json.load(open(f"{D}/results.json")):
        if r["st"] == "no_race" or r["rank1"] is None or not r["pays"]:
            DROP["no_pays" if not r["pays"] else "no_race"] = DROP.get("no_pays" if not r["pays"] else "no_race", 0) + 1
            continue
        pays = {}
        for p in r["pays"] or []:
            pays[(p["t"], p["c"])] = pays.get((p["t"], p["c"]), 0) + (p["y"] or 0)
        out[r["race_id"]] = {"pays": pays, "rf": set(r["rf"] or []), "pw": r["pw"], "r1": r["rank1"]}
    return out


def payout(res, typ, combo):
    """combo は艇番の tuple。返還の艇を含めば 100"""
    if set(combo) & res["rf"]:
        return 100.0
    if typ == "win":
        return float(res["pw"] or 0) if combo[0] == res["r1"] else 0.0
    key = "-".join(map(str, combo if typ in ("ex", "tf") else sorted(combo)))
    return float(res["pays"].get((TYPES_PAY[typ], key), 0))


def odds_maps(row):
    """券種 → {組の tuple: オッズ}"""
    m = {"win": {(i,): num(row[f"w{i}"]) for i in range(1, 7)}, "place": {(i,): num(row[f"p{i}"]) for i in range(1, 7)}}
    for t in ("ex", "qu", "tr", "tf"):
        m[t] = {tuple(map(int, k.split("-"))): num(v) for k, v in (row[t] or {}).items()}
    m["wd"] = {tuple(map(int, k.split("-"))): num((v or {}).get("low")) for k, v in (row["wd"] or {}).items()}
    return {t: {k: v for k, v in d.items() if v} for t, d in m.items()}


def load_odds():
    by = {}
    for r in json.load(open(f"{D}/odds.json")):
        by.setdefault(r["race_id"], {})[r["w"]] = odds_maps(r)
    return by


def judge(ret, k, blk, label):
    roi, se = ratio_se(ret, k, blk)
    p, lo, hi, lo3, hi3 = block_boot(ret, k, blk, n=10000)
    ex1, _ = drop_top(ret, k)
    v = "再現" if (roi - 2.94 * se > 100 and lo3 > 100) else ("記録" if (roi >= 100 and roi - 2.94 * se >= 90) else "打ち切り")
    tag = "大穴に依る" if ex1 < 100 else ""
    print(f"[測り] {label}: 回収 {roi:.1f} SE {se:.2f} bootstrap z2.94 [{lo3:.1f}, {hi3:.1f}] 上位1%除き {ex1:.1f} 買い {len(ret)}R・{int(k.sum())}点 → {v} {tag}")
    return {"label": label, "roi": roi, "se": se, "lo3": lo3, "hi3": hi3, "ex1": ex1, "races": len(ret), "bets": int(k.sum()), "verdict": v, "tag": tag}


def run_rule(races, rule):
    """rule(rid) → [(typ, combo)]。レースごとの払戻の和・組の数・塊"""
    ret, k, blk = [], [], []
    for rid, res in races:
        bets = rule(rid)
        if not bets:
            continue
        ret.append(sum(payout(res, t, c) for t, c in bets)); k.append(len(bets)); blk.append(rid[:13])
    return np.array(ret, float), np.array(k, float), np.array(blk)


def choose(fam, sel, tst, min_bets):
    rows = []
    for name, rule in fam:
        r, k, b = run_rule(sel, rule)
        if k.sum() == 0:
            continue
        roi, se = ratio_se(r, k, b)
        rows.append((name, roi, int(k.sum()), rule, roi - 2 * se))
        print(f"  選び {name}: {roi:.1f} SE {se:.1f}（{int(k.sum())}点）")
    ok = [x for x in rows if x[2] >= min_bets]
    best = max(ok, key=lambda x: x[4])
    print(f"[選んだ] {best[0]}（選びの期 {best[1]:.1f}、家族の最大なので上に偏る）")
    if not DRY:
        open(MARK, "w").write(best[0] + "\n")  # 測りの期を読む直前に印を置く（選びで落ちたときは置かない）
    return judge(*run_rule(tst, best[3]), best[0])


def split(races, cut):
    if DRY:  # 予行: 選びの期だけを前後に割る（測りの期を読まない）
        sel = [x for x in races if x[0] < cut]
        h = sel[len(sel) // 2][0][:10]
        return [x for x in sel if x[0] < h], [x for x in sel if x[0] >= h]
    return [x for x in races if x[0] < cut], [x for x in races if x[0] >= cut]


# ---- 試験1 券種の間の食い違い ----
def tf_marginals(tf):
    q = {k: 1 / v for k, v in tf.items()}
    s = sum(q.values())
    q = {k: v / s for k, v in q.items()}
    P = {"win": {}, "ex": {}, "qu": {}, "place": {}, "wd": {}}
    for (i, j, l), v in q.items():
        P["win"][(i,)] = P["win"].get((i,), 0) + v
        P["ex"][(i, j)] = P["ex"].get((i, j), 0) + v
        P["qu"][tuple(sorted((i, j)))] = P["qu"].get(tuple(sorted((i, j))), 0) + v
        for b in (i, j):
            P["place"][(b,)] = P["place"].get((b,), 0) + v
        for a, c in itertools.combinations(sorted((i, j, l)), 2):
            P["wd"][(a, c)] = P["wd"].get((a, c), 0) + v
    return P


def implied(d, total=1.0):
    """1/オッズを和 total に。複勝は2着内で和2、拡連複は3着内の2艇で和3（3連単の周辺化の和とそろえる）"""
    q = {k: 1 / v for k, v in d.items()}
    s = sum(q.values())
    return {k: total * v / s for k, v in q.items()}


def cross():
    res, od = load_results(), load_odds()
    races = sorted((rid, res[rid]) for rid in res if rid in od and -5 in od[rid] and len(od[rid][-5]["tf"]) == 120)
    cache = {}
    for rid, _ in races:
        o = od[rid][-5]
        P = tf_marginals(o["tf"])
        cache[rid] = {t: (P[t], implied(o[t], {"place": 2.0, "wd": 3.0}.get(t, 1.0))) for t in P if o[t]}

    def mk(t, r):
        def rule(rid):
            if t not in cache[rid]:
                return []
            P, p = cache[rid][t]
            return [(t, c) for c in p if c in P and P[c] / p[c] >= r]
        return rule
    fam = [(f"{t} R≥{r}", mk(t, r)) for t in ("win", "ex", "qu", "wd", "place") for r in (1.2, 1.5, 2.0, 3.0)]
    sel, tst = split(races, "2026-11-01")
    print(f"試験1 券種の間: 選び {len(sel)}R・測り {len(tst)}R")
    return choose(fam, sel, tst, 500)


# ---- 試験2 オッズの動き ----
def move():
    res, od = load_results(), load_odds()
    races = sorted((rid, res[rid]) for rid in res if rid in od and -5 in od[rid])
    sel, tst = split(races, "2026-11-01")
    types = ("win", "ex", "qu", "wd", "tr", "tf")

    def moves(rid, t, w):
        o5, ow = od[rid][-5].get(t, {}), od[rid].get(w, {}).get(t, {})
        return {c: np.log(v / ow[c]) for c, v in o5.items() if v <= 50 and c in ow}
    fam = []
    for t in types:
        for w in (-60, -30, -15):
            ms = np.concatenate([list(moves(rid, t, w).values()) for rid, _ in sel if w in od[rid]] or [[]])
            lo, hi = np.quantile(ms, [0.2, 0.8])
            for side, test in (("steam", lambda m, lo=lo: m <= lo), ("drift", lambda m, hi=hi: m >= hi)):
                def rule(rid, t=t, w=w, test=test):
                    if w not in od[rid]:
                        return []
                    return [(t, c) for c, m in moves(rid, t, w).items() if test(m)]
                fam.append((f"{t} {w}→-5 {side}（切れ目 {lo:.3f}/{hi:.3f}）", rule))
    print(f"試験2 動き: 選び {len(sel)}R・測り {len(tst)}R")
    return choose(fam, sel, tst, 500)


# ---- 試験3 芽B（展示ST） ----
def rank_band(vals, i):
    """1=最速（小さい）。値の無い艇は None。帯: 1 / mid / 6（最遅）"""
    v = vals[i]
    if v is None:
        return None
    r = 1 + sum(1 for x in vals if x is not None and x < v)
    last = sum(1 for x in vals if x is not None)
    return "1" if r == 1 else ("6" if r == last else "mid")


def st():
    rows = json.load(open(f"{D}/exh.json"))
    races = []
    for r in rows:
        if not r["fo"] or len(r["fo"]) < 3 or len(r["bn"]) != 6 or any(r["ab"]):
            continue
        stv = [1.0 if f in ("F", "L") else (None if s is None else float(s)) for s, f in zip(r["ex_st"], r["ex_fl"])]
        tv = [num(x) for x in r["ex_t"]]
        if sum(x is not None for x in stv) < 6 or sum(x is not None for x in tv) < 6:
            continue
        res = {"pays": {("3tan", r["c3"]): float(r["p3"] or 0)}, "rf": set(r["rf"] or []), "pw": r["pw"], "r1": r["fo"][0]}
        res["stb"] = [rank_band(stv, i) for i in range(6)]
        res["tb"] = [rank_band(tv, i) for i in range(6)]
        res["fastest"] = [i + 1 for i in range(6) if res["stb"][i] == "1"]
        races.append((r["race_id"], res))
    races.sort()
    R = dict(races)
    fam = []
    for b in range(1, 7):
        for sb in ("1", "mid", "6"):
            for tb in ("1", "mid", "6"):
                fam.append((f"単勝 {b}号艇 ST帯{sb} タイム帯{tb}",
                            lambda rid, b=b, sb=sb, tb=tb: [("win", (b,))] if R[rid]["stb"][b - 1] == sb and R[rid]["tb"][b - 1] == tb else []))
    fam.append(("3連単 ST最速の艇が1着の組を外す", lambda rid: [("tf", p) for p in PERMS if p[0] not in R[rid]["fastest"]]))
    fam.append(("3連単 ST最速の艇を含む組を全部外す", lambda rid: [("tf", p) for p in PERMS if not set(p) & set(R[rid]["fastest"])]))
    base = ("3連単 120点全部（物差し）", lambda rid: [("tf", p) for p in PERMS])
    sel, tst = split(races, "2026-07-01")
    print(f"試験3 芽B: 選び {len(sel)}R・測り {len(tst)}R")
    out = choose(fam, sel, tst, 1000)
    r, k, _ = run_rule(tst, base[1])
    print(f"[記述] 測りの期の {base[0]}: {r.sum() / k.sum():.1f}")
    return out


if __name__ == "__main__":
    what = sys.argv[1]
    DRY = os.environ.get("DRY") == "1"
    MARK = f"{D}/MEASURED-{what}"
    if os.path.exists(MARK):
        sys.exit(f"{what} は1回だけ。既に測った")
    out = {"cross": cross, "move": move, "st": st}[what]()
    out["dropped"] = DROP
    if DRY:
        sys.exit(0)
    json.dump(out, open(f"{D}/result-{what}.json", "w"), ensure_ascii=False, indent=1, default=float)

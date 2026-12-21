# 族5 T2・T3・T5（記述期 2026-09-29〜。判定にしない）: 券種ごとの実効払戻率 k/Σ(1/オッズ)、元返しの床の賭けの回収。
# 規則は ~/.config/ryujin/private/ai-prediction/zero-base/rules/plan.md。
import json, os, collections

BASE = os.path.expanduser("~/.config/ryujin/private/ai-prediction")
D = f"{BASE}/zero-base/institution"
odds = json.load(open(f"{D}/odds.json"))
res = {x["race_id"]: x for x in json.load(open(f"{D}/results.json"))}


def j(x):
    return json.loads(x) if isinstance(x, str) else x


EXPECT = {"w": 6, "pl": 6, "ex": 30, "q": 15, "wd": 15, "t3": 120, "t3f": 20}
K = {"w": 1, "pl": 2, "ex": 1, "q": 1, "wd": 3, "t3": 1, "t3f": 1}
rate = collections.defaultdict(list)
skipped = collections.Counter()
seen = 0


def val(v, side=None):
    if isinstance(v, dict):
        v = v.get(side)
    return v if isinstance(v, (int, float)) and v > 0 else None


for o in odds:
    seen += 1
    for b, k in K.items():
        d = j(o.get(b))
        if not d or len(d) != EXPECT[b]:
            skipped[b] += 1
            continue
        for side in ((None,) if b not in ("pl", "wd") else ("low", "high")):
            vs = [val(v, side) for v in d.values()]
            if any(v is None for v in vs):
                skipped[b + (side or "")] += 1
                continue
            rate[b + (":" + side if side else "")].append(k / sum(1 / v for v in vs))


def q(xs, p):
    xs = sorted(xs)
    return xs[min(len(xs) - 1, int(p * len(xs)))]


t2 = {
    b: {"n": len(v), "median": q(v, .5), "mean": sum(v) / len(v), "p05": q(v, .05), "p95": q(v, .95),
        "share_in_72_78": sum(1 for x in v if .72 <= x <= .78) / len(v)}
    for b, v in rate.items()
}


def roi(rows):
    n = len(rows)
    if n == 0:
        return {"n": 0}
    hit = sum(1 for h, _ in rows if h)
    m = sum(p for _, p in rows) / n
    sd = (sum((p - m) ** 2 for _, p in rows) / (n - 1)) ** .5 if n > 1 else float("nan")
    se = sd / n ** .5 if n > 1 else None
    return {"n": n, "hit": hit / n, "roi": m, "se": se, "ci95_hi": m + 1.96 * se if se is not None else None}


win_rows = collections.defaultdict(list)
pl_rows = collections.defaultdict(list)
excl = collections.Counter()
valid = collections.Counter()
BANDS = [("1.0", 0, 1.0), ("1.1-1.2", 1.0, 1.2), ("1.3-1.5", 1.2, 1.5), ("1.6-2.0", 1.5, 2.0), ("2.1-3.0", 2.0, 3.0)]


def band(v):
    for nm, lo, hi in BANDS:
        if v <= hi and (lo == 0 or v > lo):
            return nm


for o in odds:
    r = res.get(o["race_id"])
    if r is None or not r["fo"] or r["pw"] is None:
        excl["no_result"] += 1
        continue
    if r["dh"]:
        excl["dh"] += 1
        continue
    if r["rf"]:
        excl["refund"] += 1
        continue
    fo = r["fo"]
    w = j(o["w"])
    pl = j(o["pl"])
    if not w or not pl:
        excl["no_odds"] += 1
        continue
    for b, ov in w.items():
        v = val(ov)
        if v is None or v > 3.0:
            continue
        b = int(b)
        hit = fo[0] == b
        win_rows[band(v)].append((hit, (r["pw"] / 100) if hit else 0.0))
        if hit:
            valid["win_hit"] += 1
            if abs(r["pw"] / 100 - v) < 0.05:
                valid["win_hit_odds_match"] += 1
    for b, ov in pl.items():
        lo = val(ov, "low")
        hi = val(ov, "high")
        if lo is None or lo > 2.0:
            continue
        b = int(b)
        pp = r["pp1"] if fo[0] == b else r["pp2"] if fo[1] == b else None
        hit = pp is not None
        nm = "low=1.0" if lo <= 1.0 else "low1.1-1.2" if lo <= 1.2 else "low1.3-1.5" if lo <= 1.5 else "low1.6-2.0"
        pl_rows[nm].append((hit, pp / 100 if hit else 0.0))
        if hit:
            valid["pl_hit"] += 1
            if lo - 0.05 <= pp / 100 <= hi + 0.05:
                valid["pl_hit_in_range"] += 1

t3 = {
    "win": {k: roi(win_rows[k]) for k, _, _ in BANDS},
    "place": {k: roi(pl_rows[k]) for k in ("low=1.0", "low1.1-1.2", "low1.3-1.5", "low1.6-2.0")},
    "excluded": dict(excl),
    "validation": dict(valid),
}
nres = len(res)
pw100 = sum(1 for r in res.values() if r["pw"] == 100)
pp100 = sum(1 for r in res.values() if r["pp1"] == 100 or r["pp2"] == 100)
t3["floor_share_all_results"] = {"results": nres, "pw_eq_100": pw100, "pw_share": pw100 / nres, "place_any_100": pp100, "place_share": pp100 / nres}
out = {"odds_races": seen, "skipped": dict(skipped), "T2": t2, "T3": t3, "special": json.load(open(f"{D}/special.json"))}
json.dump(out, open(f"{D}/t23-result.json", "w"), ensure_ascii=False, indent=1)
print(json.dumps({k: v for k, v in out.items() if k != "special"}, ensure_ascii=False, indent=1))

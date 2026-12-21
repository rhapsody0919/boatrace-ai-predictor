# 族5 T1・T4: 券種ごとの「全組を100円ずつ買う」回収（探索期 2019-04〜2023-12）と、返還・同着の件数と効き目。
# 規則は ~/.config/ryujin/private/ai-prediction/zero-base/rules/plan.md。確認期（2024-01〜）は読まない。
import collections
import json
import math
import os

BASE = os.path.expanduser("~/.config/ryujin/private/ai-prediction")
LAST = "2023-12-31"
RF = {}
races = [r for r in json.load(open(f"{BASE}/stage1/races.json")) if r["d"] <= LAST]
kb2 = {x["race_id"]: x for x in json.load(open(f"{BASE}/zero-base/institution/kb2.json"))}
# kb の返還艇は races.json の rf が空なので、finish_code（F・K0・K1・L0・L1）から作ったファイルを使う
for x in json.load(open(f"{BASE}/zero-base/institution/refunds.json")):
    RF[x["race_id"]] = x["rf"]
NC = {"win": 6, "2tan": 30, "2fuku": 15, "3tan": 120, "3fuku": 20}
KEY = {"win": "pw", "3tan": "p3", "3fuku": "p3f"}


def pay(r, k):
    if k in KEY:
        return r[KEY[k]]
    x = kb2.get(r["race_id"])
    return None if x is None else x["p2t" if k == "2tan" else "p2f"]


def n_with(k, nb):
    """6艇のうち nb 艇が返還のとき、その艇を含む組（券面が返る組）の数"""
    if nb == 0:
        return 0
    m = {"win": 1, "2tan": 2, "2fuku": 2, "3tan": 3, "3fuku": 3}[k]
    rest = 6 - nb
    ordered = k in ("2tan", "3tan")
    tot = math.perm(6, m) if ordered else math.comb(6, m)
    keep = math.perm(rest, m) if ordered else math.comb(rest, m)
    return tot - keep


def stat(xs):
    n = len(xs)
    m = sum(xs) / n
    sd = (sum((x - m) ** 2 for x in xs) / (n - 1)) ** 0.5
    return n, m, sd / n ** 0.5


cnt = collections.Counter()
main = {k: [] for k in NC}
by_year = {k: collections.defaultdict(list) for k in NC}
with_rf = {k: [] for k in NC}
miss = collections.Counter()
yr_n = collections.Counter()
floor_by_year = collections.Counter()
for r in races:
    r["rf"] = RF.get(r["race_id"])
    cnt["all"] += 1
    cnt["dh"] += bool(r["dh"])
    cnt["rf"] += bool(r["rf"])
    cnt["dh&rf"] += bool(r["dh"] and r["rf"])
    y = r["d"][:4]
    yr_n[y] += 1
    if r["pw"] == 100:
        floor_by_year[y] += 1
    for k, n in NC.items():
        p = pay(r, k)
        if p is None:
            miss[k] += 1
            continue
        if r["dh"]:
            continue
        if r["rf"]:
            with_rf[k].append((p + n_with(k, len(r["rf"])) * 100) / (n * 100))
            continue
        v = p / (n * 100)
        main[k].append(v)
        by_year[k][y].append(v)

res = {"counts": dict(cnt), "missing_payout": dict(miss), "bets": {}}
for k in NC:
    n, m, se = stat(main[k])
    allv = main[k] + with_rf[k]
    _, m2, _ = stat(allv)
    res["bets"][k] = {
        "n": n, "roi": m, "se": se,
        "by_year": {y: dict(zip(("n", "roi", "se"), stat(v))) for y, v in sorted(by_year[k].items())},
        "n_with_refund": len(with_rf[k]),
        "roi_with_refund_only": (sum(with_rf[k]) / len(with_rf[k]) if with_rf[k] else None),
        "roi_incl_refund": m2, "diff_pt": (m2 - m) * 100,
    }
ks = list(NC)
mx = max(ks, key=lambda k: res["bets"][k]["roi"])
mn = min(ks, key=lambda k: res["bets"][k]["roi"])
d = res["bets"][mx]["roi"] - res["bets"][mn]["roi"]
dse = (res["bets"][mx]["se"] ** 2 + res["bets"][mn]["se"] ** 2) ** 0.5  # 同じRの値は相関する。未補正（推測）
res["spread"] = {"max": mx, "min": mn, "diff_pt": d * 100, "diff_se_pt": dse * 100}
res["win_payout_100_by_year"] = {y: [floor_by_year[y], yr_n[y], floor_by_year[y] / yr_n[y]] for y in sorted(yr_n)}
json.dump(res, open(f"{BASE}/zero-base/institution/t1-result.json", "w"), ensure_ascii=False, indent=1)
print(json.dumps(res, ensure_ascii=False, indent=1))

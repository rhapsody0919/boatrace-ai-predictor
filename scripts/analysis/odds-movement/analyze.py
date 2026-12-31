"""オッズの動き（3連単から作った人気）と着の検証。work/ を読み summary.json を書く。
   python3 scripts/analysis/odds-movement/analyze.py   （numpy だけ）
見込みは交差: 前半（〜11-14）のレースは後半の着で、後半は前半の着で、窓×艇番×着ごとに合わせる。幅は日の塊の95%"""
import collections, datetime, glob, json, os
import numpy as np

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "../../../data/analysis/odds-movement"))
SPLIT = "2026-11-15"
WINDOWS = [-60, -30, -15, -10, -5, 0]
T = {-30: 0, -10: 1, -5: 2, 0: 3, 99: 4}
BOATS = np.arange(1, 7)


def rows(kind):
    for path in sorted(glob.glob(f"{ROOT}/work/{kind}-*.json")):
        with open(path) as f:
            j = json.load(f)
        assert not j["truncated"], path
        yield from j["rows"]


vec = lambda s: np.array([float(x or 0) for x in s.split(",")])
odds = collections.defaultdict(dict)
for kind in ("win", "fin", "sec", "sef"):  # sec・sef は2着の和だけを後から取ったときのファイル  # sec・sef は 2着の和を後から取ったときの分
    for r in rows(kind):
        odds[r["r"]].setdefault(99 if r.get("w") is None else int(r["w"]), {}).update(r)

count = collections.Counter()
keep = []
for r in rows("res"):
    count["結果の行"] += 1
    boats = [s.split(":") for s in (r["e"] or "").split("|")]
    top = [r["a"], r["b"], r["c"]]
    if r["ic"] or r["nr"] or not all(top) or len(set(top)) != 3 or len(boats) != 6 or r["rf"] or any(b[2].startswith("t") for b in boats):
        count["返還・欠場・同着・着の欠け"] += 1
    elif any(int(odds[r["r"]].get(w, {}).get("n", 0)) != 120 for w in WINDOWS):
        count["6窓のどれかが120通りでない"] += 1
    else:
        keep.append((r, [b[1] for b in boats]))
n = len(keep)
ids = [r["r"] for r, _ in keep]
index = {x: i for i, x in enumerate(ids)}
days, day = np.unique([x[:10] for x in ids], return_inverse=True)
first = np.array([x[:10] < SPLIT for x in ids])
BOOT = np.random.default_rng(20270101).integers(0, len(days), (3000, len(days)))
RACE = np.repeat(np.arange(n), 6).reshape(n, 6)
LANE = np.tile(BOATS, (n, 1))
grade = np.array([g for _, g in keep])
rank = np.array([[r["a"], r["b"], r["c"]] for r, _ in keep])
hit = {f"{k + 1}着": (rank[:, k : k + 1] == BOATS) * 1.0 for k in range(3)}
hit["3着以内"] = sum(hit.values())

share = {k: np.full((n, 5, 6), np.nan) for k in "abc"}
for x, i in index.items():
    for w, j in T.items():
        o = odds[x].get(w)
        if o and int(o["n"]) == 120:
            for k in "abc":
                v = vec(o[k])
                share[k][i, j] = v / v.sum() * (3 if k == "c" else 1)
source = {"1着": share["a"], "2着": share["b"], "3着": share["c"] - share["a"] - share["b"], "3着以内": share["c"]}


def logistic(x, y):
    X, b = np.c_[np.ones_like(x), x], np.array([0.0, 1.0])
    for _ in range(30):
        p = 1 / (1 + np.exp(-X @ b))
        b += np.linalg.solve((X * (p * (1 - p))[:, None]).T @ X, X.T @ (y - p))
    return b


def crossfit(o):
    out = np.full((n, 5, 6), np.nan)
    for j in range(5):
        ok = ~np.isnan(source[o][:, j, 0])
        for b in range(6):
            p = np.clip(source[o][:, j, b], 1e-5, 1 - 1e-4)
            x = np.log(p / (1 - p))
            for test in (first, ~first):
                c = logistic(x[~test & ok], hit[o][~test & ok, b])
                out[test, j, b] = 1 / (1 + np.exp(-(c[0] + c[1] * x[test])))
    return out


expect = {o: crossfit(o) for o in hit}
move = lambda o, a, b: expect[o][:, T[b]] - expect[o][:, T[a]]


def per_day(v, cell):
    return np.bincount(day[RACE[cell]], v[cell], len(days))[BOOT].sum(1)


def mean_ci(v, cell):
    s = per_day(v, cell) / np.maximum(per_day(np.ones((n, 6)), cell), 1)
    return [round(float(x), 2) for x in (v[cell].mean(), *np.percentile(s, [2.5, 97.5]))], s


def cell_row(o, at, cell, flip=False):
    y = 1 - hit[o] if flip else hit[o]
    e = 1 - expect[o][:, T[at]] if flip else expect[o][:, T[at]]
    d = (y - e) * 100
    half = [round(float(d[cell & h[:, None]].mean()), 1) for h in (first, ~first)]
    return dict(boats=int(cell.sum()), hits=int(y[cell].sum()), actual=round(y[cell].mean() * 100, 1),
                expected=round(e[cell].mean() * 100, 1), diff=mean_ci(d, cell)[0], halves=half)


def compare(o, up, flat, groups, flip=False):
    """組ごとに (動いた艇の差) − (同じ組で動かなかった艇の差)。組の違いは χ2"""
    d = (hit[o] - expect[o][:, T[-5]]) * (-100 if flip else 100)
    out, est, se = [], [], []
    for name, g in groups:
        (m1, s1), (m0, s0) = mean_ci(d, up & g), mean_ci(d, flat & g)
        lift = d[up & g].mean() - d[flat & g].mean()
        half = [round(float(d[up & g & h[:, None]].mean() - d[flat & g & h[:, None]].mean()), 1) if (up & g & h[:, None]).any() else None for h in (first, ~first)]
        est.append(lift); se.append((s1 - s0).std())
        out.append(dict(group=name, **{k: v for k, v in cell_row(o, -5, up & g, flip).items() if k != "halves"},
                        lift=[round(float(x), 1) for x in (lift, *np.percentile(s1 - s0, [2.5, 97.5]))], lift_halves=half))
    est, w = np.array(est), 1 / np.array(se) ** 2
    chi = float((w * (est - (w * est).sum() / w.sum()) ** 2).sum())
    p = float((np.random.default_rng(7).chisquare(len(est) - 1, 400000) >= chi).mean())
    return dict(p=round(p, 4), rows=out)


course = np.zeros((n, 6), int)
for r in rows("exh"):
    if r["r"] in index:
        for s in r["x"].split("|"):
            v = s.split(":")
            if v[4]:
                course[index[r["r"]], int(v[0]) - 1] = int(float(v[4]))
course[(np.sort(course, 1) != BOATS).any(1)] = 0
label = {r["r"]: r for r in rows("lab")}
tag = lambda f: np.repeat(np.array([bool(f(label.get(x, {}))) for x in ids])[:, None], 6, 1)
win = np.array([float(r["pw"] or 0) for r, _ in keep])
tan3 = {r["r"]: float(r["p"] or 0) for r in rows("pay")}
place = np.zeros((n, 6))
for r in rows("crs"):
    for s in (r["pl"] or "").split("|") if r["r"] in index else []:
        b, _, p = s.partition(":")
        if b.isdigit() and p.isdigit():
            place[index[r["r"]], int(b) - 1] = float(p)
pay = {"単勝": hit["1着"] * win[:, None], "複勝": place, "3連単1着固定20点": hit["1着"] * np.array([tan3.get(x, 0) for x in ids])[:, None] / 20}

m = move("3着以内", -10, -5)
up, down, flat = m >= 0.02, m <= -0.02, abs(m) < 0.02
slow = move("3着以内", -30, -5)
examples = {}
for name, mv in (("10→5分前", m), ("30→5分前", slow)):
    examples[name] = {"展示6コースで上がった・3着以内": cell_row("3着以内", -5, (course == 6) & (mv >= 0.02)),
                      "展示1コースで落ちた・4着以下": cell_row("3着以内", -5, (course == 1) & (mv <= -0.02), True)}
lanes = [dict(lane=b, move=k, **{o: cell_row(o, -5, (LANE == b) & c) for o in hit}) for k, c in (("上がった", up), ("落ちた", down)) for b in BOATS.tolist()]
lines = []
for a, b in ((-10, -5), (-5, 0)):
    d = move("1着", a, b)
    for line in (3, 5, 10):
        c = d >= line / 100
        lines.append(dict(move=f"{-a}→{-b}分前", line=line, buyable=b == -5, per_150_races=round(c.sum() / n * 150, 1),
                          first=cell_row("1着", b, c), top3=cell_row("3着以内", b, c), returns={k: mean_ci(v, c)[0] for k, v in pay.items()}))
many = np.repeat((up.sum(1) >= 2)[:, None], 6, 1)
wind = lambda k: tag(lambda r: r.get("s") in k)
known = tag(lambda r: r.get("d") is not None)
last = tag(lambda r: r.get("fd"))
span = lambda lo, hi: known & ~last & tag(lambda r: lo <= (r.get("d") or 0) <= hi)
fixed, women, final = tag(lambda r: "進入固定" in (r.get("lb") or "")), tag(lambda r: r.get("ge") == "female"), tag(lambda r: r.get("fi"))
lane1 = course == 1
splits = {
    "a 同時に上がった艇の数": compare("3着以内", up, flat, [("1艇だけ", ~many), ("2艇以上", many)]),
    "b 風の向き（1コースで落ちた・4着以下）": compare("3着以内", down & lane1, flat & lane1, [("向かい4m以上", wind(["head_strong"])), ("追い4m以上", wind(["tail_strong"])), ("ほか", wind(["head", "tail", "calm_cross"]))], True),
    "c1 進入固定": compare("3着以内", up, flat, [("固定", fixed), ("ほか", ~fixed)]),
    "c2 女子戦": compare("3着以内", up, flat, [("女子だけ", women), ("ほか", ~women)]),
    "c3 優勝戦": compare("3着以内", up, flat, [("優勝戦", final), ("ほか", ~final)]),
    "c4 節の何日目": compare("3着以内", up, flat, [("初日", span(1, 1)), ("2〜3日目", span(2, 3)), ("4日目以降", span(4, 9)), ("最終日", last)]),
}
mw = move("1着", -10, -5)
after = {"級（1着、上がった艇）": compare("1着", mw >= 0.02, abs(mw) < 0.02, [(g, grade == g) for g in ("A1", "A2", "B1", "B2")])}
out = dict(computed_at=datetime.datetime.now().astimezone().isoformat(timespec="seconds"), period=[str(days[0]), str(days[-1])], split=SPLIT, races=n, dropped=dict(count),
           note="見込みは交差、差は実際−見込み（ポイント）と日の塊の95%、halves は前半・後半。5→0分前の0分前は締切の約38秒後の取得で、買う前には見えない",
           examples=examples, lanes=lanes, lines=lines, splits=splits, after_the_fact=after)
# 1つの行を1行に（差分を読めるように）
text = json.dumps(out, ensure_ascii=False, separators=(",", ":")).replace('{"lane"', '\n{"lane"').replace('{"move"', '\n{"move"').replace('{"group"', '\n{"group"')
with open(f"{ROOT}/summary.json", "w") as f:
    f.write(text + "\n")
print(json.dumps(out, ensure_ascii=False, indent=None)[:200], n, dict(count))

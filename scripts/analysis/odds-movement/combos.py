"""3連単の組そのもののオッズの動きと当たりの検証。work/ を読み combos.json を書く。
   python3 scripts/analysis/odds-movement/combos.py   （numpy だけ）
人気 = (1/オッズ) ÷ 120通りの和。買われた組 = 後の人気が前の1.25倍以上、離れた組 = 1/1.25 以下、動かない組 = 1/1.1〜1.1倍。
見込みは交差: 前半（〜11-14）は後半の着で、後半は前半の着で、条件つきロジットを合わせる。幅は日の塊の95%"""
import collections, datetime, glob, itertools, json, os
import numpy as np

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "../../../data/analysis/odds-movement"))
TIMES = (-10, -5, 0)
SECONDS = {-30: -1762, -10: -562, -5: -262, 0: 38}  # 取得の決まりの秒（今の締切から）
KEYS = ["-".join(map(str, c)) for c in itertools.permutations(range(1, 7), 3)]
FIRST, SECOND, THIRD = (np.array([int(k[i]) - 1 for k in KEYS]) for i in (0, 2, 4))


def rows(kind):
    for path in sorted(glob.glob(f"{ROOT}/work/{kind}-*.json")):
        with open(path) as f:
            j = json.load(f)
        assert not j["truncated"], path
        yield from j["rows"]


complete = collections.defaultdict(set)
for r in rows("win"):
    if int(r["n"]) == 120:
        complete[r["r"]].add(int(r["w"]))
result = {}
for x in rows("res"):  # 母数は analyze.py と同じ
    boats, top = [s.split(":") for s in (x["e"] or "").split("|")], [x["a"], x["b"], x["c"]]
    bad = x["ic"] or x["nr"] or not all(top) or len(set(top)) != 3 or len(boats) != 6 or x["rf"] or any(b[2][0] == "t" for b in boats)
    if not bad and {-60, -30, -15, -10, -5, 0} <= complete[x["r"]]:
        result[x["r"]] = KEYS.index("-".join(map(str, top)))
seconds = collections.defaultdict(dict)
for r in rows("sec"):
    seconds[r["r"]][int(r["w"])] = float(r["sc"])
ids = sorted(result)
index = {r: i for i, r in enumerate(ids)}
n = len(ids)
odds = np.zeros((n, 3, 120))
for r in rows("cmb"):
    if r["r"] in index:
        odds[index[r["r"]], TIMES.index(int(r["w"]))] = [float(v) for v in r["o"].split(",")]
assert (odds > 0).all(), "0倍か、そろわない組がある"
share = 1 / odds
share /= share.sum(2, keepdims=True)
won = np.array([result[r] for r in ids])
hit = np.arange(120) == won[:, None]
off_time = np.array([any(abs(seconds[r].get(w, 1e9) - s) > 20 for w, s in SECONDS.items()) for r in ids])
use = ~off_time
first = np.array([r[:10] < "2026-11-15" for r in ids])
days, day = np.unique([r[:10] for r in ids], return_inverse=True)
paid = {r["r"]: float(r["p"] or 0) for r in rows("pay")}
pay = np.array([paid.get(r, 0) for r in ids])
BOOT = np.random.default_rng(20270101).integers(0, len(days), (3000, len(days)))


def conditional_logit(X, offset, y, start=0.0):
    """レースの中で1組だけ当たるロジット。(係数, レースごとの傾き, 情報行列)"""
    b = np.zeros(X.shape[2])
    b[0] = start
    for _ in range(30):
        e = offset + X @ b
        p = np.exp(e - e.max(1, keepdims=True))
        p /= p.sum(1, keepdims=True)
        mean = np.einsum("rk,rkc->rc", p, X)
        score = X[np.arange(len(y)), y] - mean
        info = np.einsum("rk,rkc,rkd->cd", p, X, X, optimize=True) - mean.T @ mean
        step = np.linalg.solve(info, score.sum(0))
        b += step
        if abs(step).max() < 1e-9:
            break
    return b, score, info


def expected(j):
    log = np.log(share[:, j])
    X = np.stack([log, log**2 / 10] + [np.broadcast_to(FIRST == b, log.shape) * 1.0 for b in range(1, 6)], 2)
    out = np.zeros((n, 120))
    for test in (first, ~first):
        train = ~test & use
        e = X[test] @ conditional_logit(X[train], 0, won[train], 1.0)[0]
        p = np.exp(e - e.max(1, keepdims=True))
        out[test] = p / p.sum(1, keepdims=True)
    return out


expect = [expected(j) for j in range(3)]


def ratio(a, b):
    s = np.bincount(day, a, len(days))[BOOT].sum(1) / np.maximum(np.bincount(day, b, len(days))[BOOT].sum(1), 1e-9)
    return [float(a.sum() / b.sum()), *map(float, np.percentile(s, [2.5, 97.5]))]


def row(cell, j, races=use):
    """j は見込みに使う回。戻りは100円ずつ買ったとき（上位5件を除いた値を並べる）"""
    cell = cell & races[:, None]
    h, e, k = (cell & hit).sum(1) * 1.0, (cell * expect[j]).sum(1), cell.sum(1) * 1.0
    back = np.sort(h * pay)
    return dict(combos=int(k.sum()), races=int((k > 0).sum()), hits=int(h.sum()), expected=round(float(e.sum()), 1), ratio=[round(x, 2) for x in ratio(h, e)],
                halves=[round(float(h[s].sum() / e[s].sum()), 2) for s in (first, ~first)], back=[round(x, 1) for x in ratio(h * pay, k)], back_without_top5=round(float(back[:-5].sum() / k.sum()), 1))


def groups(a):
    r = share[:, a + 1] / share[:, a]
    return r, {"買われた": r >= 1.25, "動かない": (r > 1 / 1.1) & (r < 1.1), "離れた": r <= 0.8, "全部": r > 0}


def boat_share(j, place):
    return np.stack([share[:, j][:, place == b].sum(1) for b in range(6)], 1)[:, place]


def matched(cell, flat):
    """同じ人気（30等分）・同じ1着艇の動かない組なら、当たりと戻りはいくつだったか"""
    log = np.log(share[:, 1])
    key = np.digitize(log, np.quantile(log[use], np.linspace(0, 1, 31)[1:-1])) * 6 + FIRST
    cell, flat = cell & use[:, None], flat & use[:, None]
    size = np.bincount(key[flat], minlength=180)
    rate = lambda v: (np.bincount(key[flat], np.broadcast_to(v, hit.shape)[flat], 180) / np.maximum(size, 1))[key]
    cell &= size[key] >= 200
    k, money = cell.sum(1) * 1.0, hit * pay[:, None]
    return dict(combos=int(k.sum()), hit_ratio=[round(x, 2) for x in ratio((cell & hit).sum(1) * 1.0, (cell * rate(hit * 1.0)).sum(1))], back=round(ratio((cell * money).sum(1), k)[0], 1),
                back_of_flat=round(ratio((cell * rate(money)).sum(1), k)[0], 1), back_diff=[round(x, 1) for x in ratio((cell * (money - rate(money))).sum(1), k)])


STEPS = [0, 1 / 1.5, 1 / 1.25, 1 / 1.1, 1.1, 1.25, 1.5, np.inf]
STEP_NAMES = ["1/1.5未満", "1/1.5〜1/1.25", "1/1.25〜1/1.1", "1/1.1〜1.1", "1.1〜1.25", "1.25〜1.5", "1.5以上"]
BANDS = [0, 20, 50, 100, 300, np.inf]
BAND_NAMES = ["20倍未満", "20〜50倍", "50〜100倍", "100〜300倍", "300倍以上"]
out = dict(computed_at=datetime.datetime.now().astimezone().isoformat(timespec="seconds"), period=[str(days[0]), str(days[-1])], races=n, used=int(use.sum()), off_time=int(off_time.sum()),
           no_payout=[ids[i] for i in np.where(pay <= 0)[0]], note="ratio は 実際÷見込み と日の塊の95%、halves は前半・後半、back は100円ずつ買った戻り。off_time は30・10・5・0分前のどれかの取得が、今の締切からの決まりの秒と20秒より多くずれたレース。0分前は締切の約38秒後の途中の値で、買う前には見えない")
for a, name in ((0, "10→5分前"), (1, "5→0分前")):
    r, g = groups(a)
    step = [(r >= STEPS[i]) & (r < STEPS[i + 1]) for i in range(7)]
    band = [(odds[:, a + 1] >= BANDS[i]) & (odds[:, a + 1] < BANDS[i + 1]) for i in range(5)]
    moved = boat_share(a + 1, FIRST) - boat_share(a, FIRST)
    out[name] = dict(groups={k: row(c, a + 1) for k, c in g.items()}, by_earlier_odds={k: row(c, a) for k, c in g.items()}, steps={STEP_NAMES[i]: row(step[i], a + 1) for i in range(7)},
                     cells={f"{STEP_NAMES[i]}・{BAND_NAMES[b]}": row(step[i] & band[b], a + 1) for i in range(7) for b in range(5)},
                     bought_by_first_boat={k: row(g["買われた"] & c, a + 1) for k, c in (("+2pt以上", moved >= 0.02), ("±2pt未満", abs(moved) < 0.02), ("−2pt以下", moved <= -0.02))},
                     off_time={k: row(c, a + 1, off_time) for k, c in g.items()})
_, g = groups(0)
later = lambda c: round(float((share[:, 2] * c)[use].sum() / (share[:, 1] * c)[use].sum()), 2)
X = np.stack([np.log(share[:, 1] / share[:, 0])] + [np.log(boat_share(1, p) / boat_share(0, p)) for p in (FIRST, SECOND, THIRD)], 2)[use]
b, score, info = conditional_logit(X, np.log(expect[1][use]), won[use])
by_day = np.stack([np.bincount(day[use], score[:, c], len(days)) for c in range(4)], 1)
se = np.sqrt(np.diag(np.linalg.inv(info) @ by_day.T @ by_day @ np.linalg.inv(info)))
out["after_the_fact"] = dict(later_share={k: later(c) for k, c in g.items()}, by_later_odds={k: row(g[k], 2) for k in ("買われた", "離れた")}, matched_flat={k: matched(g[k], g["動かない"]) for k in ("買われた", "離れた")},
                             joint={k: [round(float(v), 2) for v in (b[i], b[i] - 1.96 * se[i], b[i] + 1.96 * se[i])] for i, k in enumerate(("組", "1着の艇", "2着の艇", "3着の艇"))})
text = json.dumps(out, ensure_ascii=False, separators=(",", ":"))
for key in ("10→5分前", "5→0分前", "by_earlier_odds", "steps", "cells", "bought_by_first_boat", "off_time", "after_the_fact", "by_later_odds"):
    text = text.replace(f'"{key}":{{', f'\n"{key}":{{')
with open(f"{ROOT}/combos.json", "w") as f:
    f.write(text + "\n")

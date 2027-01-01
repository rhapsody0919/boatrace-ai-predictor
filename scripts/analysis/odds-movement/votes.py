"""3連単のオッズから組ごとの票数を逆算し、1組だけ普通より多く売れた組の当たりを数える。work/ を読み votes.json を書く。
   nice -n 10 python3 scripts/analysis/odds-movement/votes.py   （numpy だけ。逆算は初回だけ、work/votes-inverse.json に置く）
オッズ = 0.75×総票数÷組の票数 の切り捨て（1000倍未満は0.1刻み、以上は1刻み、9999で頭打ち。1票=100円）。
総票数の重み = (1/T) × Π(区間にある整数の数÷区間の幅) × 合計が T になる近さ。上の山が95%以上なら「決まった」"""
import collections, datetime, glob, itertools, json, multiprocessing, os
import numpy as np

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "../../../data/analysis/odds-movement"))
SECONDS = {-30: -1762, -10: -562, -5: -262, 0: 38}  # 取得の決まりの秒（今の締切から）
COMBOS = list(itertools.permutations(range(6), 3))
FIRST, SECOND, THIRD = np.array(COMBOS).T
NEAR = np.array([[p != q and (p[:2] == q[:2] or set(p) == set(q)) for q in COMBOS] for p in COMBOS])  # 同じ1・2着と、同じ3艇の8組


def rows(kind):
    for path in sorted(glob.glob(f"{ROOT}/work/{kind}-*.json")):
        with open(path) as f:
            yield from json.load(f)["rows"]


def interval(total, tenths):
    """総票数のとき、組の票数の下と上（整数だけの式）"""
    step, k = np.where(tenths >= 10000, 10, 1), 15 * np.asarray(total)[..., None]
    return np.where(tenths >= 99990, 1, k // (2 * (tenths + step)) + 1), k // (2 * tenths)


def solve(tenths, limit):
    """120組の全部に整数の票数がある総票数と、その対数の重み"""
    step = np.where(tenths >= 10000, 10, 1)
    o = tenths[np.argsort(np.where(tenths >= 99990, np.inf, step / tenths.astype(float) ** 2), kind="stable")]
    s = 10 if o[0] >= 10000 else 1
    q = np.arange(1, 15 * limit // (2 * o[0]) + 2)
    low, high = np.maximum(-(-2 * q * o[0] // 15), 3000), np.minimum(-(-2 * q * (o[0] + s) // 15) - 1, limit)
    size = np.maximum(high - low + 1, 0)
    T = np.unique(np.repeat(low - np.r_[0, size.cumsum()[:-1]], size) + np.arange(size.sum()))
    weight, mid, var = (np.zeros(len(T)) for _ in range(3))
    for x in o:
        a, b = (v[:, 0] for v in interval(T, np.array([x])))
        n = b - a + 1
        k = n > 0
        T, a, b, n, weight, mid, var = (v[k] for v in (T, a, b, n, weight, mid, var))
        width = 7.5 * T / x - (0 if x >= 99990 else 7.5 * T / (x + (10 if x >= 10000 else 1)))
        weight, mid, var = weight + np.log(n / width), mid + (a + b) / 2, var + (n * n - 1) / 12
    var += 1 / 12
    z2 = (T - mid) ** 2 / var
    k = z2 <= 50
    return T[k], (weight - z2 / 2 - np.log(var) / 2)[k]


def invert(job):
    """(レース, 回, 総票数, 重み)。最初の解の30倍と100万票の大きい方で止める。最大600万票"""
    race, window, text = job
    tenths = np.round(np.array(text.split(","), float) * 10).astype(np.int64)
    T, w = solve(tenths, 10**6)
    limit = min(30 * int(T[0]), 6 * 10**6) if len(T) else 6 * 10**6
    if limit > 10**6:
        T, w = solve(tenths, limit)
    if not len(T):
        return race, window, 0, 0.0
    hills = np.split(np.arange(len(T)), np.where(np.diff(T) > 1 + T[1:] / 2000)[0] + 1)  # T/2000 以内は同じ山
    top = np.array([T[h[w[h].argmax()]] for h in hills])
    mass = np.array([np.logaddexp.reduce(w[h]) for h in hills]) - np.log(top)
    best = mass.argmax()
    return race, window, int(top[best]), float(np.exp(mass[best] - np.logaddexp.reduce(mass)))


def growth(flow, before, keep):
    """普通の増え: 前の票数 × 1・2・3着の艇ごとの勢い（ポアソンの対数線形。keep=0 の組は合わせるのに使わない）"""
    X = np.concatenate([np.ones((120, 1))] + [np.eye(6)[v][:, 1:] for v in (FIRST, SECOND, THIRD)], 1)
    b = np.zeros((len(flow), 16))
    b[:, 0] = np.log(np.maximum((flow * keep).sum(1), 1e-9) / (before * keep).sum(1))
    for _ in range(25):
        m = np.exp(np.clip(np.log(before) + b @ X.T, -20, 20)) * keep
        info = np.einsum("rk,ka,kb->rab", m, X, X, optimize=True) + 1e-6 * np.eye(16)
        d = np.linalg.solve(info, ((flow * keep - m) @ X)[..., None])[..., 0]
        b += np.clip(d, -2, 2)
        if abs(d).max() < 1e-7:
            break
    return np.exp(np.log(before) + b @ X.T)


def gather(flow, before, times, votes=100):
    """普通より votes 票以上かつ times 倍以上多い組を外しながら、普通の増えを合わせ直す"""
    keep = np.ones_like(flow)
    for _ in range(3):
        usual = np.concatenate([growth(*(v[i : i + 1000] for v in (flow, before, keep))) for i in range(0, len(flow), 1000)])
        big = (flow - usual >= votes) & (flow >= times * usual)
        if (keep == ~big).all():
            break
        keep = 1.0 * ~big
    return usual, big, big & ~((big @ NEAR.astype(np.float32)) > 0)


def main():
    cache = f"{ROOT}/work/votes-inverse.json"
    snap = {(r["r"], int(r["w"])): r["o"] for r in rows("cmb") if r["o"].count(",") == 119 and all(float(v) > 0 for v in r["o"].split(","))}
    if not os.path.exists(cache):
        with multiprocessing.Pool(4) as pool:
            solved = pool.map(invert, [(*k, o) for k, o in snap.items()], chunksize=50)
        with open(cache, "w") as f:
            json.dump(solved, f)
    with open(cache) as f:
        found = {(r, w): (t, p) for r, w, t, p in json.load(f)}
    full = sorted(r for r in {k[0] for k in snap} if all((r, w) in snap for w in (-10, -5, 0)))
    ids = [r for r in full if all(found[r, w][1] >= 0.95 for w in (-10, -5, 0))]
    unsolved = [r for r in full if r not in set(ids)]
    total = np.array([[found[r, w][0] for w in (-10, -5, 0)] for r in ids])
    low, high = interval(total, np.array([[np.round(np.array(snap[r, w].split(","), float) * 10) for w in (-10, -5, 0)] for r in ids]).astype(np.int64))
    assert (np.diff(total, axis=1) >= 0).all() and (low[:, :2] <= high[:, 1:]).all(), "票数が減る組がある"
    votes, exact = (low + high) / 2, low == high
    out = dict(computed_at=datetime.datetime.now().astimezone().isoformat(timespec="seconds"), period=[ids[0][:10], ids[-1][:10]], races=len(full), solved=len(ids),
               note="時点は10・5・0分前の取得（締切の約562秒前・262秒前・38秒後）。yen は総票数×100円。round は増えが k票の倍数ちょうどの組、隣（±1〜5票）の平均、その差と95%の幅。ratio は 実際÷見込み と日の塊の95%、ratio_venue_day は会場の日の塊",
               unsolved=dict(races=len(unsolved), last_race=sum(r.endswith("-12") for r in unsolved), over_2m_votes_or_no_answer=sum(max(found[r, w][0] for w in (-10, -5, 0)) >= 2e6 or any(found[r, w][0] == 0 for w in (-10, -5, 0)) for r in unsolved), over_2m_votes_in_all=sum(found[r, 0][0] >= 2e6 or found[r, 0][0] == 0 for r in full)),
               yen_mean=(total.mean(0) * 100).round().tolist(), yen_median=(np.median(total, 0) * 100).tolist(), one_answer=exact.mean((0, 2)).round(3).tolist())
    flows = np.maximum(np.diff(votes, axis=1), 0)
    result = {}
    for x in rows("res"):  # 母数は combos.py と同じ外し方（60・30・15分前の欠けは外さない）
        boats, top = [s.split(":") for s in (x["e"] or "").split("|")], [x["a"], x["b"], x["c"]]
        if not (x["ic"] or x["nr"] or x["rf"] or not all(top) or len(set(top)) != 3 or len(boats) != 6 or any(b[2][0] == "t" for b in boats)):
            result[x["r"]] = COMBOS.index(tuple(int(t) - 1 for t in top))
    sec = {(r["r"], int(r["w"])): float(r["sc"]) for r in rows("sec")}
    use = np.array([r in result and all(abs(sec.get((r, w), 1e9) - s) <= 20 for w, s in SECONDS.items()) for r in ids])
    day_all = np.unique([r[:10] for r in ids], return_inverse=True)[1]
    races = [r for r, u in zip(ids, use) if u]
    won = np.array([result[r] for r in races])
    hit, paid = np.arange(120) == won[:, None], {r["r"]: float(r["p"] or 0) for r in rows("pay")}
    pay, first = np.array([paid.get(r, 0) for r in races]), np.array([r[:10] < "2026-11-15" for r in races])
    share = np.array([[1 / np.array(snap[r, w].split(","), float) for w in (-5, 0)] for r in races])
    share /= share.sum(2, keepdims=True)
    block = {k: np.unique([r[:c] for r in races], return_inverse=True)[1] for k, c in (("day", 10), ("venue_day", 13))}
    out["races_with_result"] = len(races)

    def ratio(a, b, by="day"):
        rng, size = np.random.default_rng(20270101), block[by].max() + 1
        x, y = (np.bincount(block[by], v, size) for v in (a, b))
        pick = [rng.integers(0, size, size) for _ in range(3000)]
        return [round(float(v), 2) for v in (a.sum() / b.sum(), *np.percentile([x[i].sum() / max(y[i].sum(), 1e-9) for i in pick], [2.5, 97.5]))]

    def expected(log):
        """人気と1着の艇番から、ほかの期の着で合わせた当たる率（combos.py と同じ）"""
        X, p = np.stack([log, log**2 / 10] + [np.broadcast_to(FIRST == b, log.shape) * 1.0 for b in range(1, 6)], 2), np.zeros(log.shape)
        soft = lambda e: (lambda q: q / q.sum(1, keepdims=True))(np.exp(e - e.max(1, keepdims=True)))
        for test in (first, ~first):
            A, y, b = X[~test], won[~test], np.r_[1.0, np.zeros(6)]
            for _ in range(25):
                q = soft(A @ b)
                mean = np.einsum("rk,rkc->rc", q, A)
                b += np.linalg.solve(np.einsum("rk,rkc,rkd->cd", q, A, A, optimize=True) - mean.T @ mean, (A[np.arange(len(y)), y] - mean).sum(0))
            p[test] = soft(X[test] @ b)
        return p

    for a, name in ((0, "10→5分前"), (1, "5→0分前")):
        one, f = exact[:, a] & exact[:, a + 1], np.round(flows[:, a]).astype(int)
        out[name] = dict(round={}, groups={})
        for k in (100, 500, 1000):
            z = (one & (f >= k // 2)) * 1  # 下限を k にすると隣の -5〜-1 が落ちる
            just, beside = z * (f % k == 0), z * ((f % k <= 5) | (f % k >= k - 5)) * (f % k != 0) / 10
            d = np.bincount(day_all, (just - beside).sum(1))
            wide = 1.96 * np.random.default_rng(1).choice(d, (2000, len(d))).sum(1).std()
            out[name]["round"][str(k)] = [int(just.sum()), round(float(beside.sum()), 1), round(float(d.sum())), round(float(wide))]
        flow, before, p = flows[use, a], np.maximum(votes[use, a], 0.5), expected(np.log(share[:, a]))

        def row(cell):
            h, e, n = (cell & hit).sum(1) * 1.0, (cell * p).sum(1), cell.sum(1) * 1.0
            return dict(combos=int(n.sum()), races=int((n > 0).sum()), hits=int(h.sum()), expected=round(float(e.sum()), 1), ratio=ratio(h, e), ratio_venue_day=ratio(h, e, "venue_day"),
                        halves=[round(float(h[s].sum() / max(e[s].sum(), 1e-9)), 2) for s in (first, ~first)], back=ratio(h * pay, n))

        g = out[name]["groups"]
        for times, least in ((1.25, 100), (1.25, 300), (1.5, 100), (2, 100), (3, 100)):
            usual, big, alone = gather(flow, before, times, least)
            g[f"1組だけ・{times}倍・{least}票"] = row(alone)
            if (times, least) == (1.25, 100):
                g["まわりも・1.25倍・100票"], g["普通より少ない・1/1.25倍・100票"] = row(big & ~alone), row((usual - flow >= 100) & (flow <= usual / 1.25))
    text = json.dumps(out, ensure_ascii=False, separators=(",", ":"))
    for key in ("note", "unsolved", "yen_mean", "10→5分前", "5→0分前", "groups", "まわりも・1.25倍・100票", "1組だけ・1.25倍・300票", "1組だけ・2倍・100票"):
        text = text.replace(f'"{key}":', f'\n"{key}":')
    with open(f"{ROOT}/votes.json", "w") as f:
        f.write(text + "\n")


if __name__ == "__main__":
    main()

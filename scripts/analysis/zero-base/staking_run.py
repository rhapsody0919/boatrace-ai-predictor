"""族6「賭け方と組み合わせ」の試験 S1・S3・S4・S5（手元の写しだけ。本番は読まない）。
計画は ~/.config/ryujin/private/ai-prediction/zero-base/staking/plan.md（回す前に書いた）。
S1: 探索 2019-04〜2023 の買い占めの回収（単勝・3連複・3連単）。確認の期は読まない。
S3〜S5: オッズの期 2026-09-16〜（記述だけ。判定にしない）。
  <venv>/bin/python scripts/analysis/zero-base/staking_run.py
"""
import json
import os

import numpy as np

D = os.path.expanduser("~/.config/ryujin/private/ai-prediction/stage1")
OUT = os.path.expanduser("~/.config/ryujin/private/ai-prediction/zero-base/staking")
RNG = np.random.default_rng(20261206)
PERM = [(a, b, c) for a in range(1, 7) for b in range(1, 7) for c in range(1, 7) if len({a, b, c}) == 3]
TRI = ["-".join(map(str, p)) for p in PERM]
TRIO = ["-".join(map(str, c)) for c in sorted({tuple(sorted(p)) for p in PERM})]


def boot(vals, blocks, num=None, den=None, n=1000):
    """ブロック bootstrap で sum(num)/sum(den) の [点, 95下, 95上, 99.6下, 99.6上]（den が None なら vals の平均）"""
    u, inv = np.unique(blocks, return_inverse=True)
    sn = np.bincount(inv, weights=vals if num is None else num)
    sd = np.bincount(inv, weights=np.ones(len(vals)) if den is None else den)
    k = len(u)
    res = np.empty(n)
    for i in range(n):
        ix = RNG.integers(0, k, k)
        res[i] = sn[ix].sum() / sd[ix].sum()
    pt = sn.sum() / sd.sum()
    q = np.quantile(res, [0.025, 0.975, 0.002, 0.998]) * 100
    return [round(pt * 100, 2), round(q[0], 2), round(q[1], 2), round(q[2], 2), round(q[3], 2)]


def fmt(r):
    return f"{r[0]:.1f} [{r[1]:.1f}, {r[2]:.1f}]"


def s1(log):
    races = json.load(open(f"{D}/races.json"))
    ex = [r for r in races if "2019-04-01" <= r["d"] <= "2023-12-31"]
    n0 = len(ex)
    bad_rf = sum(1 for r in ex if r["rf"])
    bad_dh = sum(1 for r in ex if r["dh"] and not r["rf"])
    ok = [r for r in ex if not r["rf"] and not r["dh"]]
    log(f"## S1 探索 2019-04〜2023 買い占め（全組を同額）\nR={n0}、返還あり除外 {bad_rf}、同着除外（返還なし）{bad_dh}")
    blocks = np.array([f"{r['d']}-{r['v']}" for r in ok])
    out = {}
    for name, key, k in [("単勝", "pw", 6), ("3連複", "p3f", 20), ("3連単", "p3", 120)]:
        m = np.array([r[key] is not None for r in ok])
        p = np.array([r[key] if r[key] is not None else 0 for r in ok], float)[m]
        b = blocks[m]
        r = boot(p, b, num=p, den=np.full(len(p), 100.0 * k))
        sd = (p / (100.0 * k)).std()
        out[name] = r
        log(f"{name}（{k}点）: N={m.sum()}（欠け {int((~m).sum())}）回収 {fmt(r)}  99.6%区間 [{r[3]}, {r[4]}]  1Rの回収のSD {sd:.2f}（1.0=100%）")
        # 100円元返しの割合（単勝の下限効果の見え方）
    for name, key in [("単勝", "pw")]:
        p = np.array([r[key] for r in ok if r[key] is not None], float)
        log(f"{name} 払戻 ≤100円（元返し）の割合 {np.mean(p <= 100) * 100:.2f}%  払戻の平均 {p.mean():.1f}円（6点なので回収 {p.mean() / 6:.1f}%）")
    # 年別
    for name, key, k in [("単勝", "pw", 6), ("3連複", "p3f", 20), ("3連単", "p3", 120)]:
        ys = {}
        for r in ok:
            if r[key] is not None:
                ys.setdefault(r["d"][:4], []).append(r[key])
        log(f"{name} 年別 " + " ".join(f"{y}:{np.mean(v) / k:.1f}" for y, v in sorted(ys.items())))
    sp = max(v[0] for v in out.values()) - min(v[0] for v in out.values())
    log(f"券種差（最大−最小）{sp:.1f}pt")
    # 合成の恒等式: 単勝:3連複:3連単 を同額の「資金」で混ぜた回収 = 重みつき平均
    w = np.array([1 / 3, 1 / 3, 1 / 3])
    mix_pt = sum(w[i] * list(out.values())[i][0] for i in range(3))
    log(f"合成（資金を3券種に3等分）の回収 = 重みつき平均 {mix_pt:.1f}（最良の1券種 {max(v[0] for v in out.values()):.1f} を越えない）")
    return out


def load_odds_period():
    main = {r["race_id"]: r for r in json.load(open(f"{D}/main-2025-12-03-2026-12-05.json"))}
    odds = json.load(open(f"{D}/odds-2026-09-16-2026-12-05.json"))
    rows = []
    for o in odds:
        r = main.get(o["race_id"])
        if not r or r["rf"] or r["dh"] or r["fo"] is None or len(r["fo"]) < 3 or None in r["fo"][:3]:
            continue
        if r["p3"] is None or r["p3f"] is None:
            continue
        rows.append((o, r))
    return rows


def vec(d, keys):
    if not d:
        return None
    norm = {k.replace("=", "-"): v for k, v in d.items()}
    try:
        v = np.array([float(norm[k]) for k in keys])
    except (KeyError, TypeError, ValueError):
        return None
    return v if np.all(v > 0) else None


def s345(log):
    rows = load_odds_period()
    log(f"\n## S3〜S5 オッズの期（記述のみ）2026-09-16〜2026-12-05 返還・同着除く 候補 {len(rows)}R")
    recs = []
    for o, r in rows:
        t5, r5 = vec(o.get("t5"), TRI), vec(o.get("r5"), TRIO)
        if t5 is None or r5 is None:
            continue
        w3 = TRI.index("-".join(map(str, r["fo"][:3])))
        wr = TRIO.index("-".join(map(str, sorted(r["fo"][:3]))))
        recs.append(dict(blk=f"{r['d']}-{r['v']}", t5=t5, r5=r5, w3=w3, wr=wr, p3=float(r["p3"]), p3f=float(r["p3f"])))
    n = len(recs)
    log(f"5分前の全組がそろう R = {n}")
    blk = np.array([x["blk"] for x in recs])
    # 払戻の照合: 当たりの組の5分前オッズ×100 との差の大きさ（参考）
    # S3: 買い占めの回収（race 単位 p/(100*点)）を 1/Σ(1/o) の5等分で
    for name, key, ok, pk, kk in [("3連単", "t5", "w3", "p3", 120), ("3連複", "r5", "wr", "p3f", 20)]:
        pay = np.array([x[pk] for x in recs])
        rate5 = np.array([1 / np.sum(1 / x[key]) for x in recs])  # 5分前のオッズで全組を買う時の回収の期待（市場の確率が正規化済みなら）
        qs = np.quantile(rate5, [0.2, 0.4, 0.6, 0.8])
        g = np.searchsorted(qs, rate5)
        log(f"[S3 {name}] 5分前の 1/Σ(1/o): 平均 {rate5.mean() * 100:.1f}% SD {rate5.std() * 100:.1f}pt 範囲 {rate5.min() * 100:.1f}〜{rate5.max() * 100:.1f}")
        for k in range(5):
            m = g == k
            r = boot(pay[m], blk[m], num=pay[m], den=np.full(m.sum(), 100.0 * kk))
            log(f"  等分{k + 1}（1/Σ 平均 {rate5[m].mean() * 100:.1f}%）N={m.sum()} 実現の回収 {fmt(r)}")
        # 傾き（回収の個票 on rate5）
        y = pay / (100.0 * kk)
        slope = np.polyfit(rate5, y, 1)[0]
        us, inv = np.unique(blk, return_inverse=True)
        sl = []
        for _ in range(500):
            ix = RNG.integers(0, len(us), len(us))
            wts = np.bincount(ix, minlength=len(us))[inv]
            xm = np.average(rate5, weights=wts)
            ym = np.average(y, weights=wts)
            sl.append(np.sum(wts * (rate5 - xm) * (y - ym)) / np.sum(wts * (rate5 - xm) ** 2))
        log(f"  傾き（回収 on 1/Σ）{slope:.2f} [{np.quantile(sl, .025):.2f}, {np.quantile(sl, .975):.2f}]（1=市場の言う通り、0=無関係）")

    # S4 賭け方の比較
    log("\n[S4] 市場の確率（5分前）の上位 k を固定し賭け方だけ変える（1Rの賭け金の合計は同じ=1と置く）")
    for name, key, wk, pk, ks in [("3連単", "t5", "w3", "p3", [1, 3, 8, 20]), ("3連複", "r5", "wr", "p3f", [1, 3, 6, 10])]:
        for k in ks:
            ret = {s: np.zeros(n) for s in ["平ら", "均等払戻", "1/o^2", "1/sqrt(o)"]}
            for i, x in enumerate(recs):
                o = x[key]
                top = np.argsort(o)[:k]
                ws = {"平ら": np.ones(k), "均等払戻": 1 / o[top], "1/o^2": 1 / o[top] ** 2, "1/sqrt(o)": 1 / np.sqrt(o[top])}
                # 均等払戻 = 賭けが倍率に反比例でなく、当たれば同額が戻る = 賭け ∝ 1/o
                for s, w in ws.items():
                    w = w / w.sum()
                    if x[wk] in top:
                        j = list(top).index(x[wk])
                        ret[s][i] = w[j] * x[pk] / 100.0
            base = ret["平ら"]
            line = f"{name} 上位{k}: "
            for s in ret:
                r = boot(ret[s], blk, num=ret[s], den=np.ones(n))
                d = ret[s] - base
                dd = boot(d, blk, num=d, den=np.ones(n)) if s != "平ら" else None
                line += f"{s} {fmt(r)}" + (f"（差 {dd[0] - 0:+.1f} [{dd[1]:+.1f},{dd[2]:+.1f}]）" if dd else "") + " | "
            log(line)
    # 恒等式の確認: 3連単上位8 の 均等払戻の回収 == Σ w_i r_i を順位ごとの回収から
    k = 8
    num_rank = np.zeros(k)
    cnt = 0
    for x in recs:
        o = x["t5"]
        top = np.argsort(o)[:k]
        j = np.where(top == x["w3"])[0]
        if len(j):
            num_rank[j[0]] += x["p3"] / 100.0
    r_rank = num_rank / n  # 順位 j の組に1円ずつ賭けた時の回収額/レース
    log(f"[恒等式] 3連単 上位8 の順位ごとの回収（1円ずつ）: " + " ".join(f"{v * 100:.0f}" for v in r_rank) + "（%）")
    # S5 階級
    log("\n[S5] 5分前オッズの階級ごとの買い占め（その階級の組を全部同額で買う）")
    edges = [0, 10, 20, 50, 100, 300, 1e9]
    for name, key, wk, pk in [("3連単", "t5", "w3", "p3"), ("3連複", "r5", "wr", "p3f")]:
        for a, b in zip(edges[:-1], edges[1:]):
            num = np.zeros(n)
            den = np.zeros(n)
            for i, x in enumerate(recs):
                m = (x[key] >= a) & (x[key] < b)
                den[i] = m.sum() * 100.0
                if m[x[wk]]:
                    num[i] = x[pk]
            if den.sum() == 0:
                continue
            r = boot(num, blk, num=num, den=den)
            log(f"{name} オッズ {a:g}〜{b:g} 倍: 組数/R {den.mean() / 100:.1f} 回収 {fmt(r)} 99.6%区間 [{r[3]}, {r[4]}]")


def main():
    os.makedirs(OUT, exist_ok=True)
    lines = []

    def log(s):
        print(s, flush=True)
        lines.append(s)

    s1(log)
    open(f"{OUT}/result_s1.txt", "w").write("\n".join(lines))
    s345(log)
    open(f"{OUT}/result_raw.txt", "w").write("\n".join(lines))


if __name__ == "__main__":
    main()

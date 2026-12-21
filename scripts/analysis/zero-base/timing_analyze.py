"""族3「時間の構造」の試験 T0〜T5（規則は ~/.config/ryujin/private/ai-prediction/zero-base/timing/plan.md が正）。
期は 2026-09-21〜2026-12-05 の記述だけ（判定にしない）。探索期・確認期は使わない。
  python timing_analyze.py [t0 t1 t2 t3 t4 t5 ...]   出力は標準出力（result.md へ写す）
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from timing_common import *  # noqa: E402,F401,F403


def t0(D):
    print("== T0 データの確かめ ==")
    print("対象:", D["meta"], f"（main の 2026-09-21 以降 {D['meta']['n_all']}R のうち同着・返還・払戻欠けを除いた {D['N']}R）")
    print(f"{'窓':>5s} {'行(単勝6艇そろう)':>16s} {'3連単120そろう':>14s} {'Σ1/O 3連単 平均±SD':>22s} {'Σ1/O 単勝 平均±SD':>20s} {'Σ1/O 2連単 平均±SD':>20s}")
    for w in WINS + ["final"]:
        if w == "final":
            Wm, Tm, ex = D["FW"], D["FT"], None
        else:
            Wm, Tm, ex = D["W"][w], D["T"][w], D["EXS"][w]
        a, b = okw(Wm), okt(Tm)
        st = (1 / Tm[b]).sum(axis=1)
        sw = (1 / Wm[a]).sum(axis=1)
        se = f"{np.nanmean(ex):.4f}±{np.nanstd(ex):.4f}" if ex is not None and np.isfinite(ex).any() else "-"
        print(f"{str(w):>5s} {a.sum():>16d} {b.sum():>14d} {st.mean():>14.4f}±{st.std():.4f} {sw.mean():>12.4f}±{sw.std():.4f} {se:>20s}")
    print("重複行（同じ race・窓で複数行、最新を採用）:", D["meta"]["dup"])
    print("参考: 控除25%なら Σ1/O = 1/0.75 = 1.3333")



def t1(D):
    print("== T1 情報の階段（勝者・当たりの組の log loss。小さいほど良い。窓と確定がそろうレースだけ）==")
    for name, fn, key, FM in (("単勝", ll_win, "W", D["FW"]), ("3連単", ll_tf, "T", D["FT"])):
        L = {w: fn(D[key][w], D["yw"] if name == "単勝" else D["yt"]) for w in WINS}
        L["final"] = fn(FM, D["yw"] if name == "単勝" else D["yt"])
        keys = [-60, -30, -15, -10, -5, "final"]
        bal = np.all([np.isfinite(L[k]) for k in keys], axis=0)
        print(f"-- {name}: そろうレース {bal.sum()}")
        for k in keys + [0]:
            v = L[k][bal] if k != 0 else L[0][bal & np.isfinite(L[0])]
            print(f"   {str(k):>6s} 平均 log loss {np.nanmean(v):.4f}  (レース間SD {np.nanstd(v):.3f})")
        for a, b in ((-60, -30), (-30, -15), (-15, -10), (-10, -5), (-30, -5), (-5, "final"), (-60, "final")):
            d = (L[a] - L[b])[bal]
            m, (lo, hi), n = diff_ci(d)
            print(f"   差 {a}→{b}: 改善 {m:+.4f} nat  95%CI[{lo:+.4f},{hi:+.4f}] n={n}")



def t2t3(D):
    print("== T2 動きを買う規則（-5窓までの動きで選び、確定の払戻で回収）／ T3 素朴（-5窓のオッズで払う）との差 ==")
    yw, yt, pw, p3, N = D["yw"], D["yt"], D["pw"], D["p3"], D["N"]
    # ---- 単勝
    W5, W30 = D["W"][-5], D["W"][-30]
    ok = okw(W5) & okw(W30)
    print(f"単勝: -30 と -5 の6艇がそろうレース {ok.sum()}")
    idx = np.where(ok)[0]
    p5, p30 = inv_norm(W5[idx]), inv_norm(W30[idx])
    m = np.log(p5) - np.log(p30)
    q10, q90 = np.percentile(m, [10, 90])
    t1_, t2_ = np.percentile(p5, [33.3, 66.7])
    print(f"   m=log p(-5)-log p(-30) の分布: 10%={q10:+.3f} 50%={np.median(m):+.3f} 90%={q90:+.3f}; p(-5)の3分位の境={t1_:.3f},{t2_:.3f}")
    y = yw[idx]
    hitmat = np.zeros((len(idx), 6), bool)
    hitmat[np.arange(len(idx)), y] = True
    pay = pw[idx]
    odds5 = W5[idx]
    strata = {"全体": np.ones_like(m, bool), "p低(大穴)": p5 <= t1_, "p中": (p5 > t1_) & (p5 <= t2_), "p高(本命側)": p5 > t2_}
    rules = {"R-W0 全艇": np.ones_like(m, bool), "R-W1 steam(上位10%)": m >= q90, "R-W2 drift(下位10%)": m <= q10}
    for sn, sm in strata.items():
        print(f"  [層: {sn}]")
        for rn, rm in rules.items():
            mask = rm & sm
            n = mask.sum(1).astype(float)
            hit = (mask & hitmat).sum(1)
            s = pay * hit
            s5 = (odds5[np.arange(len(idx)), y] * 100) * hit
            if n.sum() == 0:
                continue
            est, lo, hi = pair_ci(n, s5, s)
            print("   ", roi_row(rn, n, s, hit, f"| 素朴(-5)回収 {s5.sum() / (100 * n.sum()) * 100:6.2f}% 差(素朴-確定) {est:+.2f}pt[{lo:+.1f},{hi:+.1f}]"))
    # 確定の win_all との照合（pw と 確定オッズ×100）
    okf = okw(D["FW"])[idx]
    fo = D["FW"][idx][np.arange(len(idx)), y] * 100
    print(f"   照合: 確定の単勝オッズ×100 と 払戻pw の一致 {np.mean(np.abs(fo[okf] - pay[okf]) < 1) * 100:.1f}% ({okf.sum()}R)")
    # ---- 3連単
    T5, T30 = D["T"][-5], D["T"][-30]
    ok = okt(T5) & okt(T30)
    idx = np.where(ok)[0]
    print(f"3連単: -30 と -5 の120組がそろうレース {ok.sum()}")
    p5, p30 = inv_norm(T5[idx]), inv_norm(T30[idx])
    elig = p5 >= 0.002
    m = np.log(p5) - np.log(p30)
    q10, q90 = np.percentile(m[elig], [10, 90])
    a, b = np.percentile(p5[elig], [33.3, 66.7])
    print(f"   適格（p(-5)≥0.2%）の組 {elig.mean() * 100:.1f}%/レース平均 {elig.sum(1).mean():.1f}組。m の 10%={q10:+.3f} 90%={q90:+.3f}; p(-5)の3分位の境={a:.4f},{b:.4f}")
    y = yt[idx]
    hitmat = np.zeros((len(idx), 120), bool)
    hitmat[np.arange(len(idx)), y] = True
    pay = p3[idx]
    odds5 = T5[idx]
    strata = {"全体": elig, "p低": elig & (p5 <= a), "p中": elig & (p5 > a) & (p5 <= b), "p高": elig & (p5 > b)}
    for sn, base in strata.items():
        print(f"  [層: {sn}]")
        for rn, rm in {"R-T0 全適格": np.ones_like(m, bool), "R-T1 steam(上位10%)": m >= q90, "R-T2 drift(下位10%)": m <= q10}.items():
            mask = rm & base
            n = mask.sum(1).astype(float)
            hit = (mask & hitmat).sum(1)
            s = pay * hit
            s5 = (odds5[np.arange(len(idx)), y] * 100) * hit
            est, lo, hi = pair_ci(n, s5, s)
            print("   ", roi_row(rn, n, s, hit, f"| 素朴(-5)回収 {s5.sum() / (100 * n.sum()) * 100:6.2f}% 差(素朴-確定) {est:+.2f}pt[{lo:+.1f},{hi:+.1f}]"))
    okf = okt(D["FT"])[idx]
    fo = D["FT"][idx][np.arange(len(idx)), y] * 100
    print(f"   照合: 確定の3連単オッズ×100 と 払戻p3 の一致 {np.mean(np.abs(fo[okf] - pay[okf]) < 1) * 100:.1f}% ({okf.sum()}R)")



def t4(D):
    print("== T4 動きの自己相関（単勝の艇ごと、レース内で中心化）: Δ2(-5→確定) を Δ1(-30→-5) に回帰 ==")
    ok = okw(D["W"][-5]) & okw(D["W"][-30]) & okw(D["FW"])
    idx = np.where(ok)[0]
    p30, p5, pf = inv_norm(D["W"][-30][idx]), inv_norm(D["W"][-5][idx]), inv_norm(D["FW"][idx])
    d1 = np.log(p5) - np.log(p30)
    d2 = np.log(pf) - np.log(p5)
    d1 -= d1.mean(1, keepdims=True)
    d2 -= d2.mean(1, keepdims=True)
    num, den = (d1 * d2).sum(1), (d1 * d1).sum(1)
    n = len(idx)
    est = num.sum() / den.sum()
    bs = np.array([(lambda i: num[i].sum() / den[i].sum())(rng.integers(0, n, n)) for _ in range(NB)])
    print(f"   n={n}R  傾き {est:+.4f}  95%CI[{np.percentile(bs, 2.5):+.4f},{np.percentile(bs, 97.5):+.4f}]  (Δ1のSD={np.sqrt((d1**2).mean()):.3f}, Δ2のSD={np.sqrt((d2**2).mean()):.3f})")
    # 当たり側の確定への動き: 勝者の Δ2 の平均（勝者の確率は -5→確定で上がるか）
    yw = D["yw"][idx]
    w2 = d2[np.arange(n), yw]
    print(f"   勝者の log p の変化 -5→確定: 平均 {w2.mean():+.4f} (SE {w2.std() / np.sqrt(n):.4f})  ※0より大きければ遅い票は勝者を選んでいる")
    w1 = d1[np.arange(n), yw]
    print(f"   勝者の log p の変化 -30→-5: 平均 {w1.mean():+.4f} (SE {w1.std() / np.sqrt(n):.4f})")



def t5(D):
    print("== T5 賭けの影響 ==")
    FT = D["FT"]
    ok = okt(FT)
    idx = np.where(ok)[0]
    got, pools = 0, []
    nlist = []
    for k in idx:
        n, C = lattice(FT[k])
        if n is not None:
            got += 1
            pools.append(100.0 * C / 0.75)
            nlist.append(n)
    pools = np.array(pools)
    print(f"   格子で票数が決まったレース {got}/{len(idx)} ({got / max(len(idx), 1) * 100:.1f}%)（推測の方法。検証用の売上の実値が無く、未検証）")
    if got:
        nl = np.array(nlist)
        print(f"   最大オッズの組の票数 n: 中央値 {np.median(nl):.0f}, 分布 10/50/90% = {np.percentile(nl, [10, 50, 90])}")
        print(f"   3連単プール S（円）推定: 10/25/50/75/90% = {np.percentile(pools, [10, 25, 50, 75, 90]).round(0)}")
        # 同じ手続きの偽陽性の見積もり: 各組のオッズをシャッフルでなく一様に±5%ゆらして格子を壊す
        fp, tot = 0, 0
        for k in idx[:300]:
            o = FT[k] * rng.uniform(0.97, 1.03, 120)
            n, C = lattice(o)
            tot += 1
            fp += n is not None
        print(f"   対照（オッズを±3%ゆらして格子を壊す）で「決まった」割合 {fp / tot * 100:.1f}%（0に近いほど偽陽性が少ない）")
        ids = np.array(D["ids"])[idx]
        # 会場・レース番号での違い（決まったレースだけ）
        v = np.array([int(r.split("-")[3]) for r in ids])
        rn = np.array([int(r.split("-")[4]) for r in ids])
        res = np.array([lattice(FT[k])[0] is not None for k in idx])
        pl = np.full(len(idx), np.nan)
        for j, k in enumerate(idx):
            if res[j]:
                pl[j] = 100.0 * lattice(FT[k])[1] / 0.75
        print("   レース番号別の S の中央値（円）:", {r: int(np.nanmedian(pl[rn == r])) for r in range(1, 13) if np.isfinite(pl[rn == r]).any()})
        # 窓ごとのプールの推定（最大400レース）: 時間とともに増えるか（格子が本物なら単調に増える）と、-5窓以降に入る票の割合
        samp = [k for j, k in enumerate(idx) if res[j]][:400]
        prof = {w: [] for w in WINS}
        rows_ok = []
        for k in samp:
            row = {}
            for w in WINS:
                if okt(D["T"][w][k:k + 1])[0]:
                    n, C = lattice(D["T"][w][k])
                    row[w] = 100.0 * C / 0.75 if n else np.nan
                else:
                    row[w] = np.nan
            row["final"] = 100.0 * lattice(FT[k])[1] / 0.75
            rows_ok.append(row)
        keys = [-60, -30, -15, -10, -5, "final"]
        M = np.array([[r[k] for k in keys] for r in rows_ok])
        print(f"   プールの窓別の推定（格子が決まったレース {np.isfinite(M).all(1).sum()}/{len(samp)} で全窓決まる）中央値:", {str(k): int(np.nanmedian(M[:, i])) for i, k in enumerate(keys)})
        full = np.isfinite(M).all(1)
        if full.sum():
            Mf = M[full]
            mono = np.mean(np.all(np.diff(Mf, axis=1) >= -1, axis=1))
            print(f"   全窓が決まった {full.sum()}R のうち、プールが時間とともに増えた（単調）割合 {mono * 100:.1f}%  （格子が偽なら偏った割合にならない。実現）")
            share5 = 1 - Mf[:, 4] / Mf[:, 5]
            share30 = 1 - Mf[:, 1] / Mf[:, 5]
            print(f"   -5窓より後に入る票の割合（推定）: 中央値 {np.median(share5) * 100:.1f}% (25-75%: {np.percentile(share5, [25, 75]).round(3)}); -30窓より後: 中央値 {np.median(share30) * 100:.1f}%")
        # 影響
        print("   -- 自分の賭け b（円）で倍率が下がる割合。組の確定オッズ O を 10 / 50 / 200 倍とした値（推定 S の分位ごと）")
        for qname, S in zip(("S10%", "S50%", "S90%"), np.percentile(pools, [10, 50, 90])):
            line = []
            for b in (100, 1000, 10000):
                row = []
                for O in (10, 50, 200):
                    f_ = (1 + b / S) / (1 + b * O / (0.75 * S))
                    row.append(f"O{O}:{(f_ - 1) * 100:+.1f}%")
                line.append(f"b={b}: " + " ".join(row))
            print(f"   {qname}={S:,.0f}円  " + " | ".join(line))
        # 影響が1%以内の最大 b（O=50 の組、S の分位ごと）
        for O in (10, 50, 200):
            out = []
            for qn, S in zip((10, 50, 90), np.percentile(pools, [10, 50, 90])):
                # f(b) = (1+b/S)/(1+bO/(0.75S)) = 0.99 を b について解く
                # 1 + b/S = 0.99 + 0.99 b O/(0.75 S) → 0.01 = b(0.99 O/0.75 - 1)/S
                bmax = 0.01 * S / (0.99 * O / 0.75 - 1)
                out.append(f"S{qn}%:{bmax:,.0f}円")
            print(f"   O={O} の組で倍率低下が1%以内の最大の賭け: " + " ".join(out))
    print("   -- 仮定の表（実値は未検証）: 3連単プール S ∈ {0.3,1,3} 百万円、単勝プール ∈ {0.05,0.15,0.5} 百万円")
    for name, Ss, Os in (("3連単", (3e5, 1e6, 3e6), (10, 50, 200)), ("単勝", (5e4, 1.5e5, 5e5), (2, 5, 20))):
        for S in Ss:
            line = []
            for b in (100, 1000, 10000):
                row = [f"O{O}:{((1 + b / S) / (1 + b * O / (0.75 * S)) - 1) * 100:+.1f}%" for O in Os]
                line.append(f"b={b}: " + " ".join(row))
            print(f"   {name} S={S:,.0f}  " + " | ".join(line))



def t2b(D):
    print("== 追加（計画外・事後に足した。多重の数に加える）: 単勝の窓のオッズが疎（6艇そろうレースが少ない）ので、3連単から作った1着の周辺確率で動きを測り、単勝を買う ==")
    yw, pw, N = D["yw"], D["pw"], D["N"]
    ok = okt(D["T"][-5]) & okt(D["T"][-30])
    idx = np.where(ok)[0]
    p5, p30 = marg(D["T"][-5][idx]), marg(D["T"][-30][idx])
    m = np.log(p5) - np.log(p30)
    q10, q90 = np.percentile(m, [10, 90])
    print(f"   レース {len(idx)}  m の10%={q10:+.3f} 90%={q90:+.3f}")
    y = yw[idx]
    hitmat = np.zeros((len(idx), 6), bool)
    hitmat[np.arange(len(idx)), y] = True
    pay = pw[idx]
    # 素朴: 単勝の -5 窓のオッズが使える艇だけ（なければ 3連単の周辺から 0.75/p で代用はしない）。確定の払戻と、周辺確率から逆算した公平オッズの差は見ない
    for rn, rm in {"R-W0' 全艇": np.ones_like(m, bool), "R-W1' steam(上位10%)": m >= q90, "R-W2' drift(下位10%)": m <= q10}.items():
        n = rm.sum(1).astype(float)
        hit = (rm & hitmat).sum(1)
        s_ = pay * hit
        print("   ", roi_row(rn, n, s_, hit))
    # 層別: 周辺確率の3分位
    a, b = np.percentile(p5, [33.3, 66.7])
    for sn, sm in {"p低": p5 <= a, "p中": (p5 > a) & (p5 <= b), "p高": p5 > b}.items():
        for rn, rm in {"全艇": np.ones_like(m, bool), "steam": m >= q90, "drift": m <= q10}.items():
            mask = rm & sm
            n = mask.sum(1).astype(float)
            if n.sum() < 50:
                continue
            hit = (mask & hitmat).sum(1)
            print(f"    [層 {sn}]", roi_row(rn, n, pay * hit, hit))



def t4b(D):
    print("== 追加（計画外）T4': 3連単から作った1着の周辺確率で、動きの自己相関と勝者の動き ==")
    ok = okt(D["T"][-5]) & okt(D["T"][-30]) & okt(D["FT"])
    idx = np.where(ok)[0]
    p30, p5, pf = marg(D["T"][-30][idx]), marg(D["T"][-5][idx]), marg(D["FT"][idx])
    d1 = np.log(p5) - np.log(p30)
    d2 = np.log(pf) - np.log(p5)
    d1 -= d1.mean(1, keepdims=True)
    d2 -= d2.mean(1, keepdims=True)
    num, den = (d1 * d2).sum(1), (d1 * d1).sum(1)
    n = len(idx)
    est = num.sum() / den.sum()
    bs = np.array([(lambda i: num[i].sum() / den[i].sum())(rng.integers(0, n, n)) for _ in range(NB)])
    print(f"   n={n}R  傾き {est:+.4f}  95%CI[{np.percentile(bs, 2.5):+.4f},{np.percentile(bs, 97.5):+.4f}]  (Δ1のSD={np.sqrt((d1**2).mean()):.3f}, Δ2のSD={np.sqrt((d2**2).mean()):.3f})")
    yw = D["yw"][idx]
    w2 = d2[np.arange(n), yw]
    w1 = d1[np.arange(n), yw]
    print(f"   勝者の log p の変化 -5→確定: 平均 {w2.mean():+.4f} (SE {w2.std() / np.sqrt(n):.4f}) / -30→-5: {w1.mean():+.4f} (SE {w1.std() / np.sqrt(n):.4f})")
    # 勝者に限らず「動きの向き」と結果: Δ2>0 の艇（-5より後に買われた艇）の勝率と、確定の周辺確率との差
    hit = np.zeros((n, 6), bool)
    hit[np.arange(n), yw] = True
    for lab, mask in (("-5→確定で上がった艇", d2 > 0), ("-5→確定で下がった艇", d2 < 0)):
        print(f"   {lab}: 勝率 {hit[mask].mean() * 100:.2f}%  確定の周辺確率の平均 {pf[mask].mean() * 100:.2f}%  -5の周辺確率の平均 {p5[mask].mean() * 100:.2f}%")



if __name__ == "__main__":
    D = build()
    todo = sys.argv[1:] or ["t0", "t1", "t2", "t4", "t5"]
    for t in todo:
        {"t0": t0, "t1": t1, "t2": t2t3, "t4": t4, "t5": t5, "t2b": t2b, "t4b": t4b}[t](D)
        sys.stdout.flush()


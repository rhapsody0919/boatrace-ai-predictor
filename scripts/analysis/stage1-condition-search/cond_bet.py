"""C1 で買い方を最適化して回収を確かめる（賭け方の事前登録 betting-prereg.md の段1、C1 の追記と審査の反映。依頼: オーナー 12/9）。

主（オッズあり、2026-09-16〜12-05）: 前半で混ぜ p ∝ Q^a × T^b（T は C1 の120組）を当て、固定の買い方（3連単、p×5分前のオッズ>1、排他な組の Kelly 1/4、元手1万円、100円の切り捨て）を
後半で1回だけ測る（暫定の記述。主の根拠は前向き）。前半は期待値の較正の診断と検出力の表、他の候補は後半に記述で並べる。
副（オッズなし）: C1 の120組の最大の確率の5分位の帯ごとに、確認の期で買い方を選び、本体の期で1回だけ測る（記述）。
  PY=~/.config/ryujin/private/ai-prediction/stage1/venv/bin/python
  $PY scripts/analysis/stage1-condition-search/cond_bet.py front    # 前半: a・b・診断・検出力の表・M2 との重なり（fixed.json を書く）
  $PY scripts/analysis/stage1-condition-search/cond_bet.py back     # 後半を1回だけ（bet-back.MEASURED で2回目を止める）
  $PY scripts/analysis/stage1-condition-search/cond_bet.py side     # 副
  $PY scripts/analysis/stage1-condition-search/cond_bet.py forward <odds.json> <races.json> <feat.pkl> <preds.pkl>  # 前向き（固定の値で）
払戻は結果の払戻（p3・p3f・pw）。返還の艇を含む組と不成立のレースは賭け金を返す。同着は外して件数を書く。出力: stage1/cond/bet-*.txt
"""
import itertools
import json
import os
import sys

import numpy as np
import pandas as pd
from scipy.optimize import minimize

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import cond_model as cm  # noqa: E402
from evaluate_blend import nll, pool  # noqa: E402
from evaluate_odds import TRI, TRIO, odds_vec  # noqa: E402
from train_eval import PERMS  # noqa: E402

say, mj = cm.say, cm.mj
S1 = os.path.expanduser("~/.config/ryujin/private/ai-prediction/stage1")
TRIOS = list(itertools.combinations(range(6), 3))
TRIO_OF = np.array([TRIOS.index(tuple(sorted(p))) for p in PERMS])
ODDS_A, ODDS_B, CUT = "2026-09-16", "2026-12-05", "2026-10-29"  # 段0と同じ分け目（前半 09-21〜10-28・後半 10-29〜12-05）
BANK, KELLY_C = 1000000.0, 0.25  # 1万円では 100円の切り捨てで前半に4Rしか買わなかったので、開く前に100万円へ（回収の値は見ていない段で決めた）
BACK_MARK = f"{cm.OUT}/bet-back.MEASURED"


# ---------------------------------------------------------------- 材料
def joint_c1(ids, feat_files, pred_files, cache=None):
    """出走表で6艇そろい（事前）のレースの C1 と M2＋HS の120組。cache の npz があれば読む"""
    if cache and os.path.exists(cache):
        z = np.load(cache, allow_pickle=True)
        keep = np.isin(z["ids"], ids)
        return z["ids"][keep], z["c1"][keep], z["hs"][keep], z["P"][keep]
    feat = pd.concat([pd.read_pickle(f) for f in feat_files])
    feat = feat[feat["race_id"].isin(set(ids))]
    feat = feat[feat.groupby("race_id")["boat"].transform("size") == 6].sort_values(["race_id", "boat"], kind="stable")
    fid = feat["race_id"].to_numpy()[::6]
    X = feat[cm.COLS].to_numpy(float).reshape(-1, 6, len(cm.COLS))
    preds = pd.concat([pd.read_pickle(f)[["race_id", "boat", "p_M"]] for f in pred_files])
    piv = preds.pivot(index="race_id", columns="boat", values="p_M").reindex(index=fid, columns=range(1, 7))
    keep = ~piv.isna().any(axis=1).to_numpy()
    P = piv.to_numpy()[keep]
    s = dict(X=X[keep], P=P / P.sum(1, keepdims=True))
    c1 = cm.Cond.load(f"{cm.OUT}/model", True).full(s)[0]
    out = (fid[keep], c1, mj.joint_i(s["P"]), s["P"])
    if cache:
        np.savez(cache, ids=out[0], c1=out[1], hs=out[2], P=out[3])
    return out


def payouts(r):
    """結果からの払戻の行列（100円あたり）: 3連単 (R,120)・3連複 (R,20)・単勝 (R,6)。返還の艇を含む組と不成立は 100。同着の印"""
    n = len(r)
    T3, F3, W1 = np.zeros((n, 120)), np.zeros((n, 20)), np.zeros((n, 6))
    win = np.full(n, -1)
    dh = r["dh"].fillna(False).astype(bool).to_numpy()
    void = np.zeros(n, bool)
    for i, (fo, rf, p3, p3f, pw) in enumerate(zip(r["fo"], r["rf"], r["p3"], r["p3f"], r.get("pw", pd.Series([np.nan] * n)))):
        ref = set(rf or [])
        if not (isinstance(fo, list) and len(fo) >= 3 and all(x is not None for x in fo[:3])):
            T3[i], F3[i], W1[i] = 100, 100, 100  # 不成立は全額返還
            void[i] = True
            continue
        w = TRI.index("-".join(map(str, fo[:3])))
        win[i] = w
        T3[i, w] = p3 if p3 == p3 else np.nan
        F3[i, TRIO_OF[w]] = p3f if p3f == p3f else np.nan
        W1[i, fo[0] - 1] = pw if pw == pw else np.nan
        for b in ref:
            T3[i, (PERMS == b - 1).any(1)] = 100
            F3[i, [k for k, t in enumerate(TRIOS) if b - 1 in t]] = 100
            W1[i, b - 1] = 100
    return T3, F3, W1, dh, void, win


def trio_sum(T):
    out = np.zeros((len(T), 20))
    np.add.at(out, (np.repeat(np.arange(len(T)), 120), np.tile(TRIO_OF, len(T))), T.ravel())
    return out


def odds_period():
    races = pd.DataFrame(json.load(open(f"{S1}/main-2025-12-03-2026-12-05.json"))).set_index("race_id")
    odds = pd.DataFrame(json.load(open(f"{S1}/odds-{ODDS_A}-{ODDS_B}.json"))).set_index("race_id")
    df = odds[["t5", "r5"]].join(races, how="inner")  # 締切時のオッズ（tf・rf）は使わない。rf は結果の返還の艇
    O5 = np.stack([odds_vec(x, TRI, "-") for x in df["t5"]])
    R5 = np.stack([odds_vec(x, TRIO, "=") for x in df["r5"]])
    ok = ~np.isnan(O5).any(1)
    df, O5, R5 = df[ok], O5[ok], R5[ok]
    ids, c1, hs, _ = joint_c1(df.index.to_numpy(), [f"{cm.OUT}/feat.pkl"], [f"{cm.M2DIR}/more-preds-main.pkl"], f"{cm.OUT}/joint-odds.npz")
    pos = {r: i for i, r in enumerate(df.index)}
    sel = np.array([pos[r] for r in ids])
    df, O5, R5 = df.iloc[sel], O5[sel], R5[sel]
    T3, F3, _, dh, void, win = payouts(df)
    d = df["d"].astype(str).to_numpy()
    blocks = np.array([f"{a}-{v}" for a, v in zip(d, df["v"])])
    return dict(ids=ids, d=d, blocks=blocks, O5=O5, R5=R5, c1=c1, hs=hs, T3=T3, F3=F3, dh=dh, void=void, win=win)


def fit_ab(o, T, m):
    Q = 1 / o["O5"]
    LQ, LT = np.log(Q / Q.sum(1, keepdims=True)), np.log(T + 1e-12)
    w = m & ~o["void"] & ~o["dh"]
    win = o["win"][w]
    r = minimize(lambda x: nll(x, LQ[w], LT[w], win), [1.0, 0.0], method="Nelder-Mead")
    return tuple(r.x), LQ, LT


# ---------------------------------------------------------------- 買い方
def kelly_excl(p, O, c):
    """互いに排他な組の Kelly（Smoczyński–Tomkins）。返り値は元手に対する比の配列（買わない組は0）"""
    f = np.zeros(len(p))
    order = np.argsort(-(p * O))
    R, B, S = 1.0, 1.0, []
    for k in order:
        if p[k] * O[k] <= 1 or B - 1 / O[k] <= 0:
            break
        if p[k] * O[k] > R / B:
            S.append(k)
            R -= p[k]
            B -= 1 / O[k]
        else:
            break
    if S:
        thr = R / B
        f[S] = np.maximum(p[S] - thr / O[S], 0)
    return c * f


def stakes_of(rule, p, O):
    """(R,K) の賭け金。rule: ("eq", θ) 均等払戻・("kelly", c)・("topk", k)"""
    kind, x = rule
    ev = p * O
    st = np.zeros_like(p)
    for i in range(len(p)):
        if kind == "eq":
            sel = np.where(ev[i] > x)[0]
            if len(sel):
                w = 1 / O[i, sel]
                s = 100 * len(sel) * w / w.sum()
                st[i, sel] = np.maximum(100, np.round(s / 100) * 100)  # 最小100円・100円単位の四捨五入
        elif kind == "kelly":
            st[i] = np.floor(kelly_excl(p[i], O[i], x) * BANK / 100) * 100  # 100円未満は買わない（切り捨て）
        else:
            sel = [k for k in np.argsort(-ev[i])[:x] if ev[i, k] > 1]
            st[i, sel] = 100
    return st


def roi_stats(st, pay, blocks, m, label, verdict=False):
    """pay は100円あたりの払戻。賭け金 st（円）。m で使うレース"""
    S = st[m]
    P = (S / 100) * pay[m]
    race_st, race_py = S.sum(1), np.nan_to_num(P).sum(1)
    b = race_st > 0
    if not b.any():
        say(f"  {label}: 買うレースなし")
        return
    bl = blocks[m][b]
    rs, rp = race_st[b], race_py[b]
    roi = rp.sum() / rs.sum()
    ub, inv = np.unique(bl, return_inverse=True)
    v, s = np.bincount(inv, rp, len(ub)), np.bincount(inv, rs, len(ub))
    rng = np.random.default_rng(0)
    idx = rng.integers(0, len(ub), (2000, len(ub)))
    lo, hi = np.percentile(v[idx].sum(1) / s[idx].sum(1), [2.5, 97.5])
    hitpay = np.where(np.nan_to_num(pay[m][b]) > 100, (S[b] / 100) * np.nan_to_num(pay[m][b]), 0).sum(1)
    hits = int((hitpay > 0).sum())
    top = hitpay.max()
    ex = (rp.sum() - top) / rs.sum()
    jk = np.array([(v.sum() - v[k]) / (s.sum() - s[k]) for k in range(len(ub))])
    jse = np.sqrt((len(ub) - 1) / len(ub) * ((jk - jk.mean()) ** 2).sum())
    line = (f"  {label}: {int(b.sum())}R・{int((S[b] > 0).sum())}点・賭け {rs.sum() / 1e4:.1f}万円  的中 {hits}R  回収 {roi * 100:.1f}%［{lo * 100:.1f}, {hi * 100:.1f}］"
            f"（jackknife ±{1.96 * jse * 100:.1f}）  最大の1本 {top / max(rp.sum(), 1) * 100:.0f}%・除くと {ex * 100:.1f}%")
    if verdict:
        word = "判定不能（当たり30本未満）" if hits < 30 else ("勝てる候補" if lo > 1 else ("勝てない側" if hi < 1 else "判定不能"))
        line += f" → {word}"
    say(line)
    return dict(roi=roi, lo=lo, hi=hi, n=int(b.sum()), hits=hits, per_race=rp / rs)


def candidates():
    eq = [("eq", t) for t in (1.0, 1.1, 1.2, 1.3, 1.5, 2.0)]
    return eq + [("kelly", 0.25), ("kelly", 0.125)] + [("topk", k) for k in (1, 3, 5)]


# ---------------------------------------------------------------- 主: 前半
def front():
    o = odds_period()
    fr = o["d"] < CUT
    dh_fr = o["dh"] & fr
    say(f"== 主の前半 {o['d'][fr].min()}〜{o['d'][fr].max()} {int(fr.sum())}R（6艇そろい・5分前の3連単オッズあり。同着 {int(dh_fr.sum())}R は外す・不成立 {int((o['void'] & fr).sum())}R は返還）")
    m = fr & ~o["dh"]
    res = {}
    for lab in ("C1", "M2+HS"):
        T = o["c1"] if lab == "C1" else o["hs"]
        ab, LQ, LT = fit_ab(o, T, fr)
        res[lab] = (ab, pool(ab, LQ, LT))
        say(f"  {lab} の混ぜ a={ab[0]:.3f} b={ab[1]:.3f}")
    ab, p = res["C1"]
    json.dump(dict(a=ab[0], b=ab[1], rule="3連単・p×O5>1・排他 Kelly 1/4・元手100万円・100円切り捨て", fitted=f"{o['d'][fr].min()}〜{o['d'][fr].max()}"),
              open(f"{cm.OUT}/bet-fixed.json", "w"), ensure_ascii=False, indent=1)
    ev = p * o["O5"]
    ev2 = res["M2+HS"][1] * o["O5"]
    a1, a2 = (ev[m] > 1), (ev2[m] > 1)
    say(f"  期待値>1 の組: C1 {int(a1.sum())}組（{a1.any(1).mean() * 100:.1f}%のレース）・M2+HS {int(a2.sum())}組（{a2.any(1).mean() * 100:.1f}%）・重なり {int((a1 & a2).sum())}組"
        f"（C1 の組の {(a1 & a2).sum() / max(a1.sum(), 1) * 100:.0f}%）")
    say("\n-- 期待値の較正の診断（前半、3連単の全組を各100円とみなす）")
    edges = [0, 0.8, 1.0, 1.1, 1.3, np.inf]
    pay = o["T3"][m]
    for lo, hi in zip(edges[:-1], edges[1:]):
        c = (ev[m] >= lo) & (ev[m] < hi)
        win = np.nan_to_num(pay) > 100
        drift = (np.nan_to_num(pay) / (100 * o["O5"][m]))[c & win]
        say(f"  p×O5 {lo:.1f}〜{hi:.1f}: {int(c.sum())}組  予測の期待値 {ev[m][c].mean():.3f}  実際 {np.nan_to_num(pay[c]).sum() / (100 * c.sum()):.3f}"
            f"  当たり {int((c & win).sum())}本  当たりの組の 払戻/5分前のオッズ 中央 {np.median(drift) if len(drift) else np.nan:.3f}")
    say("\n-- 固定の買い方（前半、選びには使わない）と検出力の表")
    st = stakes_of(("kelly", KELLY_C), p, o["O5"])
    r = roi_stats(st, o["T3"], o["blocks"], m, "固定 3連単・排他 Kelly 1/4")
    if r:
        sd = r["per_race"].std()
        say(f"  1レースあたりの回収の標準偏差 {sd:.2f}（前半、{r['n']}R）。下端>100% を50%で出すのに要る買ったレースの数（概算）:")
        say("    " + "・".join(f"真の回収 {int(t * 100)}% → {int((1.96 * sd / (t - 1)) ** 2):,}R" for t in (1.05, 1.10, 1.20, 1.50)))
        say(f"    前半の買ったレースの割合 {r['n'] / m.sum() * 100:.2f}% → 後半の見込み 約{int(r['n'] / m.sum() * ((~fr) & ~o['dh']).sum())}R")
    open(f"{cm.OUT}/bet-front.txt", "w").write("\n".join(mj.LOG) + "\n")


# ---------------------------------------------------------------- 主: 後半（1回）
def back():
    if os.path.exists(BACK_MARK):
        sys.exit(f"測り済み（{BACK_MARK}）。2回目は回さない")
    prereg = open(os.path.expanduser("~/.config/ryujin/private/ai-prediction/2026-12-09/betting-prereg.md")).read()
    assert "検出力の表（前半" in prereg and "固定の値（前半の結果" in prereg, "前半の検出力の表と固定の値を事前登録に書いてから開く"
    fx = json.load(open(f"{cm.OUT}/bet-fixed.json"))
    open(BACK_MARK, "w").write("measured\n")
    o = odds_period()
    bk = (o["d"] >= CUT)
    m = bk & ~o["dh"]
    Q = 1 / o["O5"]
    p = pool((fx["a"], fx["b"]), np.log(Q / Q.sum(1, keepdims=True)), np.log(o["c1"] + 1e-12))
    say(f"== 主の後半 {o['d'][bk].min()}〜{o['d'][bk].max()} {int(bk.sum())}R（同着 {int((o['dh'] & bk).sum())}R は外す・不成立 {int((o['void'] & bk).sum())}R は返還）。a={fx['a']:.3f} b={fx['b']:.3f}（前半で固定）")
    say("  判定の言葉: 下端>100% 勝てる候補／上端<100% 勝てない側／どちらでもない・当たり30本未満は判定不能。後半は暫定（主の根拠は前向き）")
    roi_stats(stakes_of(("kelly", KELLY_C), p, o["O5"]), o["T3"], o["blocks"], m, "固定 3連単・排他 Kelly 1/4", verdict=True)
    say("\n-- 他の候補（記述。多重の補正なし、判定に使わない）")
    pf = trio_sum(p)
    for tag, prob, O, pay in (("3連単", p, o["O5"], o["T3"]), ("3連複", pf, o["R5"], o["F3"])):
        Ofill = np.where(np.isnan(O), 0.0, O)
        for rule in candidates():
            if tag == "3連単" and rule == ("kelly", KELLY_C):
                continue
            roi_stats(stakes_of(rule, prob, Ofill), pay, o["blocks"], m, f"{tag} {rule[0]} {rule[1]}")
    open(f"{cm.OUT}/bet-back.txt", "w").write("\n".join(mj.LOG) + "\n")


# ---------------------------------------------------------------- 副（オッズなし）
def side_bets(c1, P, pay3, payf, payw):
    """買い方ごとの (R,K) 賭け金と払戻の行列"""
    n = len(c1)
    out = {}
    top1 = P.argmax(1)
    st = np.zeros((n, 6))
    st[np.arange(n), top1] = 100
    out["単勝1点"] = (st, payw)
    order = np.argsort(-c1, 1, kind="stable")
    for k in (1, 3, 5, 10):
        st = np.zeros((n, 120))
        np.put_along_axis(st, order[:, :k], 100, 1)
        out[f"3連単上位{k}点"] = (st, pay3)
    st = np.zeros((n, 120))
    for i in range(n):
        cand = np.where(mj.I == top1[i])[0]
        st[i, cand[np.argsort(-c1[i, cand])[:6]]] = 100
    out["3連単1着固定の流し6点"] = (st, pay3)
    st = np.zeros((n, 120))
    t3 = np.argsort(-P, 1)[:, :3]
    for i in range(n):
        st[i, [k for k in range(120) if set(PERMS[k]) == set(t3[i])]] = 100
    out["3連単ボックス上位3艇6点"] = (st, pay3)
    cf = trio_sum(c1)
    of = np.argsort(-cf, 1, kind="stable")
    for k in (1, 3):
        st = np.zeros((n, 20))
        np.put_along_axis(st, of[:, :k], 100, 1)
        out[f"3連複上位{k}点"] = (st, payf)
    return out


def side_period(races_path, a, b, feat_files, pred_files, cache):
    races = pd.DataFrame(json.load(open(races_path)))
    races = races[(races["d"] >= a) & (races["d"] <= b)].set_index("race_id")
    ids, c1, _, P = joint_c1(races.index.to_numpy(), feat_files, pred_files, cache)
    r = races.loc[ids]
    T3, F3, W1, dh, void, _ = payouts(r)
    miss = np.isnan(T3).any(1) | np.isnan(F3).any(1) | np.isnan(W1).any(1)
    keep = ~dh & ~miss
    d = r["d"].astype(str).to_numpy()
    blocks = np.array([f"{x}-{v}" for x, v in zip(d, r["v"])])
    say(f"  {a}〜{b}: {len(r)}R（同着 {int(dh.sum())}R・払戻の欠け {int((miss & ~dh).sum())}R は外す・不成立 {int(void.sum())}R は返還）")
    return dict(c1=c1[keep], P=P[keep], T3=T3[keep], F3=F3[keep], W1=W1[keep], blocks=blocks[keep])


def side():
    say("== 副（オッズなし）: C1 の120組の最大の確率の5分位の帯ごとに買い方を選ぶ（確認の期で選び、本体の期で1回だけ測る）")
    cf = side_period(f"{S1}/races.json", str(cm.CONF_A.date()), str(cm.CONF_B.date()), [f"{cm.OUT}/feat-confirm.pkl"], [f"{cm.M2DIR}/more-preds-confirm.pkl"], f"{cm.OUT}/joint-confirm.npz")
    mn = side_period(f"{S1}/main-2025-12-03-2026-12-05.json", str(cm.MAIN_A.date()), str(cm.MAIN_B.date()), [f"{cm.OUT}/feat.pkl"], [f"{cm.M2DIR}/more-preds-main.pkl"], f"{cm.OUT}/joint-main.npz")
    edges = np.quantile(cf["c1"].max(1), [0.2, 0.4, 0.6, 0.8])
    say(f"  帯の境目（確認の期の120組の最大の確率）: {np.round(edges, 4).tolist()}")
    bets = {k: side_bets(**{x: s[x] for x in ("c1", "P")}, pay3=s["T3"], payf=s["F3"], payw=s["W1"]) for k, s in (("cf", cf), ("mn", mn))}
    band = {k: np.digitize(s["c1"].max(1), edges) for k, s in (("cf", cf), ("mn", mn))}

    def ret(stp, mask):
        st, pay = stp
        return (st[mask] / 100 * pay[mask]).sum(1), st[mask].sum(1)

    names = list(bets["cf"])
    best_all = max(names, key=lambda nm: (lambda a: a[0].sum() / a[1].sum())(ret(bets["cf"][nm], np.ones(len(cf["c1"]), bool))))
    say(f"  全体で1つに固定した最良（確認の期）: {best_all}")
    rule = {}
    for q in range(5):
        mk = band["cf"] == q
        rois = {nm: (lambda a: a[0].sum() / a[1].sum())(ret(bets["cf"][nm], mk)) for nm in names}
        rule[q] = max(rois, key=rois.get)
        say(f"  帯{q + 1}（確認の期 {int(mk.sum())}R）: 選んだ {rule[q]} 回収 {rois[rule[q]] * 100:.1f}%｜" + "・".join(f"{nm} {v * 100:.0f}%" for nm, v in rois.items()))
    say("\n-- 本体の期（1回）")
    n = len(mn["c1"])
    py_r, st_r = np.zeros(n), np.zeros(n)
    for q in range(5):
        mk = band["mn"] == q
        py_r[mk], st_r[mk] = ret(bets["mn"][rule[q]], mk)
    py_f, st_f = ret(bets["mn"][best_all], np.ones(n, bool))
    ub, inv = np.unique(mn["blocks"], return_inverse=True)
    agg = [np.bincount(inv, x, len(ub)) for x in (py_r, st_r, py_f, st_f)]
    rng = np.random.default_rng(1)
    idx = rng.integers(0, len(ub), (2000, len(ub)))
    br = agg[0][idx].sum(1) / agg[1][idx].sum(1)
    bf = agg[2][idx].sum(1) / agg[3][idx].sum(1)
    say(f"  帯ごとの規則: 回収 {py_r.sum() / st_r.sum() * 100:.1f}%［{np.percentile(br, 2.5) * 100:.1f}, {np.percentile(br, 97.5) * 100:.1f}］ {n}R")
    say(f"  固定の最良（{best_all}）: 回収 {py_f.sum() / st_f.sum() * 100:.1f}%［{np.percentile(bf, 2.5) * 100:.1f}, {np.percentile(bf, 97.5) * 100:.1f}］")
    dlo, dhi = np.percentile(br - bf, [2.5, 97.5])
    say(f"  差（帯ごと − 固定）: {(py_r.sum() / st_r.sum() - py_f.sum() / st_f.sum()) * 100:+.1f}pt［{dlo * 100:+.1f}, {dhi * 100:+.1f}］")
    for q in range(5):
        mk = band["mn"] == q
        a = ret(bets["mn"][rule[q]], mk)
        say(f"  帯{q + 1} 本体の期 {int(mk.sum())}R {rule[q]}: 回収 {a[0].sum() / a[1].sum() * 100:.1f}%")
    open(f"{cm.OUT}/bet-side.txt", "w").write("\n".join(mj.LOG) + "\n")


# ---------------------------------------------------------------- 前向き（固定の値で）
def forward(odds_path, races_path, feat_path, preds_path):
    fx = json.load(open(f"{cm.OUT}/bet-fixed.json"))
    races = pd.DataFrame(json.load(open(races_path))).set_index("race_id")
    odds = pd.DataFrame(json.load(open(odds_path))).set_index("race_id")
    df = odds[["t5", "r5"]].join(races, how="inner")
    df = df[df["d"].astype(str) >= "2026-12-06"]
    O5 = np.stack([odds_vec(x, TRI, "-") for x in df["t5"]])
    df, O5 = df[~np.isnan(O5).any(1)], O5[~np.isnan(O5).any(1)]
    ids, c1, _, _ = joint_c1(df.index.to_numpy(), [feat_path], [preds_path])
    pos = {r: i for i, r in enumerate(df.index)}
    sel = np.array([pos[r] for r in ids])
    df, O5 = df.iloc[sel], O5[sel]
    Q = 1 / O5
    p = pool((fx["a"], fx["b"]), np.log(Q / Q.sum(1, keepdims=True)), np.log(c1 + 1e-12))
    st = stakes_of(("kelly", KELLY_C), p, O5)
    nbet = int((st.sum(1) > 0).sum())
    say(f"前向き: {len(df)}R、買うレース {nbet}R（事前の情報だけで数える）")
    if nbet < 1000:
        sys.exit("買ったレースが 1,000R に届かない。結果は開かない（事前登録の決まり）")
    T3, _, _, dh, _, _ = payouts(df)
    d = df["d"].astype(str).to_numpy()
    roi_stats(st, T3, np.array([f"{a}-{v}" for a, v in zip(d, df["v"])]), ~dh, "前向き 固定 3連単・排他 Kelly 1/4", verdict=True)
    open(f"{cm.OUT}/bet-forward.txt", "w").write("\n".join(mj.LOG) + "\n")


if __name__ == "__main__":
    cmd = sys.argv[1]
    {"front": front, "back": back, "side": side}.get(cmd, lambda: forward(*sys.argv[2:6]))()

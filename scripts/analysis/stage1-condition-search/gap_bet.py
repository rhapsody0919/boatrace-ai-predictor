"""市場のずれでレースを選ぶ（研究①②、事前登録 2026-12-10/market-gap-prereg.md。依頼: オーナー 12/10）。

① C1 の5・6号艇の3着内アラートの艇を、複勝・拡連複・3連複の期待値（C1 × −5 のオッズ）で拾う。前半で18規則から1つ選び、後半で1回
② 3連単の混ぜ p × O > θ を、(a) −5 と 0 のオッズで測り比べ、(b) −60〜−5 の動きから「締切までに下がる組」を学んで外す
  PY=~/.config/ryujin/private/ai-prediction/stage1/venv/bin/python
  $PY scripts/analysis/stage1-condition-search/gap_bet.py build    # odds-multi の行から配列（gap-data.npz）
  $PY scripts/analysis/stage1-condition-search/gap_bet.py front    # 前半: 選び・診断・検出力の表（gap-fixed.json）
  $PY scripts/analysis/stage1-condition-search/gap_bet.py back     # 後半を1回だけ（gap-back.MEASURED で2回目を止める）
払戻は race_payouts の実際の払戻（100円あたり）。返還は賭け金を返す。出力: stage1/cond/gap-*.txt
"""
import glob
import itertools
import json
import os
import sys

import numpy as np
import pandas as pd

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import cond_alert as ca  # noqa: E402
import cond_bet as cb  # noqa: E402
import cond_model as cm  # noqa: E402
from evaluate_odds import TRI, odds_vec  # noqa: E402
from train_eval import PERMS  # noqa: E402

say, mj = cm.say, cm.mj
OM = f"{cm.OUT}/odds-multi"
DATA = f"{cm.OUT}/gap-data.npz"
FIXED = f"{cm.OUT}/gap-fixed.json"
BACK_MARK = f"{cm.OUT}/gap-back.MEASURED"
PREREG = os.path.expanduser("~/.config/ryujin/private/ai-prediction/2026-12-10/market-gap-prereg.md")
WINDOWS = (-60, -30, -15, -10, -5, 0)
FRONT_A, CUT, BACK_B = "2026-09-21", "2026-10-29", "2026-12-05"
LINE = {4: 0.6537, 5: 0.5903}
EDGES = {4: (0.6877, 0.7344), 5: (0.6261, 0.6821)}
PAIRS = list(itertools.combinations(range(6), 2))
TRIOS = cb.TRIOS
TRIO_KEYS = ["-".join(str(b + 1) for b in t) for t in TRIOS]
PAIR_KEYS = ["-".join(str(b + 1) for b in t) for t in PAIRS]
THETAS = (1.0, 1.1, 1.2)
PCT = (1.25, 98.75)  # 百分位 [1.25, 98.75] = 97.5% の区間（判定2つ分の保守。審査 P1-4）
LGB = dict(objective="regression", num_leaves=31, learning_rate=0.05, min_data_in_leaf=200, seed=7, verbose=-1)
ROUNDS = 300


# ---------------------------------------------------------------- 材料
def low_of(d, keys):
    if not d:
        return np.full(len(keys), np.nan)
    return np.array([float(d[k]["low"]) if d.get(k) and d[k].get("low") else np.nan for k in keys])


def pay_rows():
    """race_payouts → {race_id: {bt: {combo: payout}}}、返還の組・状態"""
    out = {}
    for f in sorted(glob.glob(f"{OM}/payouts-*.json")):
        for r in json.load(open(f)):
            out.setdefault(r["race_id"], []).append(r)
    return out


def build():
    races = pd.DataFrame(json.load(open(f"{cb.S1}/main-2025-12-03-2026-12-05.json"))).set_index("race_id")
    races = races[(races["d"] >= "2026-09-16") & (races["d"] <= BACK_B)]
    O = {w: {} for w in WINDOWS}
    for f in sorted(glob.glob(f"{OM}/odds-*.json")):
        for r in json.load(open(f)):
            O[r["wm"]][r["race_id"]] = r
    ids = np.array([i for i in races.index if i in O[-5] and not np.isnan(odds_vec(O[-5][i]["t"], TRI, "-")).any()])
    ids, c1, hs, P = cb.joint_c1(ids, [f"{cm.OUT}/feat.pkl"], [f"{cm.M2DIR}/more-preds-main.pkl"], f"{cm.OUT}/joint-gap.npz")
    n = len(ids)
    T = np.full((len(WINDOWS), n, 120), np.nan)
    R3 = np.full((len(WINDOWS), n, 20), np.nan)
    WD = np.full((len(WINDOWS), n, 15), np.nan)
    PL = np.full((len(WINDOWS), n, 6), np.nan)
    for wi, w in enumerate(WINDOWS):
        for i, rid in enumerate(ids):
            r = O[w].get(rid)
            if r is None:
                continue
            T[wi, i] = odds_vec(r["t"], TRI, "-")
            R3[wi, i] = odds_vec(r["r"], TRIO_KEYS, "-")
            WD[wi, i] = low_of(r["x"], PAIR_KEYS)
            PL[wi, i] = [float(r[f"pl{k}"]) if r[f"pl{k}"] is not None else np.nan for k in range(1, 7)]
    TF = np.full((n, 120), np.nan)  # 確定の3連単オッズ（2026-09-29〜）。②(b) の目的の切り替えの用
    fin = {}
    for f in sorted(glob.glob(f"{OM}/final-*.json")):
        for r in json.load(open(f)):
            fin[r["race_id"]] = r
    for i, rid in enumerate(ids):
        if rid in fin:
            TF[i] = odds_vec(fin[rid]["t"], TRI, "-")
    pr = pay_rows()
    pay = {k: np.full((n, m), np.nan) for k, m in (("3tan", 120), ("3fuku", 20), ("wide", 15), ("place", 6))}
    status = np.array(["none"] * n, dtype=object)
    for i, rid in enumerate(ids):
        rows = pr.get(rid, [])
        if not rows:
            continue
        status[i] = ",".join(sorted({r["s"] for r in rows}))
        for k in pay:
            pay[k][i] = 0.0
        for r in rows:
            k, c, p = r["bt"], r["c"], r["p"]
            if k not in pay or p is None or c is None:  # 不成立（no_race）・特払い（special）・額なし（no_amount）の行は組が無い
                continue
            key = c.replace("=", "-")
            idx = {"3tan": TRI, "3fuku": TRIO_KEYS, "wide": PAIR_KEYS, "place": [str(b) for b in range(1, 7)]}[k]
            if k in ("3fuku", "wide"):
                key = "-".join(sorted(key.split("-")))
            if key in idx:
                pay[k][i, idx.index(key)] = max(pay[k][i, idx.index(key)], p)
    rf = races.loc[ids, "rf"]
    for i, ref in enumerate(rf):  # 返還の艇を含む組は 100
        for b in ref or []:
            b0 = b - 1
            pay["3tan"][i, (PERMS == b0).any(1)] = 100
            pay["3fuku"][i, [k for k, t in enumerate(TRIOS) if b0 in t]] = 100
            pay["wide"][i, [k for k, t in enumerate(PAIRS) if b0 in t]] = 100
            pay["place"][i, b0] = 100
    fo = races.loc[ids, "fo"]
    void = np.array([not (isinstance(x, list) and len(x) >= 3 and all(y is not None for y in x[:3])) for x in fo])
    for k in pay:
        pay[k][void] = 100
    rk = ca.rookies(dict(ids=ids))
    d = races.loc[ids, "d"].astype(str).to_numpy()
    blocks = np.array([f"{a}-{v}" for a, v in zip(d, races.loc[ids, "v"])])
    np.savez(DATA, ids=ids, d=d, blocks=blocks, rn=races.loc[ids, "rn"].to_numpy(float), c1=c1, T=T, TF=TF, R3=R3, WD=WD, PL=PL,
             p3tan=pay["3tan"], p3fuku=pay["3fuku"], pwide=pay["wide"], pplace=pay["place"], status=status, void=void, rk=rk)
    say(f"build: {n}R（−5 の3連単のそろうレース）。0 の時点の3連単のそろい {np.mean(~np.isnan(T[5]).any(1)):.3f}、"
        f"−5 の複勝の欠け {np.mean(np.isnan(PL[4])):.3f}・拡連複の欠け {np.mean(np.isnan(WD[4])):.3f}・払戻の無いレース {np.mean(status == 'none'):.4f}、"
        f"払戻の状態 {pd.Series(status).value_counts().to_dict()}")


def load():
    z = dict(np.load(DATA, allow_pickle=True))
    ok = (z["status"] == "paid") | z["void"]  # 特払い・額なしの混じるレースは外す（件数を書く）
    ok &= ~np.isnan(z["p3tan"]).any(1)
    return {k: (v[:, ok] if k in ("T", "R3", "WD", "PL") else v[ok]) for k, v in z.items()}, int((~ok).sum())


# ---------------------------------------------------------------- 確率
def marg(c1):
    """C1 の120組 → 2着内 (R,6)・3着内 (R,6)・組の3着内 (R,15)・3連複 (R,20)"""
    n = len(c1)
    p2, p3, pp = np.zeros((n, 6)), mj.top3(c1), np.zeros((n, 15))
    for k, (a, b, _) in enumerate(PERMS):
        p2[:, a] += c1[:, k]
        p2[:, b] += c1[:, k]
        s = set(PERMS[k])
        for j, pr in enumerate(PAIRS):
            if pr[0] in s and pr[1] in s:
                pp[:, j] += c1[:, k]
    return p2, p3, pp, cb.trio_sum(c1)


def blend(z, a, b, wi=4):
    Q = 1 / z["T"][wi]
    LQ, LT = np.log(Q / Q.sum(1, keepdims=True)), np.log(z["c1"] + 1e-12)
    x = a * LQ + b * LT
    x -= x.max(1, keepdims=True)
    p = np.exp(x)
    return p / p.sum(1, keepdims=True)


# ---------------------------------------------------------------- 回収
def roi(st, pay, blocks, label, pct=(2.5, 97.5), verdict=False):
    """st (N,K) 円、pay (N,K) 100円あたり。N は買う単位（レースかアラートの艇）"""
    rs = st.sum(1)
    b = rs > 0
    if b.sum() == 0:
        say(f"  {label}: 買う単位なし")
        return None
    P = (st[b] / 100) * np.nan_to_num(pay[b])
    rp = P.sum(1)
    hit = ((st[b] > 0) & (np.nan_to_num(pay[b]) > 100)).any(1)
    tot = rp.sum() / rs[b].sum()
    ub, inv = np.unique(blocks[b], return_inverse=True)
    v, s = np.bincount(inv, rp, len(ub)), np.bincount(inv, rs[b], len(ub))
    idx = np.random.default_rng(0).integers(0, len(ub), (2000, len(ub)))
    lo, hi = np.percentile(v[idx].sum(1) / s[idx].sum(1), pct)
    top = P.max()
    ex = (rp.sum() - top) / rs[b].sum()
    line = (f"  {label}: {int(b.sum())}件・{int((st[b] > 0).sum())}点・賭け {rs[b].sum() / 1e4:.1f}万円  的中 {int(hit.sum())}件  "
            f"回収 {tot * 100:.1f}%［{lo * 100:.1f}, {hi * 100:.1f}］  最大の1本 {top / max(rp.sum(), 1) * 100:.0f}%・除くと {ex * 100:.1f}%")
    if verdict:
        line += " → " + ("判定不能（当たり30本未満）" if hit.sum() < 30 else "勝てる候補" if lo > 1 else "勝てない側" if hi < 1 else "判定不能")
    say(line)
    return dict(roi=tot, lo=lo, hi=hi, n=int(b.sum()), hits=int(hit.sum()), sd=float(np.std(rp / rs[b])))


# ---------------------------------------------------------------- 研究①
def alerts(z):
    """アラートの艇の行: (race の位置, 艇 0始まり, 帯 1..3)"""
    _, p3, _, _ = marg(z["c1"])
    rows = []
    for b in (4, 5):
        on = (p3[:, b] > LINE[b]) & ~z["rk"][:, b]
        for i in np.where(on)[0]:
            rows.append((i, b, 1 + int(np.searchsorted(EDGES[b], p3[i, b]))))
    return np.array(rows, int).reshape(-1, 3)


def one_stakes(z, rows, kind, theta):
    """券種 kind の (N,K) の賭け金と払戻。theta=None は選びなし（比べる相手の作り）"""
    p2, _, pp, ptr = marg(z["c1"])
    i, b = rows[:, 0], rows[:, 1]
    if kind == "place":
        P, O, pay = p2[i], z["PL"][4][i], z["pplace"][i]
        cand = np.zeros_like(P, bool)
        cand[np.arange(len(i)), b] = True
    elif kind == "wide":
        P, O, pay = pp[i], z["WD"][4][i], z["pwide"][i]
        cand = np.array([[bb in pr for pr in PAIRS] for bb in b])
    else:
        P, O, pay = ptr[i], z["R3"][4][i], z["p3fuku"][i]
        cand = np.array([[bb in t for t in TRIOS] for bb in b])
    if theta is None:  # 確率最大の1点（複勝はその艇）
        Pm = np.where(cand, P, -1)
        pick = np.zeros_like(cand)
        pick[np.arange(len(i)), Pm.argmax(1)] = True
        sel = pick & ~np.isnan(O)
    else:
        sel = cand & (np.nan_to_num(P * O) > theta)
    return np.where(sel, 100.0, 0.0), pay, int((cand & np.isnan(O)).any(1).sum())


def study1(z, m, label, rule=None, pct=(2.5, 97.5), verdict=False):
    rows = alerts(z)
    rows = rows[m[rows[:, 0]]]
    blk = z["blocks"][rows[:, 0]]
    say(f"\n== ① {label}: アラートの艇 {len(rows)}（5号艇 {(rows[:, 1] == 4).sum()}・6号艇 {(rows[:, 1] == 5).sum()}）")
    res = {}
    rules = [rule] if rule else [(k, t, band) for k in ("place", "wide", "trio") for t in THETAS for band in ("all", "b3")]
    for k, t, band in rules:
        use = rows if band == "all" else rows[rows[:, 2] == 3]
        st, pay, miss = one_stakes(z, use, k, t)
        r = roi(st, pay, z["blocks"][use[:, 0]], f"{k} θ={t} 帯={band}（−5 のオッズ欠け {miss}）", pct, verdict)
        if r:
            res[f"{k}|{t}|{band}"] = r
    say("  -- 比べる相手（選びなし、確率最大の1点）")
    allr = np.array([(i, b, 0) for b in (4, 5) for i in np.where(m)[0]], int)
    for k in ("place", "wide", "trio"):
        st, pay, _ = one_stakes(z, allr, k, None)
        roi(st, pay, z["blocks"][allr[:, 0]], f"{k} 同じ艇番を全部", pct)
        st, pay, _ = one_stakes(z, rows, k, None)
        roi(st, pay, blk, f"{k} アラートの艇を全部", pct)
    return res


# ---------------------------------------------------------------- 研究②
def feats(z, p, cand):
    """候補の組 (r,k) の −5 の時点で分かる列（候補の外の組は Ô を作らず買わない。審査 P3-1）"""
    r, k = np.where(cand)
    O5 = z["T"][4]
    rank = np.argsort(np.argsort(O5, 1), 1)
    Q = 1 / O5
    Q = Q / Q.sum(1, keepdims=True)
    cols = {"lo5": np.log(O5[r, k])}
    for wi, w in enumerate(WINDOWS[:4]):
        cols[f"r{-w}"] = np.log(z["T"][wi][r, k] / O5[r, k])
    cols.update(rank=rank[r, k], lp=np.log(p[r, k]), lev=np.log(p[r, k] * O5[r, k]), lq=np.log(Q[r, k]), rn=z["rn"][r])
    return pd.DataFrame(cols), r, k


def drift_fit(X, y):
    import lightgbm as lgb
    return lgb.train(LGB, lgb.Dataset(X, y), ROUNDS)


def eq_stakes(p, theta, m, O):
    """1点100円、p×O>θ の組（p は Q5 の混ぜのまま。審査 P2-3）"""
    return np.where(m[:, None] & (np.nan_to_num(p * O) > theta), 100.0, 0.0)


def target(z, r, k, use_final):
    O = z["TF"] if use_final else z["T"][5]
    return np.log(O[r, k] / z["T"][4][r, k])


def cand_of(z, p, m, use_final):
    O = z["TF"] if use_final else z["T"][5]
    return m[:, None] & (np.nan_to_num(p * z["T"][4]) > 1.0) & ~np.isnan(O)


def paired(st_b, st_a, pay, blocks, label, pct):
    """(b) − (a) の回収の差。同じレースの対で日×場の塊（記述。審査 P2-4）"""
    pb, pa = ((st_b / 100) * np.nan_to_num(pay)).sum(1), ((st_a / 100) * np.nan_to_num(pay)).sum(1)
    sb, sa = st_b.sum(1), st_a.sum(1)
    ub, inv = np.unique(blocks, return_inverse=True)
    agg = [np.bincount(inv, x, len(ub)) for x in (pb, sb, pa, sa)]
    idx = np.random.default_rng(0).integers(0, len(ub), (2000, len(ub)))
    d = agg[0][idx].sum(1) / agg[1][idx].sum(1) - agg[2][idx].sum(1) / agg[3][idx].sum(1)
    pt = agg[0].sum() / agg[1].sum() - agg[2].sum() / agg[3].sum()
    lo, hi = np.percentile(d, pct)
    say(f"  {label}: {pt * 100:+.1f}pt［{lo * 100:+.1f}, {hi * 100:+.1f}］")


def study2_front(z, p, fr):
    say("\n== ②(a) 3連単 p×O>θ、−5 と 0（0 は買えない、届く上限。p は Q5 の混ぜのまま）")
    a = {}
    for t in THETAS:
        for wi, nm in ((4, "−5"), (5, "0")):
            r = roi(eq_stakes(p, t, fr, z["T"][wi]), z["p3tan"], z["blocks"], f"前半 θ={t} O={nm}")
            if wi == 4 and r:
                a[t] = r
    say("\n== ②(b) の診断（前半）")
    win = np.nan_to_num(z["p3tan"]) > 100
    c0 = cand_of(z, p, fr, False)
    r, k = np.where(c0)
    y = target(z, r, k, False)
    h = win[r, k]
    say(f"  y=log(O0/O5): 当たった組 n={h.sum()} 中央 {np.median(y[h]):+.3f}・平均 {y[h].mean():+.3f}｜外れ n={(~h).sum()} 中央 {np.median(y[~h]):+.3f}・平均 {y[~h].mean():+.3f}")
    g = fr[:, None] & win & ~np.isnan(z["T"][5])
    ratio0 = np.median(z["p3tan"][g] / 100 / z["T"][5][g])
    gf = fr[:, None] & win & ~np.isnan(z["TF"])
    say(f"  当たった組の 払戻÷O0 の中央 {ratio0:.3f}（全レース）・払戻÷確定 の中央 {np.median(z['p3tan'][gf] / 100 / z['TF'][gf]) if gf.any() else float('nan'):.3f}")
    use_final = bool(ratio0 < 0.95)
    m = fr & (z["d"] >= "2026-09-29") if use_final else fr
    say(f"  目的: {'log(確定/O5)、学ぶ期 09-29〜10-28' if use_final else 'log(O0/O5)、学ぶ期 前半の全部'}（審査 P2-1 の切り替え）")
    cand = cand_of(z, p, m, use_final)
    X, r, k = feats(z, p, cand)
    y = target(z, r, k, use_final)
    days = np.unique(z["d"][m])
    fold = {d: i * 5 // len(days) for i, d in enumerate(days)}  # 日の連続した塊
    f = np.array([fold[z["d"][i]] for i in r])
    yh = np.zeros(len(y))
    for q in range(5):
        yh[f == q] = drift_fit(X[f != q], y[f != q]).predict(X[f == q])
    say(f"  学ぶ行 {len(y)}。外の予測と y の相関 {np.corrcoef(yh, y)[0, 1]:.3f}（a・b は前半全体で当てたので軽い漏れ）")
    say("\n== ②(b) 前半（外の予測）")
    b = {}
    Oh = np.full_like(z["T"][4], np.nan)
    Oh[r, k] = z["T"][4][r, k] * np.exp(yh)
    for t in THETAS:
        rr = roi(eq_stakes(p, t, m, Oh), z["p3tan"], z["blocks"], f"θ={t}")
        if rr:
            b[t] = rr
        paired(eq_stakes(p, t, m, Oh), eq_stakes(p, t, m, z["T"][4]), z["p3tan"], z["blocks"], f"  (b) − (a −5) θ={t}", (2.5, 97.5))
    return a, b, use_final


def study2_back(z, p, fr, bk, fx):
    use_final = fx["use_final"]
    m = fr & (z["d"] >= "2026-09-29") if use_final else fr
    cand = cand_of(z, p, m, use_final)
    X, r, k = feats(z, p, cand)
    mdl = drift_fit(X, target(z, r, k, use_final))
    cb_ = bk[:, None] & (np.nan_to_num(p * z["T"][4]) > 1.0)
    Xb, rb, kb = feats(z, p, cb_)
    Oh = np.full_like(z["T"][4], np.nan)
    Oh[rb, kb] = z["T"][4][rb, kb] * np.exp(mdl.predict(Xb))
    tb, ta = fx["theta_b"], fx["theta_a"]
    say(f"\n== ② 後半（記述・暫定。判定は前向き。審査 P1-1）")
    if tb:
        roi(eq_stakes(p, tb, bk, Oh), z["p3tan"], z["blocks"], f"②(b) 下がる組を外す θ={tb}", PCT)
        roi(eq_stakes(p, tb, bk, z["T"][4]), z["p3tan"], z["blocks"], f"②(a) −5 で買う θ={tb}", PCT)
        paired(eq_stakes(p, tb, bk, Oh), eq_stakes(p, tb, bk, z["T"][4]), z["p3tan"], z["blocks"], f"(b) − (a −5) θ={tb}", PCT)
    for t in sorted({ta, tb} - {None}):
        roi(eq_stakes(p, t, bk, z["T"][5]), z["p3tan"], z["blocks"], f"②(a) 0 で選ぶ（届く上限）θ={t}", PCT)
    if ta != tb:
        roi(eq_stakes(p, ta, bk, z["T"][4]), z["p3tan"], z["blocks"], f"②(a) −5 で買う θ={ta}（(a) の前半の最良）", PCT)


# ---------------------------------------------------------------- ① の診断
def diag1(z, m):
    p2, _, _, _ = marg(z["c1"])
    rows = alerts(z)
    rows = rows[m[rows[:, 0]]]
    say("\n== ① の診断（前半）: アラートの艇の2着内、予測と実際（帯ごと）")
    fo2 = np.nan_to_num(z["pplace"]) > 0  # 払戻の行がある艇＝2着内（返還は 100 で別に数える）
    for b in (4, 5):
        for band in (1, 2, 3):
            s = rows[(rows[:, 1] == b) & (rows[:, 2] == band)]
            if len(s):
                say(f"  {b + 1}号艇 帯{band} n={len(s)}: 予測 {p2[s[:, 0], b].mean() * 100:.1f}%・実際 {fo2[s[:, 0], b].mean() * 100:.1f}%")
    for k, O, pay, idx in (("place", z["PL"][4], z["pplace"], None), ("wide", z["WD"][4], z["pwide"], None), ("trio", z["R3"][4], z["p3fuku"], None)):
        g = m[:, None] & (np.nan_to_num(pay) > 100) & ~np.isnan(O) & (O > 0)
        say(f"  当たりの 払戻÷−5（{k}{'・low' if k != 'trio' else ''}）の中央 {np.median(pay[g] / 100 / O[g]):.3f}（全レース）")


def missing(z, fr, bk):
    for nm, m in (("前半", fr), ("後半", bk)):
        say(f"  欠けの率 {nm}: " + "・".join(f"{w}: 3連単 {np.mean(np.isnan(z['T'][wi][m]).any(1)):.3f} 複勝 {np.mean(np.isnan(z['PL'][wi][m])):.3f} 拡連複 {np.mean(np.isnan(z['WD'][wi][m])):.3f}"
                                             for wi, w in enumerate(WINDOWS)))


# ---------------------------------------------------------------- 前半・後半
def pick(res):
    ok = {k: v for k, v in res.items() if v["n"] >= 100 and v["hits"] >= 30}
    return max(ok, key=lambda k: ok[k]["roi"]) if ok else None


def power(sd, n_back, label):
    for zz, w in ((2.24, "50%"), (3.08, "80%")):
        say(f"  検出力 {w}（{label}、sd {sd:.2f}、z={zz}）: " + "・".join(f"{int(r * 100)}% → {int((zz * sd / (r - 1)) ** 2):,}件" for r in (1.05, 1.10, 1.20))
            + f"｜後半の見込み 約{n_back:,}件")


def periods(z):
    return (z["d"] >= FRONT_A) & (z["d"] < CUT), (z["d"] >= CUT) & (z["d"] <= BACK_B)


def front():
    z, drop = load()
    fr, bk = periods(z)
    say(f"前半 {fr.sum()}R・後半 {bk.sum()}R（払戻の無い・3連単の払戻の欠け {drop}R は外した）")
    missing(z, fr, bk)
    fx = json.load(open(f"{cm.OUT}/bet-fixed.json"))
    p = blend(z, fx["a"], fx["b"])
    diag1(z, fr)
    r1 = study1(z, fr, "前半")
    k1 = pick(r1)
    a, b, use_final = study2_front(z, p, fr)
    ta = max(a, key=lambda t: a[t]["roi"]) if a else None
    okb = {t: v for t, v in b.items() if v["n"] >= 100 and v["hits"] >= 30}
    tb = max(okb, key=lambda t: okb[t]["roi"]) if okb else None
    say("\n== 選んだ規則と検出力（後半を開く前）")
    say(f"  ①: {k1 or '満たす規則なし → 判定不能、後半を開かない'}  ②(a) の θ: {ta}  ②(b) の θ: {tb or '満たす θ なし → 記述しない'}")
    if k1:
        power(r1[k1]["sd"], int(r1[k1]["n"] * bk.sum() / fr.sum()), f"① {k1}")
    if tb:
        power(b[tb]["sd"], int(b[tb]["n"] * bk.sum() / fr.sum()), f"②(b) θ={tb}")
    json.dump(dict(rule1=k1, theta_a=ta, theta_b=tb, use_final=use_final, a=fx["a"], b=fx["b"]), open(FIXED, "w"), ensure_ascii=False, indent=1)


def back():
    if os.path.exists(BACK_MARK):
        raise SystemExit("後半は測った。2回目は回さない")
    if "固定の値（前半の結果" not in open(PREREG).read():
        raise SystemExit("前半の結果と固定の値を事前登録に書いてから")
    fx = json.load(open(FIXED))
    open(BACK_MARK, "w").write("measured\n")
    z, _ = load()
    fr, bk = periods(z)
    say(f"後半 {bk.sum()}R。判定は ① の1つだけ（区間は百分位 [1.25, 98.75]）。後半は段1で1回開いた後の再使用（暫定）")
    if fx["rule1"]:
        k, t, band = fx["rule1"].split("|")
        study1(z, bk, "後半（1回）", (k, float(t), band), PCT, True)
        if k == "trio":
            say("  3連複は後半の全レースの回収を段1で見ているので暫定（審査 P1-1）")
    p = blend(z, fx["a"], fx["b"])
    study2_back(z, p, fr, bk, fx)


if __name__ == "__main__":
    {"build": build, "front": front, "back": back}[sys.argv[1]]()

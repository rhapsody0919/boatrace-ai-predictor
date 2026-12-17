"""1着の艇 w を条件にした2着・3着の見込みと印が、M2＋Henery–Stern のままで足りるか、経験の表を足すと良くなるかを確かめる（1回だけ回す）。

事前登録 ~/.config/ryujin/private/ai-prediction/2026-12-09/split-and-marks-prereg.md の「問いB」と「審査を反映した決まり」。
B1 較正（j ごとの logit の傾き・切片）・B2 決まり手の記述と再現・B3 4案×2つの比べる相手（2023 で選び、本体の期は選んだ1つを確かめる）・印の当たり。
  <venv>/bin/python scripts/analysis/stage1-condition-search/marks_run.py
入力: stage1/m2 の m-preds-explore.pkl・more-preds-main.pkl（p_M＝M2）・features-all.pkl、race_facts の決まり手（読み取り。marks/technique.json に写す）
出力: 標準出力と marks/marks.txt・marks/marks.json（数は repo に入れない）
"""
import json
import os
import subprocess
import sys
from math import erfc, sqrt

import numpy as np
import pandas as pd
from scipy.stats import norm

M2 = os.path.expanduser("~/.config/ryujin/private/ai-prediction/stage1/m2")
os.environ.setdefault("OUT_DIR", M2)
OUT = os.path.expanduser("~/.config/ryujin/private/ai-prediction/stage1/marks")
ENV_FILE = os.environ["ENV_FILE"]  # .env.local の場所（必須。読むのは claude_ro の ro-query.js だけ）
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from register import LAMBDA  # noqa: E402
from rookie_top3 import top3_prob  # noqa: E402
from train_eval import trifecta_probs  # noqa: E402
from verify_m_calib import cat, fit_all, frame  # noqa: E402

L2, L3 = LAMBDA
EPS = 1e-9
LEARN_FROM = pd.Timestamp("2019-04-01")
MAIN_FROM, MAIN_TO = pd.Timestamp("2025-12-03"), pd.Timestamp("2026-12-05")
TECHS = ["逃げ", "まくり", "差し", "まくり差し", "抜き", "恵まれ"]
CANDS = ["i", "ii", "iii", "iv"]
LABEL = {"i": "(i) M2+HS", "ii": "(ii) 経験の表(全国)", "iii": "(iii) scenario形(会場の全レース)", "iv": "(iv) HS×経験の比", "q": "無条件 q", "qnw": "q_nw"}
LOG = []


def say(s=""):
    print(s, flush=True)
    LOG.append(s)


# ---------------------------------------------------------------- 決まり手（race_facts、読み取り）
def fetch_technique():
    path = f"{OUT}/technique.json"
    if os.path.exists(path):
        return json.load(open(path))
    root = os.path.abspath(os.path.join(HERE, "..", "..", ".."))
    res = {}
    for y in range(2019, 2027):
        sql = (f"select race_date::text d, string_agg(race_id||'|'||era||'|'||coalesce(technique,'-'), ',') s from race_facts "
               f"where race_date>='{y}-01-01' and race_date<'{y + 1}-01-01' and has_result group by race_date order by 1")
        r = subprocess.run(["node", f"--env-file={ENV_FILE}", "scripts/db/ro-query.js", "--json", "--limit", "5000", sql], cwd=root, capture_output=True, text=True, check=True)
        d = json.loads(r.stdout)
        if d.get("truncated"):
            raise RuntimeError(f"{y} 年の決まり手の取得が5000行で切れた")
        for row in d["rows"]:
            for it in row["s"].split(","):
                rid, era, tech = it.split("|")
                res[rid] = [era, tech]
    os.makedirs(OUT, exist_ok=True)
    json.dump(res, open(path, "w"), ensure_ascii=False)
    return res


# ---------------------------------------------------------------- 基礎の表（features-all から、6艇そろいのレース）
def load_base():
    f = pd.read_pickle(f"{M2}/features-all.pkl")[["race_id", "d", "v", "boat", "pos", "refund"]]
    f = f[f["d"] <= MAIN_TO].sort_values(["race_id", "boat"], kind="stable")
    f = f[f.groupby("race_id")["boat"].transform("size") == 6]
    assert (f["boat"].to_numpy().reshape(-1, 6) == np.arange(1, 7)).all()
    pos = f["pos"].to_numpy().reshape(-1, 6)
    ref = f["refund"].to_numpy().reshape(-1, 6).sum(1)
    ok = ((pos == 1).sum(1) == 1) & ((pos == 2).sum(1) == 1) & ((pos == 3).sum(1) == 1) & (ref == 0)
    ids = f["race_id"].to_numpy()[::6]
    b = dict(ids=ids, d=f["d"].to_numpy()[::6], v=f["v"].to_numpy()[::6].astype(int), ok=ok,
             W=(pos == 1).argmax(1), S2=(pos == 2).argmax(1), S3=(pos == 3).argmax(1))
    return b


def sel(b, mask):
    return {k: v[mask] for k, v in b.items()}


# ---------------------------------------------------------------- 経験の表
def make_tables(s):
    R = len(s["ids"])
    t = dict(R=R, n1=np.bincount(s["W"], minlength=6).astype(float), n2=np.bincount(s["S2"], minlength=6).astype(float), n3=np.bincount(s["S3"], minlength=6).astype(float))
    t["N2"], t["N3"] = np.zeros((6, 6)), np.zeros((6, 6))
    np.add.at(t["N2"], (s["W"], s["S2"]), 1)
    np.add.at(t["N3"], (s["W"], s["S3"]), 1)
    t["V2"], t["V3"] = np.zeros((25, 6, 6)), np.zeros((25, 6, 6))
    np.add.at(t["V2"], (s["v"], s["W"], s["S2"]), 1)
    np.add.at(t["V3"], (s["v"], s["W"], s["S3"]), 1)
    return t


def norm_ex(a, W, total=1.0):
    """行ごとに w の列を0にして合計を total に"""
    a = a.copy()
    a[np.arange(len(W)), W] = 0
    return a / a.sum(1, keepdims=True) * total


# ---------------------------------------------------------------- 各案の (2着, 3着の周辺, 3着内)
def hs_parts(P, W):
    """M2 の1着の確率 P(R,6) と勝者 W から、Henery–Stern の w 条件つきの2着・3着(周辺)・3着内"""
    n = len(P)
    q2 = norm_ex(P ** L2, W)
    return q2, hs_third(P, W, q2)


def hs_third(P, W, q2):
    """2着の分布 q2 を与えたときの3着の周辺（3着は HS の λ3 で、1着・2着を除いて割る）"""
    n = len(P)
    q3 = P ** L3
    idx = np.arange(n)
    p3m = np.zeros((n, 6))
    for m in range(6):
        rest = q3.copy()
        rest[idx, W] = 0
        rest[:, m] = 0
        d = rest.sum(1, keepdims=True)
        p3m += q2[:, [m]] * rest / d
    return p3m


def model_set(P, W, V, tab, ratio, which=("i", "ii", "iii", "iv", "q", "qnw")):
    n = len(W)
    out = {}
    q2h, p3h = hs_parts(P, W)
    if "i" in which:
        out["i"] = (q2h, p3h)
    if "ii" in which:
        out["ii"] = (tab["N2"][W] / tab["N2"][W].sum(1, keepdims=True), tab["N3"][W] / tab["N3"][W].sum(1, keepdims=True))
    if "iii" in which:
        a2, a3 = tab["V2"][V, W], tab["V3"][V, W]
        few = a2.sum(1) < 30
        n2, n3 = tab["N2"][W], tab["N3"][W]
        a2 = np.where(few[:, None], n2, a2)
        a3 = np.where(few[:, None], n3, a3)
        out["iii"] = (a2 / a2.sum(1, keepdims=True), a3 / a3.sum(1, keepdims=True))
    if "iv" in which:
        q2 = norm_ex(q2h * ratio[W], W)
        out["iv"] = (q2, hs_third(P, W, q2))
    if "q" in which:
        out["q"] = (norm_ex(np.tile(tab["n2"], (n, 1)), W), norm_ex(np.tile(tab["n3"], (n, 1)), W))
    if "qnw" in which:
        nn = tab["R"] - tab["n1"]
        out["qnw"] = (norm_ex(np.tile(tab["n2"] / nn, (n, 1)), W), norm_ex(np.tile(tab["n3"] / nn, (n, 1)), W))
    res = {}
    for k, (p2, p3) in out.items():
        pin = p2 + p3
        if k == "q":
            a = tab["n2"] + tab["n3"]
            pin = norm_ex(np.tile(a, (n, 1)), W, 2.0)
        if k == "qnw":
            a = (tab["n2"] + tab["n3"]) / (tab["R"] - tab["n1"])
            pin = norm_ex(np.tile(a, (n, 1)), W, 2.0)
        res[k] = dict(p2=p2, p3=p3, pin=pin)
    return res


def ratio_table(P, W, S2):
    """w→j の2着の経験の頻度 ÷ HS が割り当てた確率の平均（w が1着のレース、M2 の期の外の予測の期）"""
    q2, _ = hs_parts(P, W)
    r = np.ones((6, 6))
    for w in range(6):
        m = W == w
        act = np.bincount(S2[m], minlength=6).astype(float)
        r[w] = np.where(q2[m].sum(0) > 0, act / np.maximum(q2[m].sum(0), 1e-12), 1.0)
    return r


# ---------------------------------------------------------------- 指標
def brier2(m, W, S2):
    y = np.eye(6)[S2]
    d = (y - m["p2"]) ** 2
    d[np.arange(len(W)), W] = 0
    return d.sum(1)


def brier3(m, W, S3):
    y = np.eye(6)[S3]
    d = (y - m["p3"]) ** 2
    d[np.arange(len(W)), W] = 0
    return d.sum(1)


def ll_in(m, W, S2, S3):
    y = np.eye(6)[S2] + np.eye(6)[S3]
    p = np.clip(m["pin"], EPS, 1 - EPS)
    d = -(y * np.log(p) + (1 - y) * np.log(1 - p))
    d[np.arange(len(W)), W] = 0
    return d.sum(1)


def blocks_of(ids):
    inv = np.unique(np.array([i[:13] for i in ids]), return_inverse=True)[1]
    return inv, int(inv.max()) + 1


def tail(z):
    return erfc(z / sqrt(2)) / 2 * 100


def bci(x, blk, nb, z=1.96, n=2000, seed=0):
    """塊（日×場）を引き直した平均の幅。x は (R,) か (R,k)。返り値 (lo, hi)（k 列なら配列）"""
    x2 = np.asarray(x, float).reshape(len(x), -1)
    k = x2.shape[1]
    S = np.stack([np.bincount(blk, weights=x2[:, c], minlength=nb) for c in range(k)], 1)
    C = np.bincount(blk, minlength=nb).astype(float)
    rng = np.random.default_rng(seed)
    vals = []
    chunk = max(1, int(3e6 // (nb * max(k, 1))))
    for a in range(0, n, chunk):
        pick = rng.integers(0, nb, (min(chunk, n - a), nb))
        vals.append(S[pick].sum(1) / C[pick].sum(1)[:, None])
    v = np.concatenate(vals)
    lo, hi = np.percentile(v, [tail(z), 100 - tail(z)], axis=0)
    return (lo[0], hi[0]) if k == 1 else (lo, hi)


def fmt(m, ci, d=4):
    return f"{m:+.{d}f} [{ci[0]:+.{d}f}, {ci[1]:+.{d}f}]"


def logit(p):
    p = np.clip(p, 1e-6, 1 - 1e-6)
    return np.log(p / (1 - p))


def fit_logit(x, y, wgt):
    X = np.c_[np.ones_like(x), x]
    th = np.array([0.0, 1.0])
    for _ in range(30):
        mu = 1 / (1 + np.exp(-(X @ th)))
        g = X.T @ (wgt * (y - mu))
        H = (X * (wgt * mu * (1 - mu))[:, None]).T @ X
        st = np.linalg.solve(H + 1e-9 * np.eye(2), g)
        th = th + st
        if np.abs(st).max() < 1e-8:
            break
    return th


# ---------------------------------------------------------------- B1 較正
def calibration(m, W, S2, S3, blk, nb, label, n_boot=300):
    """j ごとの logit の傾き・切片（w≠j の全 w をまとめる）と (w,j) の30組の予測−実際。2着・3着・3着内"""
    tg = dict(p2=("2着", np.eye(6)[S2]), p3=("3着", np.eye(6)[S3]), pin=("3着内(2着か3着)", np.eye(6)[S2] + np.eye(6)[S3]))
    out = {}
    rng = np.random.default_rng(1)
    picks = rng.integers(0, nb, (n_boot, nb))
    Cs = [np.bincount(p, minlength=nb).astype(float) for p in picks]
    notw = np.ones((len(W), 6), bool)
    notw[np.arange(len(W)), W] = False
    for key, (nm, Y) in tg.items():
        say(f"\n-- {label}: {nm} の較正（j ごとに y ~ a + b·logit(p)、w≠j の全レース。幅は塊 bootstrap {n_boot} 回の95%）")
        say("   j   n      予測平均 実際   差(予測-実際)         切片 a [95%]            傾き b [95%]")
        out[key] = dict(j={}, pair={})
        for j in range(6):
            sel_ = notw[:, j]
            p, y, bj = m[key][sel_, j], Y[sel_, j], blk[sel_]
            x = logit(p)
            th = fit_logit(x, y, np.ones(len(x)))
            bs = np.array([fit_logit(x, y, C[bj]) for C in Cs])
            lo, hi = np.percentile(bs, [2.5, 97.5], axis=0)
            dd = (p - y)
            ci = bci_sel(dd, blk, nb, sel_)
            say(f"   {j + 1} {sel_.sum():6d}  {p.mean():.4f}  {y.mean():.4f}  {fmt(dd.mean(), ci)}  {th[0]:+.3f} [{lo[0]:+.3f},{hi[0]:+.3f}]  {th[1]:.3f} [{lo[1]:.3f},{hi[1]:.3f}]")
            out[key]["j"][j + 1] = dict(n=int(sel_.sum()), pred=float(p.mean()), act=float(y.mean()), diff=float(dd.mean()), diff_ci=[float(ci[0]), float(ci[1])],
                                        a=float(th[0]), a_ci=[float(lo[0]), float(hi[0])], b=float(th[1]), b_ci=[float(lo[1]), float(hi[1])])
        say(f"   (w,j) の30組 予測−実際 pt（95%の幅が0をまたがない組に *）")
        say("   w\\j " + "".join(f"{j + 1:>16d}" for j in range(6)))
        for w in range(6):
            row = f"   {w + 1}  "
            for j in range(6):
                if w == j:
                    row += f"{'-':>16}"
                    continue
                mk = (W == w)
                dd = (m[key][mk, j] - Y[mk, j]) * 100
                ci = bci_sel(dd, blk, nb, mk)
                flag = "*" if ci[0] > 0 or ci[1] < 0 else " "
                row += f"{dd.mean():+7.2f}{flag}({mk.sum():>5d})".rjust(16)
                out[key]["pair"][f"{w + 1}-{j + 1}"] = dict(n=int(mk.sum()), diff_pt=float(dd.mean()), ci_pt=[float(ci[0]), float(ci[1])])
            say(row)
    return out


def bci_sel(x, blk, nb, mask, z=1.96):
    """mask の中の x の平均の塊 bootstrap。塊の抽出は全塊で行い、mask 外は0扱いの和と件数で割る"""
    xx = np.zeros(len(mask))
    xx[mask] = x
    S = np.bincount(blk, weights=xx, minlength=nb)
    C = np.bincount(blk, weights=mask.astype(float), minlength=nb)
    rng = np.random.default_rng(2)
    pick = rng.integers(0, nb, (2000, nb))
    v = S[pick].sum(1) / np.maximum(C[pick].sum(1), 1)
    return np.percentile(v, [tail(z), 100 - tail(z)])


def bands(m, W, S2, S3, key, j, nbin=5):
    Y = {"p2": np.eye(6)[S2], "p3": np.eye(6)[S3], "pin": np.eye(6)[S2] + np.eye(6)[S3]}[key]
    notw = W != j
    p, y = m[key][notw, j], Y[notw, j]
    e = np.quantile(p, np.linspace(0, 1, nbin + 1)[1:-1])
    g = np.digitize(p, e)
    return [[float(p[g == i].mean()), float(y[g == i].mean()), int((g == i).sum())] for i in range(nbin)]


# ---------------------------------------------------------------- 印
def mark_sets(score, W):
    s = score.copy()
    s[np.arange(len(W)), W] = -np.inf
    return np.argsort(-s, axis=1, kind="stable")[:, :3]


def mark_stats(m, W, S2, S3, blk, nb, order=None):
    """◎ = 2着の見込み1位、◎○▲ = 3着内の見込み上位3。order があればその艇番順（isotonic 後の3着内）で◎○▲を決める"""
    n = len(W)
    top2 = mark_sets(m["p2"], W)[:, 0]
    mk3 = mark_sets(m["pin"] if order is None else order, W)
    hit2 = (top2 == S2).astype(float)
    in3 = (mk3 == S2[:, None]) | (mk3 == S3[:, None])
    return top2, mk3, hit2, in3.mean(1), in3.sum(1) == 2, ((mk3[:, 0] == S2)).astype(float)


def main():
    os.makedirs(OUT, exist_ok=True)
    tech = fetch_technique()
    b = load_base()
    ok = b["ok"]
    say(f"6艇そろいのレース {len(b['ids'])}R、うち1・2・3着が一意で返還なし {int(ok.sum())}R（2019-04-01〜{MAIN_TO.date()}）")

    # M2 の予測（期の外: 2020〜2023、本体: 2025-12-03〜）を base の行へ
    ex = pd.read_pickle(f"{M2}/m-preds-explore.pkl")
    mn = pd.read_pickle(f"{M2}/more-preds-main.pkl")
    idx = {r: i for i, r in enumerate(b["ids"])}

    def m2_part(t):
        piv = t.pivot(index="race_id", columns="boat", values="p_M").reindex(columns=range(1, 7)).dropna()
        rows = np.array([idx.get(r, -1) for r in piv.index])
        keep = rows >= 0
        keep[keep] = ok[rows[keep]]
        P = piv.to_numpy()[keep]
        return rows[keep], P / P.sum(1, keepdims=True)

    def span(b0, rows, P):
        s = {k: v[rows] for k, v in b0.items()}
        return s, P

    parts = {}
    for y in (2020, 2021, 2022, 2023):
        parts[y] = m2_part(ex[(ex["d"] >= f"{y}-01-01") & (ex["d"] < f"{y + 1}-01-01")])
    parts["main"] = m2_part(mn)
    for k, (r, P) in parts.items():
        say(f"M2 の予測 {k}: {len(r)}R（有効なレース）")

    def build(keys):
        rows = np.concatenate([parts[k][0] for k in keys])
        P = np.concatenate([parts[k][1] for k in keys])
        s = {kk: v[rows] for kk, v in b.items()}
        s["P"] = P
        s["blk"], s["nb"] = blocks_of(s["ids"])
        return s

    S23, SM = build([2023]), build(["main"])
    L2022 = build([2020, 2021, 2022])
    L2023 = build([2020, 2021, 2022, 2023])
    say(f"2023: {len(S23['ids'])}R（学びは2022年まで）、本体の期: {len(SM['ids'])}R（{pd.Timestamp(SM['d'].min()).date()}〜{pd.Timestamp(SM['d'].max()).date()}）")
    assert SM["d"].min() >= MAIN_FROM.to_datetime64()

    res = {}
    # ------------------------------------------------------------ B1
    say("\n======== B1 較正: M2+Henery–Stern の w 条件つき（本体の期）========")
    mm = model_set(SM["P"], SM["W"], SM["v"], None, None, which=("i",))["i"]
    res["B1"] = calibration(mm, SM["W"], SM["S2"], SM["S3"], SM["blk"], SM["nb"], "本体の期 (i) M2+HS")
    res["B1"]["bands_5_6"] = {}
    for key, nm in (("p2", "2着"), ("pin", "3着内")):
        for j in (4, 5):
            bd = bands(mm, SM["W"], SM["S2"], SM["S3"], key, j)
            res["B1"]["bands_5_6"][f"{key}-{j + 1}"] = bd
            say(f"   {j + 1}号艇 {nm} 予測の5分位 予測/実際: " + "　".join(f"{p:.3f}/{a:.3f}" for p, a, _ in bd))

    # ------------------------------------------------------------ B2
    say("\n======== B2 決まり手 × 1着の艇ごとの2着・3着の艇の分布（記述と再現）========")
    T = np.array([tech.get(r, ["?", "-"])[1] for r in b["ids"]])
    ERA = np.array([tech.get(r, ["?", "-"])[0] for r in b["ids"]])
    bd = b["d"]
    in_learn = ok & (bd >= LEARN_FROM.to_datetime64()) & (bd < np.datetime64("2024-01-01"))
    in_main = ok & (bd >= MAIN_FROM.to_datetime64()) & (bd <= MAIN_TO.to_datetime64())
    say(f"決まり手が付かない（None）: 学び {int((in_learn & ~np.isin(T, TECHS)).sum())}/{int(in_learn.sum())}R、本体 {int((in_main & ~np.isin(T, TECHS)).sum())}/{int(in_main.sum())}R。これらと「逃げ抜き」は除く")
    say("決まり手の割合（有効なレース中、%）: 区分ごと")
    res["B2"] = dict(label_share={}, cells={})
    groups = [("kb 2023", (ERA == "kb") & ok & (bd >= np.datetime64("2023-01-01")) & (bd < np.datetime64("2024-01-01"))),
              ("kb 2024", (ERA == "kb") & ok & (bd >= np.datetime64("2024-01-01")) & (bd < np.datetime64("2025-01-01"))),
              ("kb 2025", (ERA == "kb") & ok & (bd >= np.datetime64("2025-01-01"))),
              ("main 本体の期", (ERA == "main") & in_main)]
    say("  区分            n      " + "  ".join(f"{t:>6s}" for t in TECHS) + "   | 1着が1号艇のレース中: " + " ".join(f"{t}" for t in TECHS))
    for nm, g in groups:
        g1 = g & (b["W"] == 0)
        row = [(T[g] == t).mean() * 100 for t in TECHS]
        row1 = [(T[g1] == t).mean() * 100 for t in TECHS]
        say(f"  {nm:14s}{int(g.sum()):7d}  " + "  ".join(f"{v:6.2f}" for v in row) + "   | " + " ".join(f"{v:5.2f}" for v in row1))
        res["B2"]["label_share"][nm] = dict(n=int(g.sum()), all=row, w1=row1)
    say("  逃げ・まくり等と1着の艇番: 逃げで1着が1号艇でない割合（前付け等で進入のコースと艇番がずれる）")
    for nm, g in (("学び 2019-04〜2023", in_learn), ("本体の期", in_main)):
        for t in TECHS:
            gt = g & (T == t)
            if gt.sum():
                say(f"    {nm} {t}: n={int(gt.sum())}  1着の艇番 " + " ".join(f"{k + 1}:{(b['W'][gt] == k).mean() * 100:.1f}%" for k in range(6)))
    in_learn23 = ok & (bd >= LEARN_FROM.to_datetime64()) & (bd < np.datetime64("2024-01-01"))

    def tech_cells(mask):
        c = {}
        for t in TECHS:
            for w in range(6):
                g = mask & (T == t) & (b["W"] == w)
                n = int(g.sum())
                if n:
                    c[(t, w)] = (n, np.bincount(b["S2"][g], minlength=6) / n, np.bincount(b["S3"][g], minlength=6) / n)
        return c

    cl, cm = tech_cells(in_learn23), tech_cells(in_main)
    tab_all = make_tables(sel(b, in_learn23))
    ref2 = tab_all["N2"] / tab_all["N2"].sum(1, keepdims=True)
    say("  セル（決まり手×1着の艇）でn≥100が両期にある物。2着の分布(%)と、学び→本体の差(pt)。差が±3pt を超えた艇を右に")
    nbig = nok2 = nok3 = 0
    cell_rows = []
    for (t, w), (n1_, p2a, p3a) in cl.items():
        if (t, w) not in cm or n1_ < 100 or cm[(t, w)][0] < 100:
            continue
        n2_, p2b, p3b = cm[(t, w)][0], cm[(t, w)][1], cm[(t, w)][2]
        d2, d3 = (p2b - p2a) * 100, (p3b - p3a) * 100
        d2[w] = d3[w] = 0
        big2 = [f"{j + 1}号艇{d2[j]:+.1f}" for j in range(6) if abs(d2[j]) > 3]
        big3 = [f"{j + 1}号艇{d3[j]:+.1f}" for j in range(6) if abs(d3[j]) > 3]
        nbig += 1
        nok2 += not big2
        nok3 += not big3
        shift = np.abs(p2a - ref2[w]) * 100
        shift[w] = 0
        say(f"    {t}・{w + 1}号艇1着 n={n1_}/{n2_}  2着 学び " + " ".join(f"{x * 100:4.1f}" for x in p2a) + " 本体 " + " ".join(f"{x * 100:4.1f}" for x in p2b)
            + f"  最大差 {np.abs(d2).max():.1f}pt  3着の最大差 {np.abs(d3).max():.1f}pt  w条件のみとの最大差(学び) {shift.max():.1f}pt  超過: 2着[{','.join(big2)}] 3着[{','.join(big3)}]")
        cell_rows.append(dict(tech=t, w=w + 1, n_learn=n1_, n_main=n2_, p2_learn=p2a.tolist(), p2_main=p2b.tolist(), p3_learn=p3a.tolist(), p3_main=p3b.tolist(),
                              max_d2=float(np.abs(d2).max()), max_d3=float(np.abs(d3).max()), max_shift_vs_w_only=float(shift.max())))
    say(f"  n≥100 が両期にあるセル {nbig} のうち、2着の差が全艇±3pt 以内 {nok2}、3着の差が全艇±3pt 以内 {nok3}")
    res["B2"]["cells"] = cell_rows
    res["B2"]["summary"] = dict(n_cells=nbig, ok2=nok2, ok3=nok3)
    small = sum(1 for (t, w), v in cl.items() if v[0] < 100 or (t, w) not in cm or cm[(t, w)][0] < 100)
    say(f"  （n<100 でどちらかの期が薄い、または片方に無いセル {small} は上に出さない）")

    # ------------------------------------------------------------ B3
    say("\n======== B3 印の案: 2023 で選ぶ（学びは2022年まで）========")
    ratio22 = ratio_table(L2022["P"], L2022["W"], L2022["S2"])
    tab22 = make_tables(sel(b, ok & (bd >= LEARN_FROM.to_datetime64()) & (bd < np.datetime64("2023-01-01"))))
    say(f"学びの表 2019-04〜2022: {tab22['R']}R。2023: {len(S23['ids'])}R")
    ms23 = model_set(S23["P"], S23["W"], S23["v"], tab22, ratio22)
    W, S2, S3, blk, nb = S23["W"], S23["S2"], S23["S3"], S23["blk"], S23["nb"]
    met = {k: dict(b2=brier2(m, W, S2), b3=brier3(m, W, S3), ll=ll_in(m, W, S2, S3)) for k, m in ms23.items()}
    res["B3_2023"] = {}
    say("  案                          2着 Brier(5艇の和)  w=1  w=2〜6   3着 Brier   3着内 log loss(5艇の和)")
    for k in ms23:
        w1 = W == 0
        say(f"  {LABEL[k]:30s} {met[k]['b2'].mean():.4f}   {met[k]['b2'][w1].mean():.4f}  {met[k]['b2'][~w1].mean():.4f}   {met[k]['b3'].mean():.4f}   {met[k]['ll'].mean():.4f}")
    say("  (i) との差（案−(i)、負が良い）。4案の多重は z=2.5 の幅（無条件・q_nw は参考）")
    winners = []
    for k in ["ii", "iii", "iv", "q", "qnw"]:
        row = {}
        for nm in ("b2", "b3", "ll"):
            d = met[k][nm] - met["i"][nm]
            z = 2.5 if k in CANDS else 1.96
            row[nm] = (d.mean(), bci(d, blk, nb, z=z))
        res["B3_2023"][k] = {nm: dict(diff=float(v[0]), ci=[float(v[1][0]), float(v[1][1])]) for nm, v in row.items()}
        say(f"  {LABEL[k]:30s} 2着Brier {fmt(*row['b2'])}   3着Brier {fmt(*row['b3'])}   3着内LL {fmt(*row['ll'])}")
        if k in CANDS and row["b2"][1][1] < 0:
            winners.append(k)
    chosen = min(winners, key=lambda k: met[k]["b2"].mean()) if winners else "i"
    say(f"  勝ちの線（(i) より2着 Brier が良く z=2.5 の幅が0の下）を満たす案: {winners or 'なし'} → 選ぶ {LABEL[chosen]}")
    res["chosen"] = chosen
    # 3着: w だけを条件にした3着が無条件より良いか（2023、記述）
    for a, c in (("ii", "q"), ("ii", "qnw"), ("i", "q"), ("i", "qnw")):
        d = met[a]["b3"] - met[c]["b3"]
        say(f"  3着 Brier {LABEL[a]} − {LABEL[c]}: {fmt(d.mean(), bci(d, blk, nb))}（3着を w で条件づける利得）")
    # 印: 2023 で案の間の違い
    say("  印が違うレースの割合（2023、案の間）: ◎(2着の見込み1位)が違う割合 / ◎○▲(3着内の見込み上位3)の組が違う割合")
    mk = {k: (mark_sets(m["p2"], W)[:, 0], np.sort(mark_sets(m["pin"], W), 1)) for k, m in ms23.items() if k in CANDS}
    dif = {}
    for a in range(len(CANDS)):
        for c in range(a + 1, len(CANDS)):
            ka, kc = CANDS[a], CANDS[c]
            d1 = (mk[ka][0] != mk[kc][0]).mean() * 100
            d3 = (mk[ka][1] != mk[kc][1]).any(1).mean() * 100
            dif[f"{ka}-{kc}"] = [float(d1), float(d3)]
            say(f"    {ka} と {kc}: ◎ {d1:.1f}%  ◎○▲の組 {d3:.1f}%")
    res["B3_2023"]["mark_diff"] = dif

    # ------------------------------------------------------------ 本体の期
    say("\n======== 本体の期での確かめ（選んだ1つと (i)・無条件・q_nw。学びは 2019-04〜2023 に伸ばして同じ手順で作り直す）========")
    ratio23 = ratio_table(L2023["P"], L2023["W"], L2023["S2"])
    tab23 = make_tables(sel(b, in_learn23))
    want = tuple(dict.fromkeys(["i", chosen, "q", "qnw"]))
    msM = model_set(SM["P"], SM["W"], SM["v"], tab23, ratio23, which=want)
    W, S2, S3, blk, nb = SM["W"], SM["S2"], SM["S3"], SM["blk"], SM["nb"]
    metM = {k: dict(b2=brier2(m, W, S2), b3=brier3(m, W, S3), ll=ll_in(m, W, S2, S3)) for k, m in msM.items()}
    say("  案                          2着 Brier  w=1  w=2〜6   3着 Brier   3着内 LL")
    w1 = W == 0
    for k in msM:
        say(f"  {LABEL[k]:30s} {metM[k]['b2'].mean():.4f}  {metM[k]['b2'][w1].mean():.4f}  {metM[k]['b2'][~w1].mean():.4f}   {metM[k]['b3'].mean():.4f}   {metM[k]['ll'].mean():.4f}")
    res["B3_main"] = {"models": {k: {nm: float(v.mean()) for nm, v in mt.items()} for k, mt in metM.items()}, "diff": {}}
    pairs = [(chosen, "i")] if chosen != "i" else []
    pairs += [("i", "q"), ("i", "qnw")] + ([(chosen, "q"), (chosen, "qnw")] if chosen != "i" else [])
    for a, c in pairs:
        row = {}
        for nm in ("b2", "b3", "ll"):
            d = metM[a][nm] - metM[c][nm]
            row[nm] = (d.mean(), bci(d, blk, nb))
            d2_ = d[~w1]
            row[nm + "_w26"] = (d2_.mean(), bci(d2_, blk[~w1], nb))
        res["B3_main"]["diff"][f"{a}-{c}"] = {nm: dict(diff=float(v[0]), ci=[float(v[1][0]), float(v[1][1])]) for nm, v in row.items()}
        say(f"  {LABEL[a]} − {LABEL[c]}: 2着Brier {fmt(*row['b2'])}  (w=2〜6のみ {fmt(*row['b2_w26'])})  3着Brier {fmt(*row['b3'])}  3着内LL {fmt(*row['ll'])}")
    say("  3着を w で条件づける利得（本体の期）: 3着 Brier の差（負なら条件づけが良い）")
    for a, c in (("i", "q"), ("i", "qnw")):
        d = metM[a]["b3"] - metM[c]["b3"]
        say(f"    {LABEL[a]} − {LABEL[c]}: {fmt(d.mean(), bci(d, blk, nb))}")
    if tab23 is not None:
        m2_ = model_set(SM["P"], SM["W"], SM["v"], tab23, ratio23, which=("ii",))["ii"]
        for c in ("q", "qnw"):
            d = brier3(m2_, W, S3) - brier3(msM[c], W, S3)
            say(f"    経験の表(w→3着) − {LABEL[c]}: {fmt(d.mean(), bci(d, blk, nb))}")

    # ------------------------------------------------------------ 印の当たり（本体の期）
    say("\n======== 印の当たり（本体の期。w は実際の1着の艇＝「w が勝つなら」の条件つき）========")
    say("  ◎ = 2着の見込み1位。◎○▲ = 3着内(2着か3着)の見込み上位3。偶然の水準: ◎の2着率 20%、◎○▲の3着内率 40%（5艇中2艇が2着か3着）")
    # isotonic（画面の3着内%と同じ補正。2020〜2023 の期の外の予測で当てる）
    ex_fr = cat([frame(ex[(ex["d"] >= f"{y}-01-01") & (ex["d"] < f"{y + 1}-01-01")]) for y in (2020, 2021, 2022, 2023)])
    iso = fit_all(ex_fr)["b"]
    P3 = top3_prob(trifecta_probs(SM["P"], *LAMBDA))
    Qiso = iso(dict(P3=P3))
    res["marks"] = {}
    rows_out = [("i", None), (chosen, None)] if chosen != "i" else [("i", None)]
    rows_out += [("q", None), ("qnw", None), ("i", Qiso)]
    stats = {}
    for k, order in rows_out:
        nm = LABEL[k] + (" ・3着内は isotonic 後の順" if order is not None else "")
        top2, mk3, hit2, in3m, both, first3 = mark_stats(msM[k], W, S2, S3, blk, nb, order=order)
        c1, c2, c3 = bci(hit2, blk, nb), bci(in3m, blk, nb), bci(both.astype(float), blk, nb)
        stats[nm] = (top2, mk3)
        say(f"  {nm:44s} ◎の2着率 {hit2.mean() * 100:.2f}% [{c1[0] * 100:.2f}, {c1[1] * 100:.2f}]  ◎○▲の3着内率 {in3m.mean() * 100:.2f}% [{c2[0] * 100:.2f}, {c2[1] * 100:.2f}]  2・3着が両方◎○▲内 {both.mean() * 100:.2f}% [{c3[0] * 100:.2f}, {c3[1] * 100:.2f}]")
        res["marks"][nm] = dict(hit2=float(hit2.mean()), hit2_ci=[float(c1[0]), float(c1[1])], in3=float(in3m.mean()), in3_ci=[float(c2[0]), float(c2[1])],
                                both=float(both.mean()), both_ci=[float(c3[0]), float(c3[1])],
                                hit2_w1=float(hit2[w1].mean()), hit2_w26=float(hit2[~w1].mean()), in3_w1=float(in3m[w1].mean()), in3_w26=float(in3m[~w1].mean()))
        say(f"      1着が1号艇: ◎の2着率 {hit2[w1].mean() * 100:.2f}%・◎○▲の3着内率 {in3m[w1].mean() * 100:.2f}%（{int(w1.sum())}R）／ 2〜6号艇: {hit2[~w1].mean() * 100:.2f}%・{in3m[~w1].mean() * 100:.2f}%（{int((~w1).sum())}R）")
    say("  案の間で印が違うレースの割合（本体の期）")
    names = list(stats)
    base_nm = names[0]
    res["marks"]["diff"] = {}
    for nm in names[1:]:
        d1 = (stats[base_nm][0] != stats[nm][0]).mean() * 100
        d3 = (np.sort(stats[base_nm][1], 1) != np.sort(stats[nm][1], 1)).any(1).mean() * 100
        say(f"    {base_nm} と {nm}: ◎が違う {d1:.1f}%・◎○▲の組が違う {d3:.1f}%")
        res["marks"]["diff"][nm] = [float(d1), float(d3)]
    d_iso = (np.sort(stats[base_nm][1], 1) != np.sort(stats[names[-1]][1], 1)).any(1)
    say(f"  isotonic 後の順に合わせると組が変わるレース {d_iso.mean() * 100:.1f}%（◎○▲の3着内率の差は上の行）")

    json.dump(res, open(f"{OUT}/marks.json", "w"), ensure_ascii=False, indent=1, default=lambda o: o.tolist() if hasattr(o, "tolist") else str(o))
    open(f"{OUT}/marks.txt", "w").write("\n".join(LOG) + "\n")


if __name__ == "__main__":
    main()

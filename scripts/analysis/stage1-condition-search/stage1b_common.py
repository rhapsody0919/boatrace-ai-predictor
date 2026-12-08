"""段1b の共通部品: 回収の表・買い目の束・要約・回収の測り方・2023 の関門。

選びの段（stage1b_a.py・stage1b_b.py・stage1b_c_*.py の select）は load_table(sel_only=True) で 2023-01-01 より前だけを読む。
関門（stage1b_gate.py）だけが 2023 を測る。2024-01-01 以降は roi_table.pkl に無い（roi_table.py が切る）。
回収（％）＝ Σ払戻 ÷ Σ（組の数）。払戻は 100円あたり（円）。単位のレース＝その買い目のレースの合計。
"""
import itertools
import os

import numpy as np
import pandas as pd

OUT_DIR = os.environ.get("OUT_DIR", os.path.expanduser("~/.config/ryujin/private/ai-prediction/stage1"))
RES_DIR = os.environ.get("RES_DIR", os.path.join(OUT_DIR, "stage1b"))
SEL_END = pd.Timestamp("2023-01-01")  # 選びの段はこれより前だけ
CONFIRM_RACES = 106000  # 確認の期のレース数（目安。段1の手順書）
HALF_MAX = 8.0  # 半分の幅の上限（pt、目安・根拠なし）
PERMS = list(itertools.permutations(range(1, 7), 3))  # 120 組（艇番 1〜6）
PERM_IDX = {p: i for i, p in enumerate(PERMS)}
COMBS = list(itertools.combinations(range(1, 7), 3))  # 3連複 20 組
COMB_IDX = {c: i for i, c in enumerate(COMBS)}


def load_table(sel_only=True) -> pd.DataFrame:
    T = pd.read_pickle(f"{OUT_DIR}/{os.environ.get('ROI_TABLE', 'roi_table.pkl')}")
    if sel_only:
        T = T[T["d"] < SEL_END]
    T = T.reset_index()
    if "race_id" not in T:
        T = T.rename(columns={"index": "race_id"})
    T["year"] = T["d"].dt.year
    T["block"] = pd.factorize(T["d"].dt.strftime("%Y%m%d") + "-" + T["v"].astype(str))[0]
    T["hit3"] = [PERM_IDX[tuple(map(int, s.split("-")))] for s in T["tri"]]
    T["hit3f"] = [COMB_IDX[tuple(map(int, s.split("=")))] for s in T["trio"]]
    T["fgc"] = T["fg"].map({"male": 0, "mixed": 1, "female": 2}).fillna(-1).astype(int)
    T["month"] = T["d"].dt.month
    T["outm"] = T[["m24", "m25", "m26"]].max(axis=1)
    T["m2_56max"] = T[["m25", "m26"]].max(axis=1)
    return T


# ---- 買い目 ----------------------------------------------------------------
def _mask3(f):
    return np.array([bool(f(p)) for p in PERMS])


def _mask3f(f):
    return np.array([bool(f(c)) for c in COMBS])


BUNDLES_3T = {
    "T1_1着1": _mask3(lambda p: p[0] == 1),
    "T2_1-2流し": _mask3(lambda p: p[:2] == (1, 2)),
    "T3_1-3流し": _mask3(lambda p: p[:2] == (1, 3)),
    "T4_123-124-132-134": _mask3(lambda p: p in {(1, 2, 3), (1, 2, 4), (1, 3, 2), (1, 3, 4)}),
    "T5_1が3着内に無い": _mask3(lambda p: 1 not in p),
    "T6_1着が1以外": _mask3(lambda p: p[0] != 1),
    "T7_1着が5か6": _mask3(lambda p: p[0] in (5, 6)),
    "T8_1が2着か3着": _mask3(lambda p: 1 in p[1:]),
    "T9_5か6を含み1を含まない": _mask3(lambda p: 1 not in p and (5 in p or 6 in p)),
}
BUNDLES_3F = {
    "T10_3複 1を含む": _mask3f(lambda c: 1 in c),
    "T11_3複 1を含まない": _mask3f(lambda c: 1 not in c),
    "T12_3複 1を含まず5か6を含む": _mask3f(lambda c: 1 not in c and (5 in c or 6 in c)),
}
MIN_LEAF = {  # B の葉の最小件数（要る件数に合わせる。計画の固定）
    "単勝1": 2000, "単勝2": 8000, "単勝3": 8000, "単勝4": 20000, "単勝5": 20000, "単勝6": 20000, "単勝1以外": 20000,
    "T1_1着1": 2000, "T2_1-2流し": 2000, "T3_1-3流し": 2000, "T4_123-124-132-134": 2000, "T10_3複 1を含む": 2000,
}


def min_leaf(name):
    return MIN_LEAF.get(name, 20000)


def build_bets(T: pd.DataFrame) -> dict:
    """買い目名 → (ret[N], k, valid[N])。ret はレースごとの払戻の合計（円/100円）"""
    pw, p3, p3f = T["pw"].to_numpy(), T["p3"].to_numpy(), T["p3f"].to_numpy()
    win, h3, h3f = T["win"].to_numpy(), T["hit3"].to_numpy(), T["hit3f"].to_numpy()
    ok = np.ones(len(T), bool)
    bets = {}
    for b in range(1, 7):
        bets[f"単勝{b}"] = (pw * (win == b), 1, ok)
    bets["単勝1以外"] = (pw * (win != 1), 5, ok)
    for name, m in BUNDLES_3T.items():
        bets[name] = (p3 * m[h3], int(m.sum()), ok)
    ok3f = ~np.isnan(p3f)
    for name, m in BUNDLES_3F.items():
        bets[name] = (np.nan_to_num(p3f) * m[h3f], int(m.sum()), ok3f)
    return bets


# ---- 要約（A） -------------------------------------------------------------
def make_summaries(T: pd.DataFrame, cuts: dict | None = None):
    """要約 → 整数コード（-1 は欠け）。cuts は 2019〜2022 の分位の切れ目（無ければ今の T から作る）"""
    if cuts is None:
        cuts = {c: np.nanquantile(T[c], [0.25, 0.5, 0.75]).tolist() for c in ("nwr_range", "outm", "nwr_in_minus_out")}
        cuts["m2_56max"] = float(np.nanquantile(T["m2_56max"], 2 / 3))
    S = {}

    def q4(col):
        c = cuts[col]
        x = T[col].to_numpy()
        return np.where(np.isnan(x), -1, np.digitize(x, c))  # 0..3、欠けは -1

    S["n_a1"] = (np.minimum(T["n_a1"].to_numpy(), 3), ["0人", "1人", "2人", "3人以上"])
    S["勝率の幅"] = (q4("nwr_range"), ["Q1小", "Q2", "Q3", "Q4大"])
    S["1号艇勝率順位"] = (T["nwr_rank1"].to_numpy() - 1, [f"{i}位" for i in range(1, 7)])
    S["1号艇モーター順位"] = (T["m2_rank1"].to_numpy() - 1, [f"{i}位" for i in range(1, 7)])
    S["外最大モーター2連"] = (q4("outm"), ["Q1低", "Q2", "Q3", "Q4高"])
    S["内外勝率差"] = (q4("nwr_in_minus_out"), ["Q1外強", "Q2", "Q3", "Q4内強"])
    crowd = (T["nwr_rank1"].to_numpy() == 1) & (T["clsn1"].to_numpy() >= 3)
    high = T["m2_56max"].to_numpy() >= cuts["m2_56max"]
    S["H56代理"] = (np.where(crowd & high, 0, np.where(crowd, 1, 2)), ["1号艇に集まる×56モーター高", "1号艇に集まる×56モーター高くない", "集まらない"])
    venue = T["v"].to_numpy()
    S["会場"] = (pd.factorize(venue, sort=True)[0], [f"v{x}" for x in np.unique(venue)])
    return S, cuts


PAIR_KEYS = ["n_a1", "勝率の幅", "1号艇勝率順位", "1号艇モーター順位", "外最大モーター2連", "内外勝率差", "H56代理"]


# ---- 回収の測り方 -----------------------------------------------------------
def cluster_se(ret, k, block, mask=None):
    """比 Σret/(kn) の塊（日×場）の標準誤差（％pt）と点。mask は対象レース"""
    if mask is not None:
        ret, block = ret[mask], block[mask]
    n = len(ret)
    if n == 0:
        return np.nan, np.nan, 0
    roi = ret.sum() / (k * n)
    ub, inv = np.unique(block, return_inverse=True)
    s = np.bincount(inv, ret - roi * k, len(ub))
    se = np.sqrt((s ** 2).sum()) / (k * n)
    return roi, se, n


def block_boot(ret, k_arr, block, n=2000, seed=0):
    """塊の bootstrap。(点, 下限z1.96, 上限z1.96, 下限z2.94, 上限z2.94)"""
    rng = np.random.default_rng(seed)
    ub, inv = np.unique(block, return_inverse=True)
    v = np.bincount(inv, ret, len(ub))
    s = np.bincount(inv, k_arr, len(ub))
    idx = rng.integers(0, len(ub), (n, len(ub)))
    boot = v[idx].sum(1) / s[idx].sum(1)
    return (v.sum() / s.sum(), *np.percentile(boot, [2.5, 97.5, 0.164, 99.836]))


def drop_top(ret, k_arr, frac=0.01):
    """上位 frac のレース（ret/k の大きい順）を除いた回収。最大1件を除いた回収も"""
    r = ret / k_arr
    m = max(1, int(np.ceil(len(r) * frac)))
    order = np.argsort(-r)
    keep = np.ones(len(r), bool)
    keep[order[:m]] = False
    keep1 = np.ones(len(r), bool)
    keep1[order[0]] = False
    return ret[keep].sum() / k_arr[keep].sum(), ret[keep1].sum() / k_arr[keep1].sum()


def summarize(ret, k_arr, block, year, with_boot=True, boot_n=2000):
    """候補の全指標: 点・件数・年ごと・上位1%除き・塊 bootstrap"""
    out = {"n": int(len(ret))}
    if len(ret) == 0:
        return out
    out["roi"] = ret.sum() / k_arr.sum()
    out["roi_ex1pct"], out["roi_ex_max"] = drop_top(ret, k_arr)
    out["by_year"] = {int(y): (round(float(ret[year == y].sum() / k_arr[year == y].sum()), 1), int((year == y).sum())) for y in np.unique(year)}
    if with_boot:
        p, lo, hi, lo3, hi3 = block_boot(ret, k_arr, block, boot_n)
        out.update(boot_lo196=lo, boot_hi196=hi, boot_lo294=lo3, boot_hi294=hi3)
    return out


def half_width(se_pool, n_region, n_pool_races):
    """確認の期での 半分の幅（z=2.94）。確認 106,000R へ按分した件数 n_conf で、プールの SE を読み替える"""
    n_conf = CONFIRM_RACES * n_region / n_pool_races
    return 2.94 * se_pool * np.sqrt(n_region / n_conf), n_conf


def gate(sel: dict, test: dict, hw: float) -> dict:
    """2023 の関門。sel / test は summarize の結果。sel['by_year'] は 2020〜2022 の各年（honest なもの）"""
    yrs = [sel["by_year"].get(y, (np.nan, 0))[0] for y in (2020, 2021, 2022)]
    checks = {
        "点≥100": test.get("roi", -1) >= 100,
        "z1.96下限≥97": test.get("boot_lo196", -1) >= 97,
        "上位1%除き≥90": test.get("roi_ex1pct", -1) >= 90,
        "半分の幅≤8pt": hw <= HALF_MAX,
        "2020-22各年≥95": all(y >= 95 for y in yrs),
    }
    return {"checks": {k: bool(v) for k, v in checks.items()}, "pass": bool(all(checks.values()))}


# ---- 木の特徴（B） ---------------------------------------------------------
def tree_features(T: pd.DataFrame) -> pd.DataFrame:
    cols = ["v", "rn", "grade", "sd", "stage", "fixed_course", "fgc", "month", "nwr_std", "nwr_range", "nwr_in_minus_out", "nwr_top_boat",
            "nwr_rank1", "nwr_rank5", "nwr_rank6", "nwr_56_minus_1", "nwr_56_minus_234", "m2_std", "m2_range", "m2_in_minus_out", "m2_top_boat",
            "m2_rank1", "m2_rank5", "m2_rank6", "m2_56_minus_1", "m2_56_minus_234", "n_a1", "n_b2", "a1_in_56", "outm", "m2_56max"]
    for c in ("nwr", "lwr", "m2", "clsn", "maezuke", "form", "age"):
        cols += [f"{c}{b}" for b in range(1, 7)]
    return T[cols]


def ratio_se(ret, kk, block):
    """比 Σret/Σkk の塊（日×場）の標準誤差（％pt）。kk はレースごとの組の数（可変）"""
    roi = ret.sum() / kk.sum()
    ub, inv = np.unique(block, return_inverse=True)
    s = np.bincount(inv, ret - roi * kk, len(ub))
    return roi, np.sqrt((s ** 2).sum()) / kk.sum()

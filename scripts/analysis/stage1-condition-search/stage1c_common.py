"""段1c の共通部品: 3連単を買うファンの型（F）と、外す組の形（shape）、条件の要約（cell）、交互作用の測り方。

回収（％）＝ Σ払戻 ÷ Σ（組の数）。払戻は 100円あたり（円）。1レースの合計。
型 F（組の集合）・形 s（組の部分集合）。F′ ＝ 条件 c のレースだけ F から s を外す。F″ ＝ 全レースで s を外す。
交互作用 I ＝ R(F′) − R(F″)。対照 J ＝ R(F′) − R(F‴)（F‴＝ s を c と同じ割合だけ無作為に外した期待値）。
選びの段は load_race_table(sel_only=True) で 2023-01-01 より前だけを読む。2024-01-01 以降は roi_table.pkl に無い。
"""
import os
import sys

import numpy as np
import pandas as pd

sys.path.insert(0, os.path.dirname(__file__))
from stage1b_common import PERMS, PERM_IDX, SEL_END, drop_top  # noqa: E402,F401
from train_eval import trifecta_probs  # noqa: E402

OUT_DIR = os.environ.get("OUT_DIR", os.path.expanduser("~/.config/ryujin/private/ai-prediction/stage1"))
RES_DIR = os.path.join(OUT_DIR, "stage1c")
os.makedirs(RES_DIR, exist_ok=True)
CONFIRM_RACES = 106000
L2, L3 = 0.6, 0.5  # 登録したモデルの λ（registered.json）
NS = (5, 10, 20)

# ---- 型と形 -----------------------------------------------------------------
def _m(f):
    return np.array([bool(f(p)) for p in PERMS])


FIXED_TYPES = {  # オッズ無しで作れる物（事前に固定）
    "F1": _m(lambda p: p[0] == 1),
    "F2": _m(lambda p: p[0] == 1 and p[1] in (2, 3)),
    "F3": _m(lambda p: set(p) <= {1, 2, 3, 4}),
    "F0": np.ones(120, bool),
}
SHAPES = {
    "56含む": _m(lambda p: 5 in p or 6 in p),
    "56両方": _m(lambda p: 5 in p and 6 in p),
    "内3艇のみ": _m(lambda p: set(p) <= {1, 2, 3}),
    **{f"{k}着": _m(lambda p, k=k: p[0] == k) for k in range(1, 7)},
}
# 選びの家族（型, 形）。意味のある物だけ。F0 は物差し（家族に入れない）、F2×56含む は F5 と同じ
FAMILY_TS = (
    [("F1", s) for s in ("56含む", "56両方", "内3艇のみ")]
    + [("F2", "内3艇のみ")]
    + [("F3", f"{k}着") for k in (1, 2, 3, 4)] + [("F3", "内3艇のみ")]
    + [(f"M{n}", s) for n in NS for s in ["1着", "2着", "3着", "4着", "5着", "6着", "56含む", "56両方", "内3艇のみ"]]
)
DESC_TS = [("F0", s) for s in SHAPES] + [("F2", "56含む")]
MODEL_TYPES = {f"M{n}" for n in NS}
GATE_AXES = ["1号艇の級", "外最大モーター2連", "内外勝率差", "女子戦", "モデル1号艇確率"]
DESC_AXES = ["勝率差（1号艇−他の最高）", "A1の人数", "グレード", "段階", "会場"]


# ---- 表 ---------------------------------------------------------------------
def load_race_table(sel_only=True):
    T = pd.read_pickle(f"{OUT_DIR}/roi_table.pkl")
    if sel_only:
        T = T[T["d"] < SEL_END]
    T = T.reset_index()
    if "race_id" not in T:
        T = T.rename(columns={"index": "race_id"})
    T["year"] = T["d"].dt.year
    T["block"] = pd.factorize(T["d"].dt.strftime("%Y%m%d") + "-" + T["v"].astype(str))[0]
    T["hit"] = [PERM_IDX[tuple(map(int, s.split("-")))] for s in T["tri"]]
    T["outm"] = T[["m24", "m25", "m26"]].max(axis=1)
    T["gap1"] = T["nwr1"] - T[[f"nwr{b}" for b in range(2, 7)]].max(axis=1)
    return T


def model_top(T, K=20):
    """T の各レースのモデルの確率の上位 K 組（並びの添字、確率の大きい順）と、1号艇の1着確率。無ければ -1・NaN"""
    P = pd.read_pickle(f"{OUT_DIR}/preds.pkl").set_index("race_id")
    pos = P.index.get_indexer(T["race_id"])
    ok = pos >= 0
    top = np.full((len(T), K), -1, np.int16)
    p1 = np.full(len(T), np.nan)
    rows = np.where(ok)[0]
    for i in range(0, len(rows), 40000):
        r = rows[i:i + 40000]
        pm = np.stack(P["p_full"].to_numpy()[pos[r]])
        pm = pm / pm.sum(1, keepdims=True)
        tp = trifecta_probs(pm, L2, L3)
        top[r] = np.argsort(-tp, axis=1)[:, :K]
        p1[r] = pm[:, 0]
    return top, p1


def q4(x, cuts):
    return np.where(np.isnan(x), -1, np.digitize(x, cuts))


def make_cuts(T, p1):
    s = (T["d"] < SEL_END).to_numpy()
    cuts = {}
    for name, x in (("outm", T["outm"].to_numpy()), ("inmo", T["nwr_in_minus_out"].to_numpy()), ("gap1", T["gap1"].to_numpy()), ("p1", p1)):
        cuts[name] = np.nanquantile(x[s], [0.25, 0.5, 0.75]).tolist()
    return cuts


def make_axes(T, p1, cuts):
    """軸名 → (コード（-1 は欠け）, 水準名)"""
    A = {}
    A["1号艇の級"] = (T["clsn1"].fillna(0).astype(int).to_numpy() - 1, ["B2", "B1", "A2", "A1"])
    A["外最大モーター2連"] = (q4(T["outm"].to_numpy(), cuts["outm"]), ["Q1低", "Q2", "Q3", "Q4高"])
    A["内外勝率差"] = (q4(T["nwr_in_minus_out"].to_numpy(), cuts["inmo"]), ["Q1外強", "Q2", "Q3", "Q4内強"])
    A["女子戦"] = (T["fg"].map({"male": 0, "mixed": 1, "female": 2}).fillna(-1).astype(int).to_numpy(), ["男子", "混合", "女子"])
    A["モデル1号艇確率"] = (q4(p1, cuts["p1"]), ["Q1低", "Q2", "Q3", "Q4高"])
    A["勝率差（1号艇−他の最高）"] = (q4(T["gap1"].to_numpy(), cuts["gap1"]), ["Q1", "Q2", "Q3", "Q4"])
    A["A1の人数"] = (np.minimum(T["n_a1"].to_numpy(), 3), ["0人", "1人", "2人", "3人以上"])
    A["グレード"] = (T["grade"].to_numpy(), [f"g{x}" for x in range(int(T["grade"].max()) + 1)])
    A["段階"] = (T["stage"].to_numpy(), [f"s{x}" for x in range(int(T["stage"].max()) + 1)])
    A["会場"] = (T["v"].to_numpy() - 1, [f"v{x}" for x in range(1, int(T["v"].max()) + 1)])
    return A


# ---- 型 × 形ごとのレースごとの量 --------------------------------------------
def type_shape_arrays(T, top, tname, sname, refund_mask=None):
    """(A, B, Ks, Kns, Fk): A＝形 s の組の払戻（円/100円）、B＝s 以外の組の払戻、Ks・Kns＝それぞれの組の数、Fk＝型の組の数。
    refund_mask（レース×120 の bool、返還される組）があれば、返還の組に 100 円を足す（組の払戻に加える）"""
    s = SHAPES[sname]
    h, p3 = T["hit"].to_numpy(), T["p3"].to_numpy()
    n = len(T)
    if tname in FIXED_TYPES:
        f = FIXED_TYPES[tname]
        inF = f[h]
        A = np.where(inF & s[h], p3, 0.0)
        B = np.where(inF & ~s[h], p3, 0.0)
        Ks = np.full(n, float((f & s).sum()))
        Kns = np.full(n, float((f & ~s).sum()))
        if refund_mask is not None:
            Ks_rf = (refund_mask & (f & s)[None]).sum(1)
            Kns_rf = (refund_mask & (f & ~s)[None]).sum(1)
            A, B = A + 100.0 * Ks_rf, B + 100.0 * Kns_rf
    else:
        N = int(tname[1:])
        idx = top[:, :N]
        valid = idx[:, 0] >= 0
        idc = np.where(idx >= 0, idx, 0)
        inF = (idc == h[:, None]).any(1) & valid
        Ks = (s[idc] & (idx >= 0)).sum(1).astype(float)
        Kns = ((~s)[idc] & (idx >= 0)).sum(1).astype(float)
        A = np.where(inF & s[h], p3, 0.0)
        B = np.where(inF & ~s[h], p3, 0.0)
        if refund_mask is not None:
            rows = np.arange(n)[:, None]
            rm = refund_mask[rows, idc] & (idx >= 0)
            A = A + 100.0 * (rm & s[idc]).sum(1)
            B = B + 100.0 * (rm & ~s[idc]).sum(1)
    return A, B, Ks, Kns


# ---- 比と差の標準誤差・bootstrap -------------------------------------------
class Blocks:
    def __init__(self, block):
        self.nb = int(block.max()) + 1
        self.block = block

    def sums(self, w, sel=None):
        if sel is None:
            return np.bincount(self.block, w, self.nb)
        return np.bincount(self.block[sel], w[sel], self.nb)


def diff_stat(bl: Blocks, sel, n1, d1, n2, d2):
    """比 Σn1/Σd1 − Σn2/Σd2 の点と塊の標準誤差（pt）。n・d はレースごとの量。sel は対象レース"""
    N1, D1, N2, D2 = (bl.sums(x, sel) for x in (n1, d1, n2, d2))
    if D1.sum() <= 0 or D2.sum() <= 0:
        return np.nan, np.nan
    r1, r2 = N1.sum() / D1.sum(), N2.sum() / D2.sum()
    u = (N1 - r1 * D1) / D1.sum() - (N2 - r2 * D2) / D2.sum()
    return r1 - r2, float(np.sqrt((u ** 2).sum()))


def boot_diff(bl: Blocks, sel, n1, d1, n2, d2, n=2000, seed=0):
    """塊の bootstrap での差の (点, 下限z1.96, 上限z1.96, 下限z2.94, 上限z2.94)"""
    N1, D1, N2, D2 = (bl.sums(x, sel) for x in (n1, d1, n2, d2))
    keep = (D1 + D2) > 0
    N1, D1, N2, D2 = N1[keep], D1[keep], N2[keep], D2[keep]
    rng = np.random.default_rng(seed)
    idx = rng.integers(0, len(N1), (n, len(N1)))
    b = N1[idx].sum(1) / D1[idx].sum(1) - N2[idx].sum(1) / D2[idx].sum(1)
    return (N1.sum() / D1.sum() - N2.sum() / D2.sum(), *np.percentile(b, [2.5, 97.5, 0.164, 99.836]))


def cell_parts(A, B, Ks, Kns, m, sel):
    """セル m（条件 c のレース）での F′・F″・F‴・F の（払戻, 賭け）。sel は対象のレース。F‴ の割合 q は sel 内の c の割合"""
    q = m[sel].mean() if sel.any() else 0.0
    nm = (~m).astype(float)
    F1 = (B + A * nm, Kns + Ks * nm)  # F′
    F2 = (B, Kns)  # F″
    F3 = (B + (1 - q) * A, Kns + (1 - q) * Ks)  # F‴
    F0 = (A + B, Ks + Kns)  # F
    return F1, F2, F3, F0


def bh(p, q=0.10):
    """Benjamini–Hochberg。通る物の bool"""
    p = np.asarray(p, float)
    ok = ~np.isnan(p)
    pv = np.where(ok, p, 1.0)
    m = ok.sum()
    order = np.argsort(pv)
    thr = q * (np.arange(1, len(p) + 1)) / max(m, 1)
    passed = pv[order] <= thr
    k = np.where(passed)[0].max() + 1 if passed.any() else 0
    out = np.zeros(len(p), bool)
    out[order[:k]] = True
    return out & ok

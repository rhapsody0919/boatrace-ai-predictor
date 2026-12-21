"""段1b 手法 C の部品: レース×組の長い形（単勝6・3連単120・3連複20 = 146 行）の特徴と払戻の行列。

行の並び: 0〜5 単勝（艇1〜6）、6〜125 3連単（PERMS の順）、126〜145 3連複（COMBS の順）。
特徴は発走前の値だけ（艇の特徴・組の形・レースの要約）。払戻・結果・人気は特徴に使わない。
"""
import numpy as np

from stage1b_common import COMBS, PERMS

NROW = 146
TYPE = np.array([0] * 6 + [1] * 120 + [2] * 20)
POS = np.full((NROW, 3), -1)
for i in range(6):
    POS[i, 0] = i
for i, p in enumerate(PERMS):
    POS[6 + i] = [x - 1 for x in p]
for i, c in enumerate(COMBS):
    POS[126 + i] = [x - 1 for x in c]
BOAT_F = ["nwr", "lwr", "m2", "clsn", "age", "form", "maezuke", "nwr_rank", "m2_rank"]
RACE_F = ["v", "rn", "grade", "sd", "stage", "fixed_course", "fgc", "nwr_std", "nwr_range", "nwr_in_minus_out", "nwr_top_boat", "m2_std", "m2_range",
          "m2_in_minus_out", "m2_top_boat", "m2_56_minus_1", "nwr_56_minus_1", "n_a1", "n_b2", "outm", "m2_56max", "nwr1", "m21", "clsn1", "nwr_rank1", "m2_rank1"]
COMBO_F = ["type", "a", "b", "c", "n_inside", "n_56", "has1", "sum_boats"]
FEATURES = COMBO_F + [f"{f}_p{p}" for p in (1, 2, 3) for f in BOAT_F] + RACE_F
CATEGORICAL = ["v"]


def _combo_arrays():
    pos = POS + 1  # 艇番、無しは 0
    n_in = ((pos >= 1) & (pos <= 3)).sum(1)
    n56 = ((pos == 5) | (pos == 6)).sum(1)
    has1 = (pos == 1).any(1).astype(int)
    return np.column_stack([TYPE, np.where(pos[:, 0] > 0, pos[:, 0], np.nan), np.where(pos[:, 1] > 0, pos[:, 1], np.nan),
                            np.where(pos[:, 2] > 0, pos[:, 2], np.nan), n_in, n56, has1, pos.sum(1)]).astype(np.float32)


COMBO = _combo_arrays()


def _rank(M):
    return (-np.nan_to_num(M, nan=-1e9)).argsort(1).argsort(1) + 1.0


def chunk_features(T, idx):
    """T の行 idx（整数の配列）→ X (n, 146, F) float32"""
    n = len(idx)
    sub = T.iloc[idx]
    B = {}
    for f in ("nwr", "lwr", "m2", "clsn", "age", "form", "maezuke"):
        B[f] = sub[[f"{f}{b}" for b in range(1, 7)]].to_numpy(float)
    B["nwr_rank"], B["m2_rank"] = _rank(B["nwr"]), _rank(B["m2"])
    X = np.empty((n, NROW, len(FEATURES)), np.float32)
    X[:, :, : len(COMBO_F)] = COMBO[None]
    col = len(COMBO_F)
    for p in range(3):
        pos = POS[:, p]
        for f in BOAT_F:
            g = B[f][:, np.maximum(pos, 0)]
            g[:, pos < 0] = np.nan
            X[:, :, col] = g
            col += 1
    for f in RACE_F:
        X[:, :, col] = sub[f].to_numpy(float)[:, None]
        col += 1
    return X


def chunk_pay(T, idx):
    """払戻の行列 (n,146)（円/100円）と、行の有効（3連複の払戻が欠けたレースの3連複行は無効）"""
    sub = T.iloc[idx]
    n = len(idx)
    pay = np.zeros((n, NROW), np.float32)
    r = np.arange(n)
    pay[r, sub["win"].to_numpy() - 1] = sub["pw"].to_numpy()
    pay[r, 6 + sub["hit3"].to_numpy()] = sub["p3"].to_numpy()
    p3f = sub["p3f"].to_numpy()
    ok = ~np.isnan(p3f)
    pay[r[ok], 126 + sub["hit3f"].to_numpy()[ok]] = p3f[ok]
    valid = np.ones((n, NROW), bool)
    valid[~ok, 126:] = False
    return pay, valid

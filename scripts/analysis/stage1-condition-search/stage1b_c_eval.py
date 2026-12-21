"""段1b 手法 C の期待値の行列と買い方の測り方（select と gate が共有）。"""
import os
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(__file__))
from stage1b_c_lib import NROW, TYPE, chunk_pay  # noqa: E402
from stage1b_common import RES_DIR  # noqa: E402

SCOPES = {"全券種": np.ones(NROW, bool), "単勝": TYPE == 0, "3連単": TYPE == 1, "3連複": TYPE == 2}
THRS = [70, 80, 90, 100, 110, 120, 135, 150, 175, 200, 250]
MODELS = ["tweedie", "二値×払戻"]


def load_year(T, year):
    """year の (race_row 番号, EV 2種 (n,146) ％, pay (n,146), valid)"""
    z = np.load(f"{RES_DIR}/c_pred_{year}.npz")
    rows = np.where(T["year"].to_numpy() == year)[0]
    assert (T["race_id"].to_numpy()[rows].astype(str) == z["race_id"]).all()
    pay, valid = chunk_pay(T, rows)
    ph = z["p_hit"].astype(np.float64)
    for t in (0, 1, 2):
        m = TYPE == t
        ph[:, m] /= ph[:, m].sum(1, keepdims=True)
    ev = {"tweedie": z["mu_tw"] * 100.0, "二値×払戻": ph * z["g_pay"] * 100.0}
    return rows, ev, pay, valid


def buy(ev, valid, scope, t):
    return valid & SCOPES[scope][None] & (ev >= t)

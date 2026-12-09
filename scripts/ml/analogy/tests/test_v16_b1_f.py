"""1号艇の1着の母集団 F（E-13）: b1_f_flags が F の条件を、b1_f_cell が範囲の F の件数と1号艇の1着を数えることを守る"""
import numpy as np
import pandas as pd

import v16_pool as P
import v16_scenario as SC


def races(rows):
    """(n_boats, has_absent, returned_top3, n_win, rank1)"""
    return pd.DataFrame({
        "race_id": [f"2026-09-0{i + 1}-07-12" for i in range(len(rows))],
        "n_boats": [r[0] for r in rows], "has_absent": [r[1] for r in rows],
        "returned_top3": [r[2] for r in rows], "n_win": [r[3] for r in rows],
        "rank1": pd.array([r[4] for r in rows], dtype="Int64"),
    })


def test_f_は6艇_欠場なし_上位3着に返還なし_1着1艇():
    f = P.b1_f_flags(races([
        (6, False, False, 1, 1),  # F・1号艇の1着
        (6, False, False, 1, 3),  # F・3号艇の1着
        (5, False, False, 1, 1),  # 5艇
        (6, True, False, 1, 1),  # 欠場あり
        (6, False, True, 1, 1),  # 上位3着に返還
        (6, False, False, 2, 1),  # 1着が2艇
    ]))
    assert f["f_ok"].tolist() == [True, True, False, False, False, False]
    assert f["b1_win"].tolist() == [True, False, False, False, False, False]


def test_範囲の_f_の件数と1号艇の1着():
    mask = np.array([True, True, True, False])
    f_ok = np.array([True, True, False, True])
    b1 = np.array([True, False, False, True])
    assert SC.b1_f_cell(mask, f_ok, b1) == {"n": 2, "b1_win": 1}
    assert SC.b1_f_cell(np.zeros(4, dtype=bool), f_ok, b1) == {"n": 0, "b1_win": 0}

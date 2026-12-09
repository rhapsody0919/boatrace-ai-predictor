"""5号艇・6号艇アラートの推論の純粋関数（関門・帯・新人の定義・3着内・isotonic の再現・配列の組み立て）を守る。モデルは要らない。"""
import os
import sys

import numpy as np
import pytest

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from predict import band, day_gate, from_export, gate, is_rookie, isotonic, predict, top3_prob, trifecta_probs  # noqa: E402
from test_features import inp, race  # noqa: E402

MAN = {"lambda": [0.6, 0.5], "line": {"5": 0.6061, "6": 0.5095}, "band_edges": {"5": [0.6426, 0.6897], "6": [0.5530, 0.6165]},
       "rookie_rid_over": 5069, "day_gate": {"prev_has_result_ratio": 0.9, "course_coverage": 0.8},
       "isotonic": {"eps": 1e-6, **{k: {str(b): {"x": [0.0, 1.0], "y": [0.0, 1.0]} for b in range(1, 7)} for k in ("top3", "top2")}}}


def test_gate():
    assert gate(race()) is None
    assert gate(race(bn=[1, 2, 3, 4, 5])) == "6艇がそろわない"
    assert gate(race(m2=[40, None, 1, 1, 1, 1])) == "欠けた列 m2"
    assert gate(race(st="")) == "段（stage）が無い"


def test_band_and_rookie():
    assert band(0.60, 0.6061, [0.6426, 0.6897]) is None
    assert [band(p, 0.6061, [0.6426, 0.6897]) for p in (0.6061, 0.6426, 0.70)] == [0, 1, 2]
    assert is_rookie(5070, 730, 5069) and not is_rookie(5070, 731, 5069) and not is_rookie(5069, 10, 5069) and not is_rookie(5070, np.nan, 5069)


def test_trifecta_top3_sums():
    p = np.array([[0.5, 0.2, 0.1, 0.1, 0.05, 0.05]])
    t = trifecta_probs(p, 0.6, 0.5)
    assert t.shape == (1, 120) and t.sum() == pytest.approx(1.0)
    assert top3_prob(t).sum() == pytest.approx(3.0)


def test_isotonic_matches_sklearn():
    from sklearn.isotonic import IsotonicRegression
    rng = np.random.default_rng(0)
    x = rng.uniform(0.02, 0.9, 5000)
    y = rng.uniform(size=5000) < x
    iso = IsotonicRegression(out_of_bounds="clip", y_min=1e-6, y_max=1 - 1e-6).fit(x, y)
    q = np.r_[rng.uniform(0, 1, 2000), 0.0, 1.0]
    assert np.abs(isotonic(q, iso.X_thresholds_, iso.y_thresholds_, 1e-6) - iso.predict(q)).max() < 1e-9


class Const:
    def __init__(self, v):
        self.v = v

    def predict(self, x):
        return np.full(len(x), self.v) if np.isscalar(self.v) else np.resize(self.v, len(x))


def test_predict_rows():
    """1レース1行、配列は6つ、新人の艇は p_top3_rookie を持ちアラートを出さない、関門で外したレースは書かない"""
    rs = [race("R1"), race("R2", bn=[1, 2, 3, 4, 5])]
    out, skipped, clamps = predict(inp(rs, first_run={5100: "2026-10-01"}), MAN, Const(np.array([0.05, 0.05, 0.05, 0.05, 0.4, 0.4])), Const(0.2))
    assert [s["race_id"] for s in skipped] == ["R2"] and len(out) == 1
    row = out[0]
    assert all(len(row[k]) == 6 for k in ("racer_ids", "p_win", "p_top2", "p_top3", "p_top3_rookie"))
    assert all(a < b for a, b in zip(row["p_top2"], row["p_top3"])) and sum(row["p_top2"]) == pytest.approx(2.0)
    assert clamps == {"top2": 0, "win": 0}
    assert row["p_top3_rookie"] == [None] * 5 + [0.2] and row["alert6_band"] is None and row["alert5_band"] is not None
    assert sum(row["p_win"]) == pytest.approx(1.0)


def test_predict_clamps_order():
    """補正で 2着内が 3着内を越えた艇は 3着内に、1着が 2着内を越えた艇は 2着内に抑え、新人でない艇の数を数える"""
    man = {**MAN, "isotonic": {**MAN["isotonic"], "top3": {str(b): {"x": [0.0, 1.0], "y": [0.0, 0.01]} for b in range(1, 7)}}}
    out, _, clamps = predict(inp([race()], first_run={5100: "2026-10-01"}), man, Const(np.array([0.5, 0.1, 0.1, 0.1, 0.1, 0.1])), Const(0.2))
    row = out[0]
    assert all(w <= t2 <= t3 for w, t2, t3 in zip(row["p_win"], row["p_top2"], row["p_top3"]))
    assert clamps == {"top2": 5, "win": 5}


EXPORT = dict(race_date="2026-11-10", races=[dict(race_id="R1", v=1, rn=1, grade="ippan", sd=1, stage_raw="予選", field_gender=None, boats=[
    dict(boat=b, rid=4000 + b, cls="B1", nwr=5.0, lwr=0, m2=30.0, age=30, branch=None if b == 6 else "群馬") for b in range(1, 7)])],
    history=dict(first={"4001": {"run": "2025-01-01", "female": "2026-11-01"}, "4002": {"run": None, "female": None}},
                 monthly=[], course=[dict(r=4001, m="2026-10", c=1, n=1, w1=1, t3=1, fl=0)], st_all=[dict(r=4001, m="2019-04", c=1, st_n=1, st_sum=0.1)],
                 recent=[dict(r=4001, d="2026-11-09", v=1, pos=None)], rookie_runs=[dict(r=4001, d="2026-11-09", rn=2, pos=7)]),
    prev_day=dict(date="2026-11-09", races=100, has_result=95), params=dict(rookie_min=5069))


def test_from_export_and_day_gate():
    """export.js の形を研究の配列の形に直す。日の関門は前日の結果の入りとコース別の集計の有無で止める"""
    x = from_export(EXPORT)
    r = x["races"][0]
    assert (r["bn"], r["st"], r["g"], r["br"][5]) == ([1, 2, 3, 4, 5, 6], "予選", "ippan", None)
    assert x["first_run"] == {4001: "2025-01-01"} and x["first_female"] == {4001: "2026-11-01"}
    assert x["recent"][0]["rid"] == 4001 and x["rookie_runs"][0]["pos"] == 7 and x["st_all"][0]["m"] == "2019-04"
    g = day_gate(EXPORT, EXPORT["races"], MAN)
    assert g["prev_has_result_ratio"] == 0.95 and g["course_coverage"] == pytest.approx(1 / 6) and not g["day_ok"]
    assert g["branch_non_nan"] == pytest.approx(5 / 6)

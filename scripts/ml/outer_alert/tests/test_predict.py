"""5号艇・6号艇アラートの推論の純粋関数（関門・帯・新人の定義・3着内・C1 の列と木・配列の組み立て）を守る。研究の C1 との照合は固定値で（モデルが要る所は手元だけ）。"""
import hashlib
import json
import os
import sys

import numpy as np
import pytest

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from features import M2_COLS, OWN_COLS, OWN_FACTS  # noqa: E402
from predict import MANIFEST, PERMS, band, cond_probs, cond_top, day_gate, from_export, gate, is_rookie, load_booster, predict, stage_feats, top3_prob, trifecta_probs, win_probs  # noqa: E402
from test_features import TABLE, inp, race, st  # noqa: E402

MAN = {"lambda": [0.6, 0.5], "line": {"5": 0.6061, "6": 0.5095}, "band_edges": {"5": [0.6426, 0.6897], "6": [0.5530, 0.6165]},
       "rookie_rid_over": 5069, "day_gate": {"prev_has_result_ratio": 0.9, "course_coverage": 0.8}}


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


class Const:
    def __init__(self, v):
        self.v = v

    def predict(self, x):
        return np.full(len(x), self.v) if np.isscalar(self.v) else np.resize(self.v, len(x))


def test_predict_rows():
    """1レース1行、配列は6つ、新人の艇は p_top3_rookie を持ちアラートを出さない、関門で外したレースは書かない"""
    rs = [race("R1"), race("R2", bn=[1, 2, 3, 4, 5])]
    out, skipped = predict(inp(rs, first_run={5100: "2026-10-01"}), MAN, [Const(np.array([0.05, 0.05, 0.05, 0.05, 0.4, 0.4]))], Const(0.2), [Const(1.0)], [Const(1.0)])
    assert [s["race_id"] for s in skipped] == ["R2"] and len(out) == 1
    row = out[0]
    assert all(len(row[k]) == 6 for k in ("racer_ids", "p_win", "p_top2", "p_top3", "p_top3_rookie"))
    assert all(a < b for a, b in zip(row["p_top2"], row["p_top3"])) and sum(row["p_top2"]) == pytest.approx(2.0)
    assert all(w <= t2 for w, t2 in zip(row["p_win"], row["p_top2"]))
    assert len(row["p_trifecta"]) == 120 and sum(row["p_trifecta"]) == pytest.approx(1.0)
    assert [x["first"] for x in row["cond_top"]] == [5, 1, 2] and all(len(x["next"]) == 2 for x in row["cond_top"])
    assert row["p_top3_rookie"] == [None] * 5 + [0.2] and row["alert6_band"] is None and row["alert5_band"] is not None
    assert row["alert5_band"] == band(row["p_top3"][4], MAN["line"]["5"], MAN["band_edges"]["5"])  # 札は表と同じ C1 の3着内で引く
    assert sum(row["p_win"]) == pytest.approx(1.0)


class Seen(Const):
    """渡された列を覚える"""

    def predict(self, x):
        self.x = x
        return super().predict(x)


def test_own_morning_kept_and_used():
    """manifest に own があれば4列と回数を残す。win_own の時だけ木に入れ、残した値は木に入れた値と同じ。win_own なのに回数が無ければ止まる"""
    args = (Const(0.2), [Const(1.0)], [Const(1.0)])
    rows = [st(4004, "2026-10", 5, 7, 1, 3)]
    man = {**MAN, "own": dict(table=TABLE, weight=40)}
    m = Seen(1.0)
    out, _ = predict(inp([race("R1")], st_all=rows), man, [m], *args)
    assert list(m.x.columns) == M2_COLS and out[0]["own"]["facts"] == dict(cols=OWN_FACTS, rows=[[b, 7, 1, 3] if b == 5 else [b, 0, 0, 0] for b in range(1, 7)], **{"from": "2024-11-01", "to": "2026-11-09"})
    m = Seen(1.0)
    out, _ = predict(inp([race("R1")], st_all=rows), {**man, "win_own": True}, [m], *args)
    assert list(m.x.columns) == M2_COLS + OWN_COLS and out[0]["own"]["cols"] == OWN_COLS and len(out[0]["x"][0]) == 34
    assert json.loads(json.dumps(out[0]["own"]["rows"])) == m.x[OWN_COLS].to_numpy().tolist()
    assert predict(inp([race("R1")]), man, [Const(1.0)], *args)[0][0]["own"] is None and predict(inp([race("R1")], st_all=rows), MAN, [Const(1.0)], *args)[0][0]["own"] is None
    with pytest.raises(RuntimeError):
        predict(inp([race("R1")]), {**man, "win_own": True}, [Const(1.0)], *args)
    # 表に無い級: 使わない版は own=None で朝の行を書き、使う版は止まる
    broken = {**man, "own": dict(table={}, weight=40)}
    out, _ = predict(inp([race("R1")], st_all=rows), broken, [Const(1.0)], *args)
    assert len(out) == 1 and out[0]["own"] is None
    with pytest.raises(KeyError):
        predict(inp([race("R1")], st_all=rows), {**broken, "win_own": True}, [Const(1.0)], *args)


def test_win_probs_mean():
    """木ごとに割り直してから平均する（生の値の平均を割り直すのとは違う）。1本なら前の計算とビットで同じ。空は止まる"""
    a, b = np.array([0.6, 0.1, 0.1, 0.1, 0.05, 0.05]), np.array([0.2, 0.2, 0.2, 0.2, 0.2, 1.0])
    X = np.zeros((12, 34))
    got = win_probs([Const(a), Const(b)], X)
    assert got.shape == (2, 6) and got[1] == pytest.approx((a / a.sum() + b / b.sum()) / 2) and got.sum(1) == pytest.approx(1.0)
    assert abs(got[0, 0] - ((a + b) / (a + b).sum())[0]) > 0.05
    assert (win_probs([Const(b)], X)[0] == b / b.sum()).all()
    with pytest.raises(ValueError):
        win_probs([], X)


def test_manifest_win_models():
    """1着の木の一覧は manifest の models にあり、名前の重なりが無い"""
    man = json.load(open(MANIFEST))
    assert man["win_models"] and len(set(man["win_models"])) == len(man["win_models"]) and set(man["win_models"]) <= set(man["models"])


def test_stage_feats_names():
    """列の名と並びは研究の C1 のモデル（model_s2・s3）の feature_name と同じ。候補は条件の艇を除いた艇番の順"""
    rng = np.random.default_rng(0)
    X, P = rng.uniform(size=(2, 6, 34)), rng.dirichlet(np.ones(6), 2)
    F, cand, names = stage_feats(X, P, [np.array([0, 4])])
    assert F.shape == (2, 5, 47) and cand.tolist() == [[1, 2, 3, 4, 5], [0, 1, 2, 3, 5]]
    assert names[34:] == ["boat_w", "dboat_w", *[f"rel_{c}_w" for c in ("nwr", "lwr", "m2", "st6", "c_top3", "cls")], "pm", "pm_rest", "pm_rank_rest", "pm_w", "pm_rank6_w"]
    F, cand, names = stage_feats(X, P, [np.array([0, 4]), np.array([1, 0])])
    assert F.shape == (2, 4, 57) and names[42:50] == ["boat_j", "dboat_j", *[f"rel_{c}_j" for c in ("nwr", "lwr", "m2", "st6", "c_top3", "cls")]]
    assert F[0, :, names.index("pm_rest")] == pytest.approx(P[0, cand[0]] / (1 - P[0, 0] - P[0, 1]))
    with pytest.raises(ValueError):
        stage_feats(X, P, [np.array([0, 4]), np.array([0, 4])])


def test_cond_probs_and_tree():
    """2着・3着は条件の艇を0にして和1、120組の和1、1着の周辺は p。木は新人を除く上位3艇×2着2艇×3着2艇、候補が無ければ None"""
    pw = np.array([[0.1, 0.1, 0.1, 0.15, 0.2, 0.35]])
    pt, q2, q3 = cond_probs([Const(np.arange(1, 6.0))], [Const(np.arange(1, 5.0))], np.zeros((1, 6, 34)), pw)
    assert pt.sum() == pytest.approx(1.0) and top3_prob(pt, 1)[0] == pytest.approx(pw[0])
    assert q2[0, 2, 2] == 0 and q2[0, 2].sum() == pytest.approx(1.0) and q3[0, 2, 0, [0, 2]].tolist() == [0, 0]
    out = cond_top(pw[0], q2[0], q3[0], np.array([False] * 5 + [True]))
    assert [x["first"] for x in out] == [5, 4, 1] and [n["second"] for n in out[0]["next"]] == [6, 4]
    assert all(t["boat"] not in (x["first"], n["second"]) for x in out for n in x["next"] for t in n["third"])
    assert out[0]["next"][0]["p"] == q2[0, 4, 5] and cond_top(pw[0], q2[0], q3[0], np.ones(6, bool)) is None


FIX = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "c1_fixture.json")))
MODELS = os.environ.get("OUTER_ALERT_MODELS", os.path.join(os.path.dirname(MANIFEST), "..", "models", "outer_alert", json.load(open(MANIFEST))["version"]))


def all_feats(X, P):
    return b"".join(stage_feats(X, P, [np.full(len(X), w)] + ([np.full(len(X), j)] if j is not None else []))[0].tobytes()
                    for w in range(6) for j in [None] + [j for j in range(6) if j != w])


def test_c1_feats_match_research():
    """研究の cond_model.stage_feats が 2025-12 の3レースの全ての条件で作った列と、ビットで同じ（sha256）"""
    assert PERMS[0].tolist() == [0, 1, 2] and PERMS[119].tolist() == [5, 4, 3]
    assert hashlib.sha256(all_feats(np.array(FIX["X"]), np.array(FIX["P"]))).hexdigest() == FIX["feat_sha"]


@pytest.mark.skipif(not os.path.exists(os.path.join(MODELS, "cond_s3_seed9.txt")), reason="C1 のモデルが手元に無い（Storage から download.js で落とす）")
def test_c1_probs_match_research():
    """本物の C1 の6本で、研究の Cond.full の2着・3着と同じ（固定値は小数第15位で丸めた物）"""
    man = json.load(open(MANIFEST))
    b2, b3 = ([load_booster(os.path.join(MODELS, f), man["models"][f]["sha256"]) for f in man["cond_models"][s]] for s in ("s2", "s3"))
    _, q2, q3 = cond_probs(b2, b3, np.array(FIX["X"]), np.array(FIX["P"]))
    assert np.abs(q2 - np.array(FIX["Q2"])).max() < 1e-14 and np.abs(q3 - np.array(FIX["Q3"])).max() < 1e-14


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

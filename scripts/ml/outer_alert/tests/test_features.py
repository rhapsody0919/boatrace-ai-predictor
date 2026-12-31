"""5号艇・6号艇アラートの特徴量の純粋関数（段・窓の規則・初出と女子と地元・成長の履歴）を守る。研究の features.py・more_model.py と同じ規則（plan §2）。"""
import os
import sys

import numpy as np
import pandas as pd
import pytest

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
from features import build, history, own_course, stage_kind  # noqa: E402


def race(race_id="R1", d="2026-11-10", rids=(4000, 4001, 4002, 4003, 4004, 5100), **kw):
    r = dict(race_id=race_id, d=d, v=1, rn=1, g="ippan", sd=1, st="予選", fg="mixed", bn=[1, 2, 3, 4, 5, 6], rid=list(rids),
             cls=["A1", "A2", "B1", "B1", "B2", "B2"], nwr=[7.0, 6.0, 5.5, 5.0, 4.5, 4.0], lwr=[6.0, 0, 5.0, 5.0, 4.0, 0],
             m2=[40.0, 35.0, 30.0, 30.0, 30.0, 30.0], age=[30, 31, 32, 33, 34, 20], br=["群馬", "東京", None, "群馬", "大阪", "群馬"])
    r.update(kw)
    return r


def inp(races, **kw):
    base = dict(races=races, monthly=[], course_monthly=[], st_all=[], first_run={}, first_female={}, recent=[], rookie_runs=[])
    base.update(kw)
    return base


def test_stage_kind():
    assert [stage_kind(s) for s in ("予選", "選抜戦", "準優勝戦", "優勝戦", None)] == [0, 1, 2, 3, 0]


def test_window_rules():
    """窓に走が無ければ c_n・f6・sr_n は 0、率は NaN。前月末まで（同じ月は数えない）、前6日（当日を含まない）"""
    r = race()
    cm = [dict(r=4004, m="2026-10", c=5, n=6, w1=1, t3=4, fl=1, st_n=12, st_sum=1.8), dict(r=4004, m="2026-11", c=5, n=50, w1=50, t3=50, fl=9, st_n=1, st_sum=1)]
    rc = [dict(rid=4004, v=1, d="2026-11-04", pos=1), dict(rid=4004, v=1, d="2026-11-09", pos=7), dict(rid=4004, v=1, d="2026-11-03", pos=1),
          dict(rid=4004, v=2, d="2026-11-09", pos=1), dict(rid=4004, v=1, d="2026-11-10", pos=1)]
    df = build(inp([r], course_monthly=cm, st_all=cm, recent=rc)).set_index("boat")
    assert (df.loc[5, "c_n"], df.loc[5, "c_win"], df.loc[5, "c_top3"]) == (6, pytest.approx(1 / 6), pytest.approx(4 / 6))
    assert (df.loc[5, "f6"], df.loc[5, "st6"]) == (1, pytest.approx(0.15))
    assert (df.loc[5, "sr_n"], df.loc[5, "sr_pts"]) == (2, 5)
    assert (df.loc[4, "c_n"], df.loc[4, "f6"], df.loc[4, "sr_n"]) == (0, 0, 0)
    assert np.isnan([df.loc[4, "c_win"], df.loc[4, "c_top3"], df.loc[4, "st6"], df.loc[4, "sr_pts"]]).all()


def test_debut_female_home():
    r = race()
    df = build(inp([r], first_run={4000: "2019-04-02", 4001: "2025-01-01", 4002: "2019-04-02", 4003: "2019-04-02", 5100: "2026-11-10"},
                   first_female={4001: "2026-11-09", 4002: "2026-11-10"})).set_index("boat")
    assert np.isnan(df.loc[1, "days_since_debut"]) and df.loc[2, "days_since_debut"] == 678 and df.loc[6, "days_since_debut"] == 0
    assert df.loc[5, "days_since_debut"] == 0  # 履歴に無い選手は今日が初出
    assert list(df["rookie"]) == [0, 1, 0, 0, 1, 1] and df["n_rookie"].iloc[0] == 3
    assert list(df["female"]) == [0, 1, 0, 0, 0, 0]
    assert df.loc[1, "home"] == 1 and df.loc[2, "home"] == 0 and np.isnan(df.loc[3, "home"])
    assert np.isnan(df.loc[2, "lwr"]) and df.loc[1, "nwr_minus_b1"] == 0 and df.loc[2, "gap_band"] == 2


def test_history_same_day_uses_previous_days():
    runs = pd.DataFrame(dict(rid=[1] * 12, d=pd.to_datetime(["2026-11-01"] * 6 + ["2026-11-02"] * 6), rn=list(range(1, 7)) * 2,
                             race_id=[f"r{i}" for i in range(12)], boat=[1] * 12, pos=[1, 2, 3, 4, 5, 7] * 2))
    h = history(runs)
    assert list(h["n_runs"].iloc[6:]) == [6] * 6
    assert h["avg10"].iloc[6] == pytest.approx((1 + 2 + 3 + 4 + 5 + 6) / 6)


TABLE = {str(c): {str(b): [0.1 * c, 0.2 * c] for b in range(1, 7)} for c in range(1, 5)}


def st(r, m, c, fin_n, w1, t3):
    return dict(r=r, m=m, c=c, st_n=0, st_sum=0, fin_n=fin_n, w1=w1, t3=t3)


def test_own_course_window_and_shrink():
    """艇番と同じコースだけ、24か月前の月の頭から今月の前日までを足す。木に入れる値は平均へ寄せ、facts は数えた回数のまま。回数の無い RPC なら None"""
    rows = [st(4004, "2024-10", 5, 99, 99, 99), st(4004, "2024-11", 5, 10, 1, 4), st(4004, "2026-11", 5, 3, 1, 2), st(4004, "2026-10", 4, 50, 50, 50),
            st(4004, "2026-10", None, 7, 7, 7), st(4000, "2026-10", 1, 40, 20, 30)]
    df = build(inp([race()], st_all=rows))
    X, facts = own_course(df, rows, TABLE, 40)
    assert facts[4].tolist() == [5, 13, 2, 6] and facts[0].tolist() == [1, 40, 20, 30] and facts[1].tolist() == [2, 0, 0, 0]
    assert X[4] == pytest.approx([13, (2 + 40 * 0.1) / 53, (6 + 40 * 0.2) / 53, (2 + 40 * 0.1) / 53 - 0.1])  # B2 は級1
    assert X[1] == pytest.approx([0, 0.3, 0.6, 0.0])  # 走が無ければ平均そのもの（A2 は級3）
    old = [{k: v for k, v in r.items() if k not in ("fin_n", "w1", "t3")} for r in rows]
    assert own_course(df, old, TABLE, 40) is None and own_course(df, [], TABLE, 40) is None

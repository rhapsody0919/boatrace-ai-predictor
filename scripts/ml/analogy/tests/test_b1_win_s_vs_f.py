"""1号艇の1着率の集合 S と F の差（E-12）: 集合の振り分け・1号艇の F を1着でないに数えること・型の判定の変化"""
import pandas as pd

import b1_win_s_vs_f as M


def race(rid, venue, rank1, *, n_boats=6, absent=False, ret_top3=False, n_win=1, tab3=True):
    return {"race_id": rid, "venue_code": venue, "rank1": rank1, "n_boats": n_boats, "has_absent": absent,
            "returned_top3": ret_top3, "n_win": n_win, "tab3_ok": tab3}


def test_sets_and_boat1_flying_counts_as_not_win():
    races = pd.DataFrame([
        race("r1", 1, 1),                        # F・S、1号艇1着
        race("r2", 1, 2, tab3=False),            # F だけ（4着以下に返還。S は落とす）、1号艇は1着でない（F・L を含む）
        race("r3", 1, 1, ret_top3=True, tab3=False),  # どちらにも入らない
        race("r4", 1, 1, absent=True, tab3=False),    # 欠場: どちらにも入らない
    ])
    t = M.tag_sets(races, pd.Series({"r1": "A1", "r2": "A1", "r3": "B1", "r4": "A1"}))
    assert t["F"].tolist() == [True, True, False, False]
    assert t["S"].tolist() == [True, False, False, False]
    out = M.compare(t)
    v = out["venues"][1]["all"]
    assert (v["F"]["k"], v["F"]["n"]) == (1, 2)
    assert (v["S"]["k"], v["S"]["n"]) == (1, 1)
    # S は1号艇が負けたレース（返還あり）を落とすので上に偏る
    assert v["diff_pt"] == 50.0


def test_verdict_change_is_counted():
    rows = []
    # 全国: 会場2・3で1号艇の1着率を作る。会場1は S だけ高く見える
    for i in range(200):
        rows.append(race(f"a{i}", 2, 1 if i % 2 == 0 else 3))
    for i in range(60):
        rows.append(race(f"b{i}", 1, 1 if i < 30 else 4, tab3=i < 30))  # S は 30/30、F は 30/60（全国の F と同じ 0.5）
    races = pd.DataFrame(rows)
    cls = pd.Series({r["race_id"]: "A1" for r in rows})
    out = M.compare(M.tag_sets(races, cls))
    v1 = out["venues"][1]["all"]
    assert v1["S"]["verdict"] == "high"
    assert v1["F"]["verdict"] == "unclear"
    assert v1["verdict_changed"] is True
    assert out["summary"]["venues_verdict_changed_all"] == 1


def test_wilson_matches_js_shape():
    lo, hi = M.wilson(50, 100)
    assert 0.40 < lo < 0.41 and 0.59 < hi < 0.60
    assert M.verdict(0, 0, 0.5) is None

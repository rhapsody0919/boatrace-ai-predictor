"""金の枠の効き目（scripts/analysis/gold-best-of-six-extra/indicators.py）: 35指標の外の画面の金（2026-12-13）。値の作り方は prep_extra.py
項目の並びは元の indicators.py と同じ（key, label, col, dir, 桁, hidden, definition, screens）"""
import importlib.util
import os
import pandas as pd

# 元の indicators.py（scripts/analysis/gold-best-of-six/）を、同じ名前の indicators に当たらないよう、パスで読む
_spec = importlib.util.spec_from_file_location(
    "gold_best_of_six_indicators",
    os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "gold-best-of-six", "indicators.py"))
_orig = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(_orig)
_ORIG = _orig.INDICATORS

KEYS = list(_ORIG[0].keys())


def mk(*vals):
    return dict(zip(KEYS, vals))


INDICATORS = [mk("local_2rate", "当地2連率（公式）", "local_2rate", "max", 1, None,
                 "出走表の当地2連率（公式）。0 も比べる", "基本情報の棒（当地・2連率・公式）")]
_M = [("win", "1着率", 1, "max"), ("top2", "2連対率", 1, "max"), ("top3", "3連対率", 1, "max"), ("st", "平均ST", 2, "min")]
_S = [("nat", "全国"), ("loc", "当地")]
_P = [("term", "今期"), ("m3", "直近3ヶ月"), ("m1", "直近1ヶ月")]
for s, sl in _S:
    for p, pl in _P:
        for m, ml, dg, dr in _M:
            k = "own_" + s + "_" + p + "_" + m
            INDICATORS.append(mk(k, "自社 " + sl + " " + pl + " " + ml, k, dr, dg, None,
                                 "基本情報の自社集計（前の走、同じ日の前のレースを含む）。走数6未満は比べない", "基本情報の棒"))
INDICATORS.append(mk("ex_avg90", "過去の平均展示（90日）", "ex_avg90", "min", 2, None,
                     "レース日の90日前からこのレースより前の展示タイムの平均。下限なし", "分析の展示タイムの推移"))
INDICATORS.append(mk("recent_win30", "直近30走の1着率", "recent_win30", "max", None, None,
                     "前日までの30走の1着率（着のある走5未満は値なし）。丸めずに比べる", "思考アシストの札"))


def hidden_mask(df, rule):
    return pd.Series(False, index=df.index)

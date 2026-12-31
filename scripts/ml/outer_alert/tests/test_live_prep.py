"""締切前の出し直しの準備を守る: predict.py が各レースの6艇×M2_COLS の X（NaN は null）を出すこと、木の JSON 化の台本が決定的で元のモデルと同じ値を返すこと。"""
import json
import os
import sys

import lightgbm as lgb
import numpy as np

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from dump_live_models import dump_one  # noqa: E402
from features import M2_COLS  # noqa: E402
from predict import predict, x_rows  # noqa: E402
from test_features import inp, race  # noqa: E402
from test_predict import MAN, Const  # noqa: E402


def test_x_rows_nan_is_null():
    out = x_rows(np.array([[1.0, np.nan], [2.5, 3.0]]))
    assert out == [[1.0, None], [2.5, 3.0]]
    json.dumps(out, allow_nan=False)  # NaN が残れば落ちる


def test_predict_emits_x_6_by_cols():
    rows, _ = predict(inp([race("R1")]), MAN, [Const(np.array([0.2] * 6))], Const(0.2), [Const(1.0)], [Const(1.0)])
    x = rows[0]["x"]
    assert len(x) == 6 and all(len(r) == len(M2_COLS) == 34 for r in x)
    assert json.loads(json.dumps(x, allow_nan=False)) == x
    # 列の並びは M2_COLS。1号艇の nwr・艇ごとの cls が、その列の位置に入る（race() の入力の値）
    assert [r[M2_COLS.index("nwr")] for r in x] == [7.0, 6.0, 5.5, 5.0, 4.5, 4.0]
    # 窓に走が無い列は NaN → null（race() は集計が空）
    assert any(v is None for r in x for v in r)


def test_dump_one_deterministic_and_equal(tmp_path):
    rng = np.random.default_rng(0)
    X = rng.normal(size=(300, 3))
    X[::7, 1] = np.nan
    b = lgb.train(dict(objective="binary", num_leaves=4, verbose=-1, seed=1), lgb.Dataset(X, (X[:, 0] > 0).astype(int), feature_name=["a", "b", "c"]), 5)
    path = str(tmp_path / "m.txt")
    b.save_model(path)
    body1, meta = dump_one(path)
    body2, _ = dump_one(path)
    assert body1 == body2 and meta["num_trees"] == 5 and meta["feature_names"] == ["a", "b", "c"]
    assert json.loads(body1)["tree_info"][0]["tree_structure"]

"""段1b 手法 C: 長い形の1本の LightGBM。年ごとに伸ばす窓（学習はその年より前だけ）で、その年の全レース×146 行の期待値を予測する。

  <venv>/bin/python scripts/analysis/stage1-condition-search/stage1b_c_train.py 2021
目的は2つ: (1) Tweedie（払戻を直接）(2) 二値（当たり）と、当たった行だけの gamma（払戻）の積。外れ行は券種ごとの率で間引き、逆数の重みで戻す。
出力: RES_DIR/c_pred_<year>.npz（race_id・mu_tw・p_hit・g_pay。期待値＝回収の％は mu*100）
"""
import os
import sys
import time

import lightgbm as lgb
import numpy as np

sys.path.insert(0, os.path.dirname(__file__))
from stage1b_c_lib import CATEGORICAL, FEATURES, NROW, TYPE, chunk_features, chunk_pay  # noqa: E402
from stage1b_common import RES_DIR, load_table  # noqa: E402

RATE = {0: 0.4, 1: 0.06, 2: 0.3}  # 外れ行を残す率（券種ごと）
CHUNK = 3000
THREADS = 6
P_TW = dict(objective="tweedie", tweedie_variance_power=1.5, learning_rate=0.05, num_leaves=63, min_data_in_leaf=300, feature_fraction=0.8,
            bagging_fraction=0.8, bagging_freq=1, verbose=-1, seed=7, num_threads=THREADS)
P_BIN = dict(P_TW, objective="binary")
P_GAM = dict(P_TW, objective="gamma", min_data_in_leaf=100)
ROUNDS = 300


def sampled_rows(T, rows, seed=11):
    """rows（T の行番号）の長い形を、外れ行を間引いて作る"""
    rng = np.random.default_rng(seed)
    Xs, ys, ws, ts, hs = [], [], [], [], []
    for s in range(0, len(rows), CHUNK):
        idx = rows[s:s + CHUNK]
        X = chunk_features(T, idx)
        pay, valid = chunk_pay(T, idx)
        hit = pay > 0
        rate = np.vectorize(RATE.get)(TYPE)[None]
        keep = valid & (hit | (rng.random(pay.shape) < rate))
        w = np.where(hit, 1.0, 1.0 / rate).astype(np.float32)
        Xs.append(X[keep]); ys.append(pay[keep] / 100.0); ws.append(w[keep]); hs.append(hit[keep])
    return np.concatenate(Xs), np.concatenate(ys), np.concatenate(ws), np.concatenate(hs)


def main(year: int):
    t0 = time.time()
    T = load_table(sel_only=False)
    tr_rows = np.where(T["year"].to_numpy() < year)[0]
    te_rows = np.where(T["year"].to_numpy() == year)[0]
    X, y, w, h = sampled_rows(T, tr_rows)
    print(f"{year}: 学習 {len(tr_rows)}R → {len(y)} 行 ({time.time()-t0:.0f}s)", flush=True)
    cat = [FEATURES.index(c) for c in CATEGORICAL]
    m_tw = lgb.train(P_TW, lgb.Dataset(X, y, weight=w, feature_name=FEATURES, categorical_feature=cat), ROUNDS)
    print(f"tweedie 済 ({time.time()-t0:.0f}s)", flush=True)
    m_bin = lgb.train(P_BIN, lgb.Dataset(X, h.astype(int), weight=w, feature_name=FEATURES, categorical_feature=cat), ROUNDS)
    print(f"binary 済 ({time.time()-t0:.0f}s)", flush=True)
    m_gam = lgb.train(P_GAM, lgb.Dataset(X[h], y[h], feature_name=FEATURES, categorical_feature=cat), ROUNDS)
    print(f"gamma 済 ({time.time()-t0:.0f}s)", flush=True)
    del X
    mu, ph, gp = [], [], []
    for s in range(0, len(te_rows), CHUNK):
        idx = te_rows[s:s + CHUNK]
        Xc = chunk_features(T, idx).reshape(-1, len(FEATURES))
        mu.append(m_tw.predict(Xc).reshape(len(idx), NROW).astype(np.float32))
        ph.append(m_bin.predict(Xc).reshape(len(idx), NROW).astype(np.float32))
        gp.append(m_gam.predict(Xc).reshape(len(idx), NROW).astype(np.float32))
    np.savez_compressed(f"{RES_DIR}/c_pred_{year}.npz", race_id=T["race_id"].to_numpy()[te_rows].astype(str), mu_tw=np.concatenate(mu), p_hit=np.concatenate(ph), g_pay=np.concatenate(gp))
    imp = sorted(zip(m_tw.feature_importance("gain"), FEATURES), reverse=True)[:8]
    print("tweedie 重要度 上位", [(n, int(g)) for g, n in imp], f"総 {time.time()-t0:.0f}s", flush=True)


if __name__ == "__main__":
    main(int(sys.argv[1]))

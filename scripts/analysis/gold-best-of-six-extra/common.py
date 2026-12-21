"""金の枠（6艇の最良）の効き目の検証: 共通の部品（scripts/analysis/gold-best-of-six-extra/common.py。gold-best-of-six/common.py と同じ中身の写し）。
- gold_flags: 画面の bestOf（src/pure/bestOf.js）と同じく、表示の桁で丸めた値の最良に並ぶ艇を全部「金」にする
- fit_logit: 2値のロジスティック回帰（numpy の Newton 法。statsmodels が無い環境のため）
- excess: 金の艇の実際の率 − 基準のモデルの期待の率。日ごとに引き直すブートストラップの区間
"""
import numpy as np
import pandas as pd


def gold_flags(df, col, direction, digits, hidden=None, race_key="race_id"):
    """src/pure/bestOf.js と同じ: 表示の桁で丸めた値の最良に並ぶ艇を True。値の無い艇は比べない。
    値のある艇が全部同じ値（2艇未満を含む）のレースは金なし。hidden の艇は比べるが金にしない（2番手にも回さない）"""
    v = df[col].round(digits) if digits is not None else df[col]
    g = v.groupby(df[race_key])
    best = g.transform("max" if direction == "max" else "min")
    worst = g.transform("min" if direction == "max" else "max")
    flag = (v == best) & v.notna() & (best != worst)
    if hidden is not None:
        flag &= ~hidden.fillna(False).astype(bool)
    return flag


def fit_logit(X, y, iters=50, ridge=1e-6):
    """切片つきのロジスティック回帰。X は (n, k) の float。戻り値は係数（先頭が切片）"""
    X1 = np.column_stack([np.ones(len(X)), X])
    b = np.zeros(X1.shape[1])
    for _ in range(iters):
        p = 1 / (1 + np.exp(-(X1 @ b)))
        w = p * (1 - p)
        H = X1.T @ (X1 * w[:, None]) + ridge * np.eye(X1.shape[1])
        step = np.linalg.solve(H, X1.T @ (y - p))
        b += step
        if np.max(np.abs(step)) < 1e-9:
            break
    return b


def predict_logit(b, X):
    X1 = np.column_stack([np.ones(len(X)), X])
    return 1 / (1 + np.exp(-(X1 @ b)))


def design(df, feats):
    """艇番のダミー（1号艇が基準）＋レースの中の偏差（値 − レースの平均）にした特徴量"""
    cols = [(df.boat_number == k).astype(float).values for k in range(2, 7)]
    for f in feats:
        x = df[f] - df.groupby("race_id")[f].transform("mean")
        cols.append(x.fillna(0).values)  # 値の無い艇はレースの平均（0）にして、無いことの印を足す
        cols.append(df[f].isna().astype(float).values)
    return np.column_stack(cols)


def excess(df, flag, expected, target, n_boot=1000, seed=0):
    """金の艇の (実際 − 期待) の平均と、日ごとのブートストラップの 95% 区間"""
    sub = pd.DataFrame({"day": df.race_date.values[flag], "y": df[target].values[flag], "e": expected[flag]})
    agg = sub.groupby("day").agg(y=("y", "sum"), e=("e", "sum"), n=("y", "size"))
    Y, E, N = agg.y.values, agg.e.values, agg.n.values
    point = (Y.sum() - E.sum()) / N.sum()
    rng = np.random.default_rng(seed)
    w = rng.multinomial(len(agg), np.full(len(agg), 1 / len(agg)), size=n_boot)
    boots = (w @ (Y - E)) / (w @ N)
    lo, hi = np.percentile(boots, [2.5, 97.5])
    return {"n_gold": int(N.sum()), "actual": round(Y.sum() / N.sum(), 4), "expected": round(E.sum() / N.sum(), 4),
            "excess": round(point, 4), "ci95": [round(lo, 4), round(hi, 4)], "boot_sd": round(float(boots.std()), 4)}

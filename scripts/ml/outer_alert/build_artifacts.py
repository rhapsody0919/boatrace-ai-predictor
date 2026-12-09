"""成長モデル（rookie_growth_v1.txt）を学び直して保存し、manifest の isotonic と合わせて研究の値と照らす（plan §3・§8 の PR 4）。

研究の remeasure_m.py の rookie() と同じ作り: 入力は M2 の期の外の予測（m-preds-explore.pkl。2020〜2023 を伸ばす窓で予測）と本体の期の予測（more-preds-main.pkl）、
学習は 2020〜2022 の新人の艇、回数は研究の早止めで決まった manifest の rounds に固定。照合は remeasure-m.json の rookie と小数第4位。
isotonic は研究の verify_m_calib.py の候補 b と同じく、2020〜2023 の6艇の3着内（と同じ作りの2着内）に当て直し、manifest の区切りと照らす。
材料は非公開の置き場にあり repo に入れない（手元で回す。CI では回さない）。
  STAGE1=~/.config/ryujin/private/ai-prediction/stage1 python scripts/ml/outer_alert/build_artifacts.py <書き出す置き場>
"""
import hashlib
import json
import os
import sys

import lightgbm as lgb
import numpy as np
import pandas as pd
from sklearn.isotonic import IsotonicRegression

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from features import GBM_COLS, ROOKIE_DAYS, history  # noqa: E402
from predict import MANIFEST, lp3, top3_prob, trifecta_probs  # noqa: E402

EPS_ISO = 1e-6  # 研究の verify_m_calib.py の EPS
GBM_PARAMS = dict(objective="binary", learning_rate=0.03, num_leaves=15, min_data_in_leaf=200, feature_fraction=0.8, bagging_fraction=0.8,
                  bagging_freq=1, lambda_l2=1.0, verbose=-1, seed=0, deterministic=True, num_threads=1)  # 研究の rookie_growth.py の GBM_PARAMS＋決定的


def valid_races(te: pd.DataFrame) -> pd.Index:
    """返還が無く 1〜3着がそろうレース（研究の remeasure_m.py と同じ）"""
    pos = te.pivot(index="race_id", columns="boat", values="pos").reindex(columns=range(1, 7))
    ref = te.pivot(index="race_id", columns="boat", values="refund").reindex(columns=range(1, 7)).fillna(0)
    ok = ((pos == 1).sum(1) == 1) & ((pos == 2).sum(1) == 1) & ((pos == 3).sum(1) == 1) & (ref.sum(1) == 0)
    return pos.index[ok]


def p3_matrix(te: pd.DataFrame, lam, places: int = 3) -> pd.DataFrame:
    """艇ごとの1着の見込み → レース×艇の places 着内（研究の remeasure_m.py の p3_long と同じ）"""
    m = te.pivot(index="race_id", columns="boat", values="p_M").reindex(columns=range(1, 7)).fillna(0)
    t = trifecta_probs((m / m.to_numpy().sum(1, keepdims=True)).to_numpy(), *lam)
    return pd.DataFrame(top3_prob(t, places), index=m.index, columns=pd.Index(range(1, 7), name="boat"))


def auc(score, y):
    r = pd.Series(score).rank().to_numpy()
    n1 = y.sum()
    return (r[y].sum() - n1 * (n1 + 1) / 2) / (n1 * (len(y) - n1))


def ll(p, y):
    p = np.clip(p, 1e-6, 1 - 1e-6)
    return -(y * np.log(p) + (1 - y) * np.log(1 - p))


def main(out_dir: str):
    src, man = os.path.expanduser(os.environ["STAGE1"]), json.load(open(MANIFEST))
    df = pd.read_pickle(f"{src}/features-all.pkl")
    ex, mn = pd.read_pickle(f"{src}/m2/m-preds-explore.pkl"), pd.read_pickle(f"{src}/m2/more-preds-main.pkl")
    assert df.loc[df["d"] < "2019-05-01", "rid"].max() == man["rookie_rid_over"]
    base = pd.concat([p3_matrix(ex, man["lambda"]), p3_matrix(mn, man["lambda"])]).stack().rename("p3").reset_index()
    base = base[~base.duplicated(["race_id", "boat"])]
    ok = set(valid_races(df[df["d"] >= "2020-01-01"]))
    f = df[(df["rid"] > man["rookie_rid_over"]) & (df["days_since_debut"] <= ROOKIE_DAYS) & df["race_id"].isin(ok)].copy()
    f = f.join(history(df), on=["race_id", "boat"]).merge(base, on=["race_id", "boat"], how="inner")
    f = f.assign(lp3=lp3(f["p3"].to_numpy()), days=f["days_since_debut"], y=(f["pos"] <= 3).astype(int))
    tr = f[(f["d"] >= "2020-01-01") & (f["d"] <= "2022-12-31")]
    bst = lgb.train(GBM_PARAMS, lgb.Dataset(tr[GBM_COLS], tr["y"]), man["growth"]["rounds"])
    path = os.path.join(out_dir, man["growth"]["file"])
    bst.save_model(path)
    print(f"成長モデル {path} sha256 {hashlib.sha256(open(path, 'rb').read()).hexdigest()}（manifest {man['growth']['sha256'][:12]}）")
    want = json.load(open(f"{src}/m2/remeasure-m.json"))["rookie"]
    for name, (a, b) in (("調整の期 2023", ("2023-01-01", "2023-12-31")), ("本体の期", ("2025-12-03", "2026-12-05"))):
        d = f[(f["d"] >= a) & (f["d"] <= b)]
        y, pg = d["y"].to_numpy(), bst.predict(d[GBM_COLS])
        got = dict(boats=len(d), ll_growth=ll(pg, y).mean(), auc_growth=auc(pg, y.astype(bool)), pred_1y=pg[(d["days"] <= 365).to_numpy()].mean())
        exp = dict(boats=want[name]["boats"], ll_growth=want[name]["ll_growth"], auc_growth=want[name]["auc_growth"], pred_1y=want[name]["one_year"]["pred_growth"])
        same = all(round(got[k], 4) == round(exp[k], 4) for k in got)
        print(f"{name}: " + "・".join(f"{k} {got[k]:.6f}/{exp[k]:.6f}" for k in got) + f" → {'一致' if same else '不一致'}")
    yrs = [ex[(ex["d"] >= f"{y}-01-01") & (ex["d"] < f"{y + 1}-01-01")] for y in (2020, 2021, 2022, 2023)]
    yrs = [t[t["race_id"].isin(valid_races(t))] for t in yrs]
    for key, places in (("top3", 3), ("top2", 2)):
        p = np.concatenate([p3_matrix(t, man["lambda"], places).to_numpy() for t in yrs])
        y = np.concatenate([t.pivot(index="race_id", columns="boat", values="pos").reindex(columns=range(1, 7)).to_numpy() <= places for t in yrs])
        for b in range(6):
            iso = IsotonicRegression(out_of_bounds="clip", y_min=EPS_ISO, y_max=1 - EPS_ISO).fit(p[:, b], y[:, b])
            m = man["isotonic"][key][str(b + 1)]
            same = len(m["x"]) == len(iso.X_thresholds_)
            gap = max(np.abs(iso.X_thresholds_ - m["x"]).max(), np.abs(iso.y_thresholds_ - m["y"]).max()) if same else np.inf
            print(f"isotonic {key} {b + 1}号艇: 区切り {len(iso.X_thresholds_)}・manifest との差の最大 {gap:.1e}")

if __name__ == "__main__":
    main(sys.argv[1])

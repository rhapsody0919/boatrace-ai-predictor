"""1着・2着内の見込みの較正（記述、事前登録なし）。画面の6艇の表に「1着・2着内・3着内」を出すにあたり、2着内にも艇ごとの isotonic が要るかを見る。

M2 の期の外の 2023 と本体の期で、補正なしの1着・2着内と、2020〜2022 で当てた艇ごとの isotonic の2着内の10分位の予測と実際を比べる。
本番（scripts/ml/outer_alert/manifest.json の isotonic.top2）は、3着内（verify_m_calib.py の候補 b）と同じく 2020〜2023 で当て直した区切りを使う。
置き場の予定: 研究の枝 claude/stage1-condition-search の scripts/analysis/stage1-condition-search/top2_calib.py
  <venv>/bin/python scripts/analysis/stage1-condition-search/top2_calib.py
入力: stage1/m2 の m-preds-explore.pkl・more-preds-main.pkl。出力: 標準出力と stage1/m2/top2-calib.txt（数は repo に入れない）
"""
import itertools
import os

import numpy as np
import pandas as pd
from sklearn.isotonic import IsotonicRegression

P = os.path.expanduser("~/.config/ryujin/private/ai-prediction/stage1/m2")
PERMS = np.array(list(itertools.permutations(range(6), 3)))
LOG = []


def say(s):
    print(s, flush=True)
    LOG.append(s)


def frame(t):
    """返還が無く1〜3着がそろうレースの、1着の見込み・2着内の見込み（Henery–Stern、λ 0.6/0.5）と着"""
    pos = t.pivot(index="race_id", columns="boat", values="pos").reindex(columns=range(1, 7))
    ref = t.pivot(index="race_id", columns="boat", values="refund").reindex(columns=range(1, 7)).fillna(0)
    ok = ((pos == 1).sum(axis=1) == 1) & ((pos == 2).sum(axis=1) == 1) & ((pos == 3).sum(axis=1) == 1) & (ref.sum(axis=1) == 0)
    m = t.pivot(index="race_id", columns="boat", values="p_M").reindex(columns=range(1, 7)).fillna(0)[ok]
    p = m.to_numpy() / m.to_numpy().sum(1, keepdims=True)
    q2, q3 = p ** 0.6, p ** 0.5
    i, j, k = PERMS.T
    T = p[:, i] * q2[:, j] / (q2.sum(1, keepdims=True) - q2[:, i]) * q3[:, k] / (q3.sum(1, keepdims=True) - q3[:, i] - q3[:, j])
    top2 = np.stack([T[:, (PERMS[:, :2] == b).any(1)].sum(1) for b in range(6)], 1)
    po = pos[ok].to_numpy()
    return p, top2, po == 1, po <= 2


def dec(q, y):
    e = np.quantile(q, np.linspace(0.1, 0.9, 9))
    g = np.digitize(q, e)
    return [(q[g == i].mean(), y[g == i].mean()) for i in range(10)]


def ll(q, y):
    q = np.clip(q, 1e-6, 1 - 1e-6)
    return float(-(y * np.log(q) + (1 - y) * np.log(1 - q)).mean(0).sum())


def main():
    ex = pd.read_pickle(f"{P}/m-preds-explore.pkl")
    tr = [frame(ex[(ex["d"] >= f"{y}-01-01") & (ex["d"] < f"{y + 1}-01-01")]) for y in (2020, 2021, 2022)]
    y23 = frame(ex[ex["d"] >= "2023-01-01"])
    mn = frame(pd.read_pickle(f"{P}/more-preds-main.pkl"))
    T2, Y2 = np.concatenate([t[1] for t in tr]), np.concatenate([t[3] for t in tr])
    iso = [IsotonicRegression(out_of_bounds="clip", y_min=1e-6, y_max=1 - 1e-6).fit(T2[:, b], Y2[:, b]) for b in range(6)]
    for name, (p, t2, y1, y2) in (("2023", y23), ("本体の期", mn)):
        c2 = np.stack([iso[b].predict(t2[:, b]) for b in range(6)], 1)
        say(f"== {name} {len(p)}R  2着内 log loss の和 補正なし {ll(t2, y2):.4f}・isotonic {ll(c2, y2):.4f}")
        for lab, q, y in (("1着", p, y1), ("2着内", t2, y2), ("2着内 iso", c2, y2)):
            gaps = [max(abs(a - b) for a, b in dec(q[:, b], y[:, b])) for b in range(6)]
            top = [dec(q[:, b], y[:, b])[-1] for b in range(6)]
            say(f" {lab}: 10分位の差の最大（艇ごと）" + " ".join(f"{g * 100:.1f}" for g in gaps) + "pt｜上位10分位 予測/実際 " + " ".join(f"{a:.3f}/{b:.3f}" for a, b in top))
    open(f"{P}/top2-calib.txt", "w").write("\n".join(LOG) + "\n")


if __name__ == "__main__":
    main()

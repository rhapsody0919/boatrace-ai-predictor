"""族4 T5（記述だけ・判定にしない）: オッズの期（2026-09-21〜）の締切5分前の3連単オッズの確率の帯ごとに、並びの型ごとの回収。
同じ確率の帯の中の型の差が、並びの好みの直接の測り。払戻は実際の確定の3連単払戻（p3）を使う。
"""
import itertools, json, os, pickle
import numpy as np
import pandas as pd

OUT = os.path.expanduser("~/.config/ryujin/private/ai-prediction/stage1")
DST = os.path.expanduser("~/.config/ryujin/private/ai-prediction/zero-base/behavior")
M = pickle.load(open(f"{DST}/main.pkl", "rb"))["df"].set_index("race_id")
combos = ["-".join(map(str, p)) for p in itertools.permutations(range(1, 7), 3)]
typ = []
for c in combos:
    a, b, d = map(int, c.split("-"))
    typ.append("A 1-2-3" if c == "1-2-3" else "B 連番" if ((b - a == 1 and d - b == 1) or (a - b == 1 and b - d == 1)) else "E 他")
typ = np.array(typ)
head1 = np.array([c[0] == "1" for c in combos])
odds_rows = json.load(open(f"{OUT}/odds-2026-09-16-2026-12-05.json"))
Q, R, YM = [], [], []
n_used = 0
for o in odds_rows:
    t = o["t5"]
    if o["race_id"] not in M.index or not t or len(t) != 120 or o["race_id"] < "2026-09-21":
        continue
    m = M.loc[o["race_id"]]
    if m["dh"] or m["rf"] or pd.isna(m["p3"]) or not m["c3"]:
        continue
    od = np.array([t.get(c, np.nan) for c in combos], float)
    if np.isnan(od).any() or (od <= 0).any():
        continue
    q = 1 / od
    q /= q.sum()
    Q.append(q)
    R.append(np.array([m["p3"] if c == m["c3"] else 0.0 for c in combos]))
    n_used += 1
Q, R = np.array(Q), np.array(R)
print(f"オッズ期（記述だけ）使ったレース {n_used}。確認期・探索期の判定には使わない")
bands = [0, 0.002, 0.004, 0.008, 0.015, 0.03, 0.06, 1.0]
bi = np.digitize(Q, bands[1:-1])
print("確率の帯 × 型: 毎回その帯の組を全部買った回収（組あたりの平均払戻=回収率%）、SE。（全体の回収 = {:.1f}）".format(R.mean()))
rows = []
for k in range(len(bands) - 1):
    line = []
    for tname, tm in [("全", np.ones(120, bool)), ("A 1-2-3", typ == "A 1-2-3"), ("B 連番", typ == "B 連番"), ("1頭", head1), ("1頭でない", ~head1)]:
        sel = (bi == k) & tm[None, :]
        n = sel.sum()
        if n < 300:
            line.append(f"{tname}:n<300"); continue
        r = R[sel]
        line.append(f"{tname}: n={n} {r.mean():5.1f}±{r.std(ddof=1)/np.sqrt(n):4.1f}")
    # 帯の中の期待回収（確率 q から 75% 払戻なら q*odds*... 参考: 帯の平均 q × 平均の払戻倍率 = 0.75 を基準にする）
    print(f"帯 {bands[k]:.3f}-{bands[k+1]:.3f} | " + " | ".join(line))
# 差: 帯を固定した型の差（帯ごとの差の n 重み平均）
def band_diff(mask_a, mask_b):
    num = den = var = 0.0
    for k in range(len(bands) - 1):
        a = R[(bi == k) & mask_a[None, :]]
        b = R[(bi == k) & mask_b[None, :]]
        if len(a) < 300 or len(b) < 300:
            continue
        w = min(len(a), len(b))
        d = a.mean() - b.mean()
        v = a.var(ddof=1) / len(a) + b.var(ddof=1) / len(b)
        num += w * d; den += w; var += w * w * v
    return num / den, np.sqrt(var) / den
for nm, ma, mb in [("A 1-2-3 − 他", typ == "A 1-2-3", typ != "A 1-2-3"), ("B 連番 − 非連番", typ != "E 他", typ == "E 他"), ("1頭 − 1頭でない", head1, ~head1)]:
    d, se = band_diff(ma, mb)
    print(f"帯を固定した差 {nm}: {d:+.2f} pt（SE {se:.2f}、z={d/se:+.1f}）")

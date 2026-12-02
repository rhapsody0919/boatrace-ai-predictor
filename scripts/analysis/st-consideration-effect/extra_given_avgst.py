"""平均ST をそろえた後の安定率・出遅率・抜出の残りの効き目（analyze_st.py の続き）。出力 result-given-avgst.json"""
"""ST考察の3つの値（＋平均ST）が1着に効くかを見る。入力 work/feat.pkl、出力 result.json。
方法は original-exhibition-effect.md にそろえる: レース内順位の上位(1-2)・下位(5-6)の1着率（Wilson 95%）、
条件付きロジット（レース内 softmax、艇番2〜6のダミー＋勝率・モーター2連率のレース内 z を入れ、値のレース内 z を足す。区間は日ブートストラップ）、
時系列で分けた対数損失の差（学習 2023-10〜2025-09、検証 2025-10〜2026-09、区間は日ブートストラップ）。
"""
import sys, json, numpy as np, pandas as pd
W, OUT = sys.argv[1], sys.argv[2]
rng = np.random.default_rng(7)
f = pd.read_pickle(f"{W}/feat.pkl")
key = ["race_date", "venue_code", "race_number"]
f = f.dropna(subset=["win_rate", "motor_2rate", "grade"])
g = f.groupby(key)
f = f[g.boat_number.transform("count") == 6]
f = f[f.groupby(key).n.transform("min") >= 6]  # 6艇とも想定コースの走が6以上（画面の小標本の線 SMALL_SAMPLE_THRESHOLD=6）
f = f.sort_values(key + ["boat_number"]).reset_index(drop=True)
R = len(f) // 6
print("races", R, f.race_date.min(), f.race_date.max())
MET = {"stable_rate": 1, "late_rate": -1, "brk_count": 1, "brk_rate": 1, "avg_st": -1}
# 同じコース・同じ級別の平均との差（画面の下段）。平均は学習期間の走で作る
tr_mask = f.race_date < "2025-10-01"
for m in MET:
    base = f[tr_mask].groupby(["course", "grade"])[m].mean()
    f[m + "_diff"] = f[m] - pd.Series(list(zip(f.course, f.grade))).map(base).values
def wilson(k, n):
    if n == 0: return None
    p = k / n; z = 1.96; den = 1 + z * z / n; c = (p + z * z / (2 * n)) / den; h = z * np.sqrt(p * (1 - p) / n + z * z / (4 * n * n)) / den
    return [round(p, 4), round(c - h, 4), round(c + h, 4), int(n)]
def race_rank(col, sign, mask=None):
    v = f[col] * sign
    if mask is not None: v = v.where(mask)
    return v.groupby([f[k] for k in key]).rank(ascending=False, method="min")
nb = f.course.values
# 条件付きロジット
def zr(col):
    x = f[col].values.reshape(R, 6); mu = np.nanmean(x, 1, keepdims=True); sd = np.nanstd(x, 1, keepdims=True)
    z = (x - mu) / np.where(sd > 0, sd, np.nan); z = np.nan_to_num(z, nan=0.0); return np.clip(z, -3, 3)
Y = f.win.values.reshape(R, 6); days = f.race_date.values.reshape(R, 6)[:, 0]
BX = np.stack([(nb.reshape(R, 6) == b).astype(float) for b in range(2, 7)], -1)
WR = zr("win_rate")[..., None]; MO = zr("motor_2rate")[..., None]
def fit(X, idx=None, it=30, w=None):
    # w: レースごとの重み（日ブートストラップで引いた回数）。配列を写さずに済ませる
    if idx is not None:
        w = np.bincount(idx, minlength=len(X)).astype(float)
    y = Y; k = X.shape[-1]; b = np.zeros(k); Xf = X.reshape(-1, k)
    for _ in range(it):
        u = X @ b; u -= u.max(1, keepdims=True); p = np.exp(u); p /= p.sum(1, keepdims=True)
        ex = (p[..., None] * X).sum(1); r = (y[..., None] * X).sum(1) - ex
        ww = np.ones(len(X)) if w is None else w
        gr = (r * ww[:, None]).sum(0)
        H = (Xf * (p * ww[:, None]).reshape(-1, 1)).T @ Xf - (ex * ww[:, None]).T @ ex
        st = np.linalg.solve(H + 1e-9 * np.eye(k), gr); b += st
        if np.abs(st).max() < 1e-8: break
    return b
def nll(X, b, idx):
    u = X[idx] @ b; u -= u.max(1, keepdims=True); lp = u - np.log(np.exp(u).sum(1, keepdims=True))
    return -(Y[idx] * lp).sum(1)
ud = np.unique(days); di = {d: i for i, d in enumerate(ud)}; dix = np.array([di[d] for d in days])
groups = [np.where(dix == i)[0] for i in range(len(ud))]
def boot(X, j, reps=None):
    # 日でまとめたサンドイッチ分散（同じ日の会場・レースの相関を残す）。ブートストラップの代わり（手元の機械が重く回らないため）
    b = fit(X); k = X.shape[-1]; Xf = X.reshape(-1, k)
    u = X @ b; u -= u.max(1, keepdims=True); p = np.exp(u); p /= p.sum(1, keepdims=True)
    ex = (p[..., None] * X).sum(1); r = (Y[..., None] * X).sum(1) - ex
    H = (Xf * p.reshape(-1, 1)).T @ Xf - ex.T @ ex
    G = np.zeros((len(ud), k)); np.add.at(G, dix, r)
    Hi = np.linalg.inv(H); V = Hi @ (G.T @ G) @ Hi; se = float(np.sqrt(V[j, j]))
    return [round(float(b[j] - 1.96 * se), 4), round(float(b[j] + 1.96 * se), 4)]

res = {}
trn = days < "2025-10-01"; tst = ~trn; ti = np.where(tst)[0]; tri = np.where(trn)[0]
def Zm(m):
    s = MET[m]; z = (zr(m + "_diff") * s)[..., None]
    return z * (nb.reshape(R, 6) > 1)[..., None] if m.startswith("brk") else z
base = [BX, WR, MO, Zm("avg_st")]
X0 = np.concatenate(base, -1); b0 = fit(X0, tri); l0 = nll(X0, b0, ti)
for m in ["stable_rate", "late_rate", "brk_count"]:
    X = np.concatenate(base + [Zm(m)], -1); j = X.shape[-1] - 1
    ci = boot(X, j); b = fit(X)
    b1 = fit(X, tri); dl = nll(X, b1, ti) - l0
    sm = pd.DataFrame({"d": dl, "k": dix[ti]}).groupby("k").d.agg(["sum", "count"]); bs = []
    for _ in range(1000):
        pk = rng.integers(0, len(sm), len(sm)); bs.append(sm["sum"].values[pk].sum() / sm["count"].values[pk].sum())
    res[m] = {"coef_per_sd_given_avgst": round(float(b[j]), 4), "ci95_day_cluster": ci,
              "dlogloss_vs_avgst_model": round(float(dl.mean()), 6), "ci95": [round(float(np.percentile(bs, 2.5)), 6), round(float(np.percentile(bs, 97.5)), 6)]}
    print(m, res[m], flush=True)
json.dump({"base": "艇番2〜6＋勝率z＋モーター2連率z＋平均ST（同コース同級別との差）z", "results": res, "test_races": int(len(ti))}, open(OUT, "w"), ensure_ascii=False, indent=1)

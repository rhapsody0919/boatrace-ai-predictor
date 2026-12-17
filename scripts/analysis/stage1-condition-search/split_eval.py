"""モデルの意見が割れたレースは荒れやすいか・M2 に上乗せがあるかを、1回だけ測る（事前登録 private の 2026-12-09/split-and-marks-prereg.md 問いA と、後ろの「審査を反映した決まり」）。

主: A1（M2 の1位の確率の5分位で層にした、割れの有無での1号艇の1着率の差。日×場の塊の bootstrap、z=2.24）と
    A2（1号艇の1着の log loss に、割れの印を M2 の確率へ足す上乗せ。ロジスティック、日で分けた5分割の交差検証）。他は記述。
使う行: 締切の前に作られた行だけ（Watson・Mycroft は model_trained_at < predicted_at < 締切も）。4モデルがそろい6艇のレース。副は Poirot を外した3モデル。
  <venv>/bin/python scripts/analysis/stage1-condition-search/split_eval.py   （split_fetch.js の split-raw.json が先に要る）
入力: stage1/split/split-raw.json・stage1/m2/more-preds-main.pkl・stage1/main-2025-12-03-2026-12-05.json。出力: stage1/split/split.txt・split.json（repo に数は入れない）
"""
import json
import warnings
import os
import sys

import numpy as np
import pandas as pd
from sklearn.linear_model import LogisticRegression

warnings.filterwarnings("ignore")

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from hitrate import boot  # noqa: E402

ST = os.path.expanduser("~/.config/ryujin/private/ai-prediction/stage1")
OUT = f"{ST}/split"
Z = 2.24
NB = 1000
LINES = []
RES = {}


def say(s=""):
    LINES.append(s)
    print(s)


def arr(d):
    """{"1":p,…,"6":p} → (6,)。6艇そろわない・負・合計0は NaN の行"""
    if not isinstance(d, dict):
        return np.full(6, np.nan)
    v = np.array([d.get(str(i), np.nan) for i in range(1, 7)], float)
    if not np.isfinite(v).all() or (v < 0).any() or v.sum() <= 0:
        return np.full(6, np.nan)
    return v / v.sum()


def stack(col):
    return np.vstack([arr(x) for x in col])


def ts(s):
    return pd.to_datetime(s, utc=True, errors="coerce")


# ---------- 読み込み ----------
raw = pd.DataFrame(json.load(open(f"{OUT}/split-raw.json")))
for c in ("dl", "wt", "wp", "mt", "mp", "pp", "exc"):
    raw[c] = ts(raw[c])
for k, c in (("W", "ww"), ("My", "mw"), ("P", "pw")):
    raw[f"p{k}"] = list(stack(raw[c]))
raw["okW"] = raw.wp.notna() & (raw.wp < raw.dl) & (raw.wt < raw.wp)
raw["okM"] = raw.mp.notna() & (raw.mp < raw.dl) & (raw.mt < raw.mp)
raw["okP"] = raw.pp.notna() & (raw.pp < raw.dl)
raw["hasW"], raw["hasM"], raw["hasP"] = (np.isfinite(np.vstack(raw[f"p{k}"])).all(1) for k in ("W", "My", "P"))

pm = pd.read_pickle(f"{ST}/m2/more-preds-main.pkl")
pos = pm.pivot(index="race_id", columns="boat", values="pos").reindex(columns=range(1, 7))
pM = pm.pivot(index="race_id", columns="boat", values="p_M").reindex(columns=range(1, 7))
m2 = pd.DataFrame({"pM": list(pM.to_numpy()), "win": (pos == 1).to_numpy().argmax(1) + 1,
                   "nwin": (pos == 1).sum(1).to_numpy(), "n6": pM.notna().all(1).to_numpy()}, index=pM.index)
res = pd.DataFrame(json.load(open(f"{ST}/main-2025-12-03-2026-12-05.json"))).set_index("race_id")[["d", "v", "pw", "p3", "rf", "dh"]]
res = res.rename(columns={"pw": "pwin", "v": "vv", "d": "dd"})
df = raw.set_index("race_id").drop(columns=["v"]).join(m2, how="inner").join(res, how="inner")
df = df[df.n6 & (df.nwin == 1) & ~df.dh.astype(bool)].copy()
df["pM"] = [x / x.sum() for x in df.pM]
df["day"] = df.dd.astype(str)
df["blk"] = df.day + "-" + df.vv.astype(str)
df["rband"] = pd.cut(df.rn, [0, 4, 8, 12], labels=False)
df["cell"] = df.vv.astype(int) * 3 + df.rband.astype(int)
say(f"== 材料 ==\n3表を取った行のあるレース {len(raw)}、M2 の6艇・勝ち1艇・同着なしと結合できた {len(df)}（{df.day.min()}〜{df.day.max()}）")
say(f"Watson の model_trained_at >= predicted_at の行: {int((raw.hasW & raw.wp.notna() & (raw.wt >= raw.wp)).sum())}、Mycroft: {int((raw.hasM & raw.mp.notna() & (raw.mt >= raw.mp)).sum())}（締切の前でも除く）")

U4 = df[df.hasW & df.hasM & df.hasP]
K4 = U4[U4.okW & U4.okM & U4.okP]
U3 = df[df.hasW & df.hasM]
K3 = U3[U3.okW & U3.okM]
say(f"4モデルがそろう {len(U4)}R → 締切の前の行だけ {len(K4)}R（{len(K4)/len(U4):.1%}）。3モデル（Poirot 外し）{len(U3)}R → {len(K3)}R（{len(K3)/len(U3):.1%}）")
RES["n"] = dict(U4=len(U4), K4=len(K4), U3=len(U3), K3=len(K3))


# ---------- 部品 ----------
def mat(d, col):
    return np.vstack(d[col].to_numpy())


def tops(d, cols):
    T = np.stack([mat(d, c).argmax(1) for c in cols], 1)  # 同点は番号の小さい方（argmax は先頭）
    return T


def split_class(T):
    nd = np.array([len(set(r)) for r in T])
    if T.shape[1] == 4:
        return np.where(nd == 1, "a", np.where(nd == 2, np.array(["b" if sorted(np.bincount(r)[np.bincount(r) > 0]) == [1, 3] else "c" for r in T]), "c"))
    return np.where(nd == 1, "a", np.where(nd == 2, "b", "c"))


def block_idx(blk):
    ub, inv = np.unique(blk, return_inverse=True)
    return [np.where(inv == i)[0] for i in range(len(ub))]


def boot_vals(fn, blk, n=NB, seed=0):
    rng = np.random.default_rng(seed)
    mem = block_idx(blk)
    out = []
    for _ in range(n):
        pick = rng.integers(0, len(mem), len(mem))
        out.append(fn(np.concatenate([mem[i] for i in pick])))
    return np.array(out)


def ci(est, vs):
    se = np.nanstd(vs)
    return dict(est=float(est), se=float(se), z224=[float(est - Z * se), float(est + Z * se)],
                pct95=[float(np.nanpercentile(vs, 2.5)), float(np.nanpercentile(vs, 97.5))])


def fmt(c, p=4):
    return f"{c['est']:+.{p}f}  z=2.24 幅 [{c['z224'][0]:+.{p}f}, {c['z224'][1]:+.{p}f}]  95%幅 [{c['pct95'][0]:+.{p}f}, {c['pct95'][1]:+.{p}f}]"


def a1(d, cols, w=None, tag=""):
    """M2 の1位の確率の5分位で層にした、割れ（a でない）対 a の1号艇1着率の差（割れ − 同じ）。負＝割れが荒れやすい"""
    cls = split_class(tops(d, cols))
    split = (cls != "a").astype(int)
    top = mat(d, "pM").max(1)
    edges = np.quantile(top, [0.2, 0.4, 0.6, 0.8])
    q = np.searchsorted(edges, top, side="right")
    y = (d.win.to_numpy() == 1).astype(float)
    w = np.ones(len(d)) if w is None else w
    cell = q * 2 + split

    def f(idx):
        sw = np.bincount(cell[idx], weights=w[idx], minlength=10)
        sy = np.bincount(cell[idx], weights=(w * y)[idx], minlength=10)
        num = den = 0.0
        for s in range(5):
            if sw[2 * s] > 0 and sw[2 * s + 1] > 0:
                ws = sw[2 * s] + sw[2 * s + 1]
                num += ws * (sy[2 * s + 1] / sw[2 * s + 1] - sy[2 * s] / sw[2 * s])
                den += ws
        return num / den if den > 0 else np.nan

    est = f(np.arange(len(d)))
    c = ci(est, boot_vals(f, d.blk.to_numpy()))
    rows = []
    for s in range(5):
        m = q == s
        rows.append(dict(q=s + 1, n=int(m.sum()), n_split=int(split[m].sum()), top_lo=float(top[m].min()), top_hi=float(top[m].max()),
                         b1_same=float(y[m & (split == 0)].mean()) if (m & (split == 0)).any() else None,
                         b1_split=float(y[m & (split == 1)].mean()) if (m & (split == 1)).any() else None))
    return c, rows, dict(a=int((cls == "a").sum()), b=int((cls == "b").sum()), c=int((cls == "c").sum()))


def a2(d, cols, w=None):
    """1号艇の1着の log loss: logit(M2 の1号艇の確率) だけ 対 ＋割れの印。日で分けた5分割の交差検証。正＝上乗せで良くなる"""
    cls = split_class(tops(d, cols))
    split = (cls != "a").astype(float)
    p1 = np.clip(mat(d, "pM")[:, 0], 1e-6, 1 - 1e-6)
    x0 = np.log(p1 / (1 - p1))[:, None]
    x1 = np.hstack([x0, split[:, None]])
    y = (d.win.to_numpy() == 1).astype(int)
    days = np.array(sorted(d.day.unique()))
    fold_of = dict(zip(np.random.default_rng(0).permutation(days), np.arange(len(days)) % 5))
    fold = d.day.map(fold_of).to_numpy()
    oof0 = np.zeros(len(d)); oof1 = np.zeros(len(d))
    for k in range(5):
        tr, te = fold != k, fold == k
        for X, o in ((x0, oof0), (x1, oof1)):
            o[te] = LogisticRegression(penalty=None, max_iter=2000).fit(X[tr], y[tr]).predict_proba(X[te])[:, 1]
    ll = lambda o: -(y * np.log(np.clip(o, 1e-9, 1)) + (1 - y) * np.log(np.clip(1 - o, 1e-9, 1)))
    dl = ll(oof0) - ll(oof1)
    w = np.ones(len(d)) if w is None else w
    f = lambda idx: np.average(dl[idx], weights=w[idx])
    c = ci(f(np.arange(len(d))), boot_vals(f, d.blk.to_numpy()))
    full = LogisticRegression(penalty=None, max_iter=2000).fit(x1, y)
    return c, dict(ll_base=float(ll(oof0).mean()), ll_aug=float(ll(oof1).mean()), coef_logit=float(full.coef_[0][0]), coef_split=float(full.coef_[0][1]))


def cell_weights(K, U):
    """会場×R の帯で K を U の構成に合わせ直す重み"""
    pu = U.cell.value_counts(normalize=True)
    pk = K.cell.value_counts(normalize=True)
    return K.cell.map(lambda c: pu.get(c, 0) / pk[c]).to_numpy()


def block(title, K, U, cols):
    say(f"\n== {title} ==")
    out = {}
    c, rows, cnt = a1(K, cols)
    say(f"レース {len(K)}（a 全部同じ {cnt['a']}・b {cnt['b']}・c {cnt['c']}）")
    say(f"[A1 主] 層（M2 の1位の確率の5分位）で揃えた1号艇の1着率の差（割れ − 同じ）: {fmt(c)}")
    for r in rows:
        say(f"   5分位{r['q']} 1位の確率 {r['top_lo']:.3f}〜{r['top_hi']:.3f} n={r['n']} 割れ{r['n_split']}  1号艇1着率 同じ={r['b1_same']} 割れ={r['b1_split']}")
    c2, info = a2(K, cols)
    say(f"[A2 主] 1号艇の1着の log loss の上乗せ（基準 − 割れの印を足した。正＝良くなる、1レースあたり）: {fmt(c2, 5)}")
    say(f"   交差検証の log loss 基準 {info['ll_base']:.5f} → 足した {info['ll_aug']:.5f}。全件の当てはめの係数: logit {info['coef_logit']:.3f}・割れ {info['coef_split']:+.3f}")
    wt = cell_weights(K, U)
    cw, _, _ = a1(K, cols, wt)
    c2w, _ = a2(K, cols, wt)
    say(f"[副 会場×R帯で全体に重みを合わせ直し] A1: {fmt(cw)}\n   A2: {fmt(c2w, 5)}")
    out.update(counts=cnt, A1=c, A1_rows=rows, A2=c2, A2_info=info, A1_reweighted=cw, A2_reweighted=c2w)
    return out


# ---------- 主 ----------
C4 = ["pM", "pW", "pMy", "pP"]
C3 = ["pM", "pW", "pMy"]
RES["main_4"] = block("主: 4モデル（M2・Watson・Mycroft・Poirot lgbm-v2）、締切の前の行", K4, U4, C4)
RES["sub_3"] = block("副: Poirot を外した3モデル（M2・Watson・Mycroft）、締切の前の行", K3, U3, C3)

# ---------- 記述（主の定義の4モデル） ----------
say("\n== 記述: 割れの帯ごと（4モデル） ==")
K = K4.copy()
K["cls"] = split_class(tops(K, C4))
K["top"] = mat(K, "pM").argmax(1) + 1
K["hit"] = (K.top == K.win).astype(float)
K["b1"] = (K.win == 1).astype(float)
K["ll"] = -np.log(np.clip([p[w - 1] for p, w in zip(K.pM, K.win)], 1e-9, 1))
K["roi"] = [100.0 if t in (rf or []) else (pw if t == w else 0.0) for t, w, rf, pw in zip(K.top, K.win, K.rf, K.pwin)]
K["tv"] = 0.5 * np.abs(mat(K, "pM") - (mat(K, "pW") + mat(K, "pMy") + mat(K, "pP")) / 3).sum(1)
K["tvb"] = pd.qcut(K.tv, 3, labels=["小", "中", "大"]).astype(str)


def desc(g, name):
    n = len(g)
    blk = g.blk.to_numpy()
    r = {"n": n}
    for k, col in (("M2 1位の的中率", "hit"), ("1号艇の1着率", "b1"), ("M2 log loss", "ll"), ("M2 1位の単勝の回収率(%)", "roi")):
        v = g[col].to_numpy()
        lo, hi = boot(lambda i: v[i].mean(), blk, n=NB)
        r[k] = [float(v.mean()), float(lo), float(hi)]
    r["3連単払戻 中央値"] = float(g.p3.median()); r["3連単払戻 平均"] = float(g.p3.mean())
    say(f"{name:<12} n={n:<5} " + "  ".join(f"{k} {r[k][0]:.4f}[{r[k][1]:.4f},{r[k][2]:.4f}]" for k in ("M2 1位の的中率", "1号艇の1着率", "M2 log loss")) +
        f"  回収率 {r['M2 1位の単勝の回収率(%)'][0]:.1f}[{r['M2 1位の単勝の回収率(%)'][1]:.1f},{r['M2 1位の単勝の回収率(%)'][2]:.1f}]  3連単 中央値 {r['3連単払戻 中央値']:.0f} 平均 {r['3連単払戻 平均']:.0f}")
    return r


RES["desc"] = {}
for k, nm in (("a", "a 全部同じ"), ("b", "b 3対1"), ("c", "c 2対2以上")):
    RES["desc"][k] = desc(K[K.cls == k], nm)
RES["desc"]["all"] = desc(K, "全体")
say("-- M2 と他3つの平均の全変動距離の3分位 --")
for k in ("小", "中", "大"):
    g = K[K.tvb == k]
    say(f"(距離 {g.tv.min():.3f}〜{g.tv.max():.3f})")
    RES["desc"]["tv_" + k] = desc(g, f"距離{k}")

# ---------- 偏り ----------
say("\n== 偏り: 締切の前の行が残ったレース K と、落ちたレース D（4モデルがそろうレースの中） ==")
U = U4.copy()
U["kept"] = U.index.isin(K4.index)
U["hit"] = (mat(U, "pM").argmax(1) + 1 == U.win).astype(float)
U["b1"] = (U.win == 1).astype(float)
U["ll"] = -np.log(np.clip([p[w - 1] for p, w in zip(U.pM, U.win)], 1e-9, 1))
Ub = U.blk.to_numpy()
RES["bias"] = {}
wk = cell_weights(U[U.kept], U)
for col, nm in (("hit", "M2 1位の的中率"), ("b1", "1号艇の1着率"), ("ll", "M2 log loss")):
    v = U[col].to_numpy(); k = U.kept.to_numpy()
    f = lambda idx: v[idx][k[idx]].mean() - v[idx][~k[idx]].mean()
    c = ci(f(np.arange(len(U))), boot_vals(f, Ub))
    rw = float(np.average(v[k], weights=wk))
    RES["bias"][nm] = dict(K=float(v[k].mean()), D=float(v[~k].mean()), U=float(v.mean()), K_reweighted=rw, diff_K_minus_D=c)
    say(f"{nm}: 残り K {v[k].mean():.4f}  落ち D {v[~k].mean():.4f}  全体 U {v.mean():.4f}  K を会場×R帯で U に合わせ直し {rw:.4f}  差(K−D) {fmt(c)}")
say(f"落ちたレース D = {int((~U.kept).sum())}R")


def share(s):
    return s.value_counts(normalize=True)


rk, ru = share(U[U.kept].rn), share(U.rn)
say("R 番号の構成（K / U、%）: " + " ".join(f"R{r}:{100*rk.get(r,0):.1f}/{100*ru.get(r,0):.1f}" for r in range(1, 13)))
vk, vu = share(U[U.kept].vv), share(U.vv)
dv = (vk.reindex(vu.index).fillna(0) - vu).sort_values()
say("会場の構成の差（K−U、pt）が大きい: 少ない側 " + " ".join(f"{int(i)}:{100*x:+.1f}" for i, x in dv.head(4).items()) + " / 多い側 " + " ".join(f"{int(i)}:{100*x:+.1f}" for i, x in dv.tail(4).items()))
mk, mu = share(U[U.kept].day.str[:7]), share(U.day.str[:7])
say("月の構成（K / U、%）: " + " ".join(f"{m}:{100*mk.get(m,0):.1f}/{100*mu[m]:.1f}" for m in sorted(mu.index)))
say(f"R9 以降の割合: K {100*(U[U.kept].rn>=9).mean():.1f}%  U {100*(U.rn>=9).mean():.1f}%")
RES["bias"]["R_share"] = dict(K={int(k): float(v) for k, v in rk.items()}, U={int(k): float(v) for k, v in ru.items()})
RES["bias"]["venue_share_diff_pt"] = {int(i): float(100 * x) for i, x in dv.items()}
RES["bias"]["month_share"] = dict(K={k: float(v) for k, v in mk.items()}, U={k: float(v) for k, v in mu.items()})
say("-- predicted_at から締切までの分（正＝締切の前）。分位 5/25/50/75/95 --")
RES["bias"]["lead_min"] = {}
for nm, pc in (("Watson", "wp"), ("Mycroft", "mp"), ("Poirot", "pp")):
    lead = (U.dl - U[pc]).dt.total_seconds() / 60
    q = lambda s: np.round(np.percentile(s, [5, 25, 50, 75, 95]), 0).tolist()
    RES["bias"]["lead_min"][nm] = dict(K=q(lead[U.kept]), U=q(lead))
    say(f"{nm}: K {q(lead[U.kept])}  U {q(lead)}（全体 U のうち締切の前 {100*(lead>0).mean():.1f}%）")
say("-- 展示 --")
ex6 = (U.nex == 6)
say(f"展示タイムが6艇そろう割合（問い合わせ時点）: K {100*ex6[U.kept].mean():.1f}%  U {100*ex6.mean():.1f}%")
RES["bias"]["exh6"] = dict(K=float(ex6[U.kept].mean()), U=float(ex6.mean()))
for nm, pc in (("Watson", "wp"), ("Mycroft", "mp"), ("Poirot", "pp")):
    e = (U.exc.notna() & (U.exc < U[pc]))
    say(f"{nm} の predicted_at より前に展示の行がある（created_at が目安、遅れて書かれた行は数えない）: K {100*e[U.kept].mean():.1f}%  U {100*e.mean():.1f}%")
    RES["bias"][f"exh_before_{nm}"] = dict(K=float(e[U.kept].mean()), U=float(e.mean()))
say("\n取り置きの期（2026-12-06〜）: M2 の予測（more-preds-main.pkl）が 12-05 までで、結果の表も 12-05 まで。この回では測らない")

json.dump(RES, open(f"{OUT}/split.json", "w"), ensure_ascii=False, indent=1, default=float)
open(f"{OUT}/split.txt", "w").write("\n".join(LINES) + "\n")

"""M の結論を覆しうる点の検証のうち、学び直しが要らない物（2023 の期の外の予測と本体の期の記述だけ。確認の期は使わない。オーナー 12/9）。

1. λ: Henery–Stern の λ は FULL の 2023 で決めた (0.6, 0.5)。M の 2023 の予測で当て直し、本体の期の3連単 log loss・線・帯が動くか
2. 月ごと: 本体の期の月ごとに、M−FULL の1着 log loss の差と、5号艇・6号艇アラートの率（帯0 を含む）。傾き（月あたり）も出す
3. 返還・欠場: 評価は返還のあるレースを外している。本番では朝にアラートが出るので、外したレースでアラートの艇が
   F・欠場・失格になった分を「3着内でない」と数えると率がいくら下がるか
入力: m-preds-explore.pkl・more-preds-main.pkl・remeasure-m.json。出力: 標準出力と OUT_DIR/verify-m-desc.json
  <venv>/bin/python scripts/analysis/stage1-condition-search/verify_m_desc.py
"""
import json
import os
import sys

import numpy as np
import pandas as pd

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from register import LAMBDA  # noqa: E402
from remeasure_m import OUT_DIR, valid_races  # noqa: E402
from rookie_top3 import top3_prob  # noqa: E402
from train_eval import PERMS, race_matrix, trifecta_probs  # noqa: E402


def mats(t: pd.DataFrame, col: str):
    ids = t.pivot(index="race_id", columns="boat", values=col).index
    pos = t.pivot(index="race_id", columns="boat", values="pos").reindex(index=ids, columns=range(1, 7)).to_numpy()
    return ids, race_matrix(t, col), pos


def tri_ll(P, pos, lam):
    T = trifecta_probs(P, *lam)
    order = np.argsort(pos, axis=1)[:, :3]
    k = np.array([np.where((PERMS == o).all(1))[0][0] for o in map(tuple, order)])
    return -np.log(np.clip(T[np.arange(len(T)), k], 1e-12, 1))


def band_rates(P3, pos, line, edges):
    out = {}
    for b in (5, 6):
        p, y = P3[:, b - 1], pos[:, b - 1] <= 3
        a = p >= line[b]
        g = np.digitize(p[a], edges[b])
        out[b] = dict(n=int(a.sum()), rate=float(y[a].mean()), bands=[float(y[a][g == k].mean()) for k in range(3)])
    return out


def main():
    rm = json.load(open(f"{OUT_DIR}/remeasure-m.json"))
    line = {int(k): v for k, v in rm["line"].items()}
    edges = {int(k): v for k, v in rm["band_edges_2023"].items()}
    ex = pd.read_pickle(f"{OUT_DIR}/m-preds-explore.pkl")
    t23 = ex[(ex["d"] >= "2023-01-01") & ex["race_id"].isin(valid_races(ex))]
    mn_all = pd.read_pickle(f"{OUT_DIR}/more-preds-main.pkl")
    mn = mn_all[mn_all["race_id"].isin(valid_races(mn_all))]
    out = {}

    # 1. λ
    _, P23, pos23 = mats(t23, "p_M")
    grid = [(a, b) for a in np.arange(0.4, 1.01, 0.05) for b in np.arange(0.3, 1.01, 0.05)]
    ll = {g: tri_ll(P23, pos23, g).mean() for g in grid}
    best = min(ll, key=ll.get)
    best = (round(float(best[0]), 2), round(float(best[1]), 2))
    ids, Pm, posm = mats(mn, "p_M")
    P3_23 = {lam: top3_prob(trifecta_probs(P23, *lam)) for lam in (LAMBDA, best)}
    line_new = {b: float(np.quantile(P3_23[best][:, b - 1], 0.95)) for b in (5, 6)}
    edges_new = {}
    for b in (5, 6):
        p = P3_23[best][:, b - 1]
        edges_new[b] = [float(x) for x in np.quantile(p[p >= line_new[b]], [1 / 3, 2 / 3])]
    r = dict(lambda_old=list(LAMBDA), lambda_2023_M=list(best), ll3_2023_old=float(ll[min(grid, key=lambda g: abs(g[0] - LAMBDA[0]) + abs(g[1] - LAMBDA[1]))]),
             ll3_2023_new=float(ll[min(ll, key=ll.get)]),
             main_ll3_old=float(tri_ll(Pm, posm, LAMBDA).mean()), main_ll3_new=float(tri_ll(Pm, posm, best).mean()),
             line_new=line_new, edges_new=edges_new,
             main_old=band_rates(top3_prob(trifecta_probs(Pm, *LAMBDA)), posm, line, edges),
             main_new=band_rates(top3_prob(trifecta_probs(Pm, *best)), posm, line_new, edges_new))
    out["lambda"] = r
    print(f"λ: 旧 {LAMBDA} → M の 2023 で {best}｜2023 の3連単 log loss {r['ll3_2023_old']:.4f} → {r['ll3_2023_new']:.4f}｜本体の期 {r['main_ll3_old']:.4f} → {r['main_ll3_new']:.4f}")
    for b in (5, 6):
        o, n = r["main_old"][b], r["main_new"][b]
        print(f" {b}号艇 線 {line[b]:.4f}→{line_new[b]:.4f}｜本体の期 {o['n']}R {o['rate']:.1%} 帯 {'/'.join(f'{x:.1%}' for x in o['bands'])}"
              f" → {n['n']}R {n['rate']:.1%} 帯 {'/'.join(f'{x:.1%}' for x in n['bands'])}")

    # 2. 月ごと
    P3m = top3_prob(trifecta_probs(Pm, *LAMBDA))
    _, Pf, _ = mats(mn, "p_FULL")
    win = posm.argmin(1)
    dll = -np.log(np.clip(Pm[np.arange(len(win)), win], 1e-9, 1)) + np.log(np.clip(Pf[np.arange(len(win)), win], 1e-9, 1))
    month = mn.groupby("race_id")["d"].first().reindex(ids).dt.strftime("%Y-%m").to_numpy()
    rows = []
    for m in sorted(set(month)):
        s = month == m
        br = band_rates(P3m[s], posm[s], line, edges)
        rows.append(dict(m=m, races=int(s.sum()), dll=float(dll[s].mean()), **{f"b{b}": br[b] for b in (5, 6)}))
        print(f" {m} {s.sum()}R M−FULL {dll[s].mean():+.4f}｜5号艇 {br[5]['n']}R {br[5]['rate']:.1%}（帯0 {br[5]['bands'][0]:.1%}）"
              f"｜6号艇 {br[6]['n']}R {br[6]['rate']:.1%}（帯0 {br[6]['bands'][0]:.1%}）")
    x = np.arange(len(rows))
    slope = {k: float(np.polyfit(x, [f(r) for r in rows], 1)[0]) for k, f in (
        ("dll", lambda r: r["dll"]), ("b5", lambda r: r["b5"]["rate"]), ("b6", lambda r: r["b6"]["rate"]), ("b6_band0", lambda r: r["b6"]["bands"][0]))}
    out["monthly"], out["slope"] = rows, slope
    print(" 傾き（月あたり）: " + "・".join(f"{k} {v:+.4f}" for k, v in slope.items()) + f"｜M−FULL が負の月 {sum(r['dll'] < 0 for r in rows)}/{len(rows)}")

    # 3. 返還・欠場
    full6 = mn_all.groupby("race_id")["boat"].nunique()
    t = mn_all[mn_all["race_id"].isin(full6[full6 == 6].index)]
    ida, Pa, posa = mats(t, "p_M")
    refa = t.pivot(index="race_id", columns="boat", values="refund").reindex(index=ida, columns=range(1, 7)).fillna(0).to_numpy()
    has = ~np.isnan(posa).all(1)  # 着が1つも無い（中止）は除く
    P3a = top3_prob(trifecta_probs(Pa, *LAMBDA))
    valid = set(valid_races(mn_all))
    isv = np.array([i in valid for i in ida])
    r3 = {}
    for b in (5, 6):
        a = (P3a[:, b - 1] >= line[b]) & has
        y = np.nan_to_num(posa[:, b - 1], nan=9) <= 3
        own = a & (refa[:, b - 1] > 0)
        r3[b] = dict(alerts_all=int(a.sum()), excluded=int((a & ~isv).sum()), own_refund=int(own.sum()),
                     rate_valid=float(y[a & isv].mean()), rate_all=float(y[a].mean()), rate_all_drop_own=float(y[a & ~own].mean()))
        x3 = r3[b]
        print(f" {b}号艇 返還・欠場: アラート {x3['alerts_all']}R のうち評価から外れた {x3['excluded']}R（その艇の返還 {x3['own_refund']}R）｜"
              f"率 評価の内 {x3['rate_valid']:.1%}・全部（その艇の返還は外れ）{x3['rate_all']:.1%}・その艇の返還だけ除く {x3['rate_all_drop_own']:.1%}")
    out["refund"] = r3
    json.dump(out, open(f"{OUT_DIR}/verify-m-desc.json", "w"), ensure_ascii=False, indent=1, default=float)


if __name__ == "__main__":
    main()

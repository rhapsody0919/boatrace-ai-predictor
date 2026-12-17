"""5号艇・6号艇アラートを C1（2着・3着を直に学ぶ形）の3着内にそろえるための測り直しと、今の HS の値との差の分布（依頼元 12/9、記述）。

手順は remeasure_m.py と同じ: 線は 2023 の期の外の予測（C1 は 2020〜2022 で学んだ dev2023 のモデル、HS は伸ばす窓の M2）の上位5%、
帯の境目は 2023 のアラートの3分位、帯の実績は確認の期と本体の期（どちらも記述。選び直しはしない）。新人（rid > manifest の rookie_rid_over）を除く版も並べる。
  ~/.config/ryujin/private/ai-prediction/stage1/venv/bin/python scripts/analysis/stage1-condition-search/cond_alert.py
入力: cond_model.py と同じ（stage1/cond のモデル・feat*.pkl、stage1/m2 の予測）。出力: 標準出力と stage1/cond/alert.txt（数は repo に入れない）
"""
import os
import sys

import numpy as np
import pandas as pd
from sklearn.metrics import roc_auc_score

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import cond_model as cm  # noqa: E402

say, mj, mr = cm.say, cm.mj, cm.mr
ROOKIE_RID_OVER = 5069  # outer_alert の manifest.json の rookie_rid_over（2026-12-09 の origin/master）
SEEDS_BOOT = 2000


def rookies(s):
    """(R,6) 新人の艇か（登録番号が線を超える）"""
    f = pd.read_pickle(f"{cm.M2DIR}/features-all.pkl")[["race_id", "boat", "rid"]]
    piv = f[f["race_id"].isin(set(s["ids"]))].pivot(index="race_id", columns="boat", values="rid").reindex(index=s["ids"], columns=range(1, 7))
    return piv.to_numpy() > ROOKIE_RID_OVER


def p3_forms(s, model):
    hs = mj.top3(mj.joint_i(s["P"]))
    c1 = mj.top3(model.full(s)[0])
    return {"HS": hs, "C1": c1}


def band_diff_ci(y, band, blk, nb, k):
    """帯 k+1 の率 − 帯 k の率の、塊（日×場）の bootstrap 95%"""
    rng = np.random.default_rng(5)
    S = [np.bincount(blk[band == q], weights=y[band == q], minlength=nb) for q in (k, k + 1)]
    C = [np.bincount(blk[band == q], minlength=nb).astype(float) for q in (k, k + 1)]
    pick = rng.integers(0, nb, (SEEDS_BOOT, nb))
    d = S[1][pick].sum(1) / np.maximum(C[1][pick].sum(1), 1) - S[0][pick].sum(1) / np.maximum(C[0][pick].sum(1), 1)
    return np.percentile(d, [2.5, 97.5])


def bands(name, p3, y3, rk, s, line, edges, exclude_rookie):
    ndays = len(np.unique(s["d"]))
    out = {}
    for b in (4, 5):
        use = ~rk[:, b] if exclude_rookie else np.ones(len(p3), bool)
        p, y = p3[:, b], y3[:, b]
        a = use & (p >= line[b])
        band = np.full(len(p), -1)
        band[a] = np.digitize(p[a], edges[b])
        auc = roc_auc_score(y[use], p[use])
        cells = []
        for k in range(3):
            m = band == k
            ci = mr.bci_sel(y[m], s["blk"], s["nb"], m)
            cells.append(f"帯{k + 1} {int(m.sum())}件中 {int(y[m].sum())}件 予測 {p[m].mean() * 100:.1f}% 実際 {y[m].mean() * 100:.1f}% [{ci[0] * 100:.1f},{ci[1] * 100:.1f}]")
        order = [band_diff_ci(y, band, s["blk"], s["nb"], k) for k in (0, 1)]
        kept = all(o[0] > 0 for o in order)
        say(f"  {name} {b + 1}号艇: アラート {int(a.sum())}件（{a.sum() / use.sum() * 100:.2f}%、1日約{a.sum() / ndays:.1f}件）予測 {p[a].mean() * 100:.1f}% 実際 {y[a].mean() * 100:.1f}%"
            f"｜普段 {y[use].mean() * 100:.1f}%｜AUC {auc:.4f}")
        say("     " + "｜".join(cells))
        say(f"     帯の順（隣の帯の差の95%）: 帯2−帯1 [{order[0][0] * 100:+.1f},{order[0][1] * 100:+.1f}]  帯3−帯2 [{order[1][0] * 100:+.1f},{order[1][1] * 100:+.1f}] → {'幅の上で保たれる' if kept else '幅の上では保たれない'}")
        out[b] = dict(rate=y[a].mean(), kept=kept, n=int(a.sum()))
    return out


def main(prod_only=False):
    sets = cm.load_sets(confirm=True)
    D, M, CF = sets[2023], sets["main"], sets["confirm"]
    final = cm.Cond.load(f"{cm.OUT}/model", True)
    dev = cm.Cond.load(f"{cm.OUT}/dev2023_C1", True)
    f23, fm, fc = p3_forms(D, dev), p3_forms(M, final), p3_forms(CF, final)
    rk = {"2023": rookies(D), "main": rookies(M), "confirm": rookies(CF)}
    y = {"main": cm.outcome(M, 3), "confirm": cm.outcome(CF, 3)}

    # 1. 差の分布（本体の期）
    line_hs = {b: np.quantile(f23["HS"][:, b], 0.95) for b in (4, 5)}
    if not prod_only:
        diff_dist(fm, f23, rk, line_hs)
    modes = ((False, True, "本番と同じ: 新人を含めて引いた線と境目を、新人の艇を除いて当てる"),) if prod_only else (
        (False, False, "新人を含む（remeasure_m.py と同じ）"), (True, True, "新人を除いて引き直す（参考）"))
    say("\n== 2. 測り直し（線は 2023 の上位5%、帯の境目は 2023 のアラートの3分位。帯の実績は記述）")
    res = {}
    for excl_line, excl_apply, tag in modes:
        say(f"\n-- {tag}")
        for form in ("HS", "C1"):
            p23 = f23[form]
            use23 = ~rk["2023"] if excl_line else np.ones_like(p23, bool)
            line = {b: np.quantile(p23[use23[:, b], b], 0.95) for b in (4, 5)}
            edges = {b: np.quantile(p23[use23[:, b] & (p23[:, b] >= line[b]), b], [1 / 3, 2 / 3]) for b in (4, 5)}
            say(f"  {form}: 線 5号艇 {line[4]:.4f}・6号艇 {line[5]:.4f}｜帯の境目 5号艇 {edges[4].round(4).tolist()}・6号艇 {edges[5].round(4).tolist()}")
            for per, s, fo in (("確認の期", CF, fc), ("本体の期", M, fm)):
                key = "confirm" if per == "確認の期" else "main"
                res[(excl_apply, form, per)] = bands(f"{form} {per}", fo[form], y[key], rk[key], s, line, edges, excl_apply)
    report(res)
    open(f"{cm.OUT}/{'alert-prod' if prod_only else 'alert'}.txt", "w").write("\n".join(mj.LOG) + "\n")


def diff_dist(fm, f23, rk, line_hs):
    say("== 1. 差の分布: 本体の期の全レース、C1 の3着内 − HS の3着内（pt）")
    say(f"  HS の線（2023 の上位5%、新人を含む）: 5号艇 {line_hs[4]:.4f}・6号艇 {line_hs[5]:.4f}（manifest は 0.6061・0.5095）")
    for b in (4, 5):
        d = (fm["C1"][:, b] - fm["HS"][:, b]) * 100
        q = np.percentile(d, [5, 25, 50, 75, 95])
        say(f"  {b + 1}号艇 全レース n={len(d)}: 平均 {d.mean():+.2f}  5/25/50/75/95% " + " / ".join(f"{x:+.2f}" for x in q)
            + f"  最小 {d.min():+.2f}  最大 {d.max():+.2f}")
        a = (fm["HS"][:, b] >= line_hs[b]) & ~rk["main"][:, b]
        da = d[a]
        q = np.percentile(da, [5, 25, 50, 75, 95])
        rank_hs = (-fm["HS"]).argsort(1).argsort(1)[:, b]
        rank_c1 = (-fm["C1"]).argsort(1).argsort(1)[:, b]
        say(f"    今のアラート（HS の線の上・新人を除く）n={int(a.sum())}: 平均 {da.mean():+.2f}  5/25/50/75/95% " + " / ".join(f"{x:+.2f}" for x in q)
            + f"  最小 {da.min():+.2f}  最大 {da.max():+.2f}")
        say(f"    そのうち C1 でレースの中の3着内の順位が下がる艇 {(rank_c1[a] > rank_hs[a]).mean() * 100:.1f}%・上がる艇 {(rank_c1[a] < rank_hs[a]).mean() * 100:.1f}%")



def report(res):
    say("\n== 3. 判定の材料（目安・根拠なし: C1 版の帯の実績が HS 版と同じ水準以上で、帯の順が幅の上で保たれる）")
    for per in ("確認の期", "本体の期"):
        for b in (4, 5):
            h, c = res[(True, "HS", per)][b], res[(True, "C1", per)][b]
            say(f"  {per} {b + 1}号艇（新人を除く）: アラートの実際 HS {h['rate'] * 100:.1f}%（{h['n']}件）→ C1 {c['rate'] * 100:.1f}%（{c['n']}件）"
                f"｜帯の順 HS {'保つ' if h['kept'] else '保たない'}・C1 {'保つ' if c['kept'] else '保たない'}")


if __name__ == "__main__":
    main(prod_only=len(sys.argv) > 1 and sys.argv[1] == "prod")

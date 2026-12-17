"""新人の艇で C1 の値が合うか（確認の期 2024-01-01〜2025-12-02、記述。事前登録 2026-12-10/rookie-calib-prereg.md）。

新人＝登録番号 > 5069 かつ初出から730日以内（本番 predict.is_rookie と同じ）。参考に登録番号を問わない版も並べる。
  PY=~/.config/ryujin/private/ai-prediction/stage1/venv/bin/python
  $PY scripts/analysis/stage1-condition-search/rookie_calib.py > ~/.config/ryujin/private/ai-prediction/stage1/cond/rookie-calib.txt
"""
import json
import os
import sys

import numpy as np
import pandas as pd

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import cond_model as cm  # noqa: E402
from train_eval import PERMS  # noqa: E402

say, mj = cm.say, cm.mj
RID_OVER, DAYS = 5069, 730
EDGES3 = [0.005, 0.01, 0.02, 0.05, 0.10]
LABEL3 = ["〜0.5%", "0.5〜1%", "1〜2%", "2〜5%", "5〜10%", "10%〜"]


def material():
    z = np.load(f"{cm.OUT}/joint-confirm.npz", allow_pickle=True)
    ids, c1 = z["ids"], z["c1"]
    races = pd.DataFrame(json.load(open(os.path.expanduser("~/.config/ryujin/private/ai-prediction/stage1/races.json")))).set_index("race_id")
    r = races.reindex(ids)
    ok = np.array([isinstance(fo, list) and len(fo) >= 3 and all(x is not None for x in fo[:3]) for fo in r["fo"]])
    ok &= ~r["dh"].fillna(False).astype(bool).to_numpy()
    ok &= np.array([not (rf or []) for rf in r["rf"]])
    say(f"確認の期 {len(ids)}R、同着・不成立・返還の艇のいるレースを外して {ok.sum()}R")
    ids, c1, r = ids[ok], c1[ok], r[ok]
    f = pd.read_pickle(f"{cm.M2DIR}/features-all.pkl")[["race_id", "boat", "rid", "days_since_debut"]]
    f = f[f["race_id"].isin(set(ids))]
    rid = f.pivot(index="race_id", columns="boat", values="rid").reindex(index=ids, columns=range(1, 7)).to_numpy(float)
    dd = f.pivot(index="race_id", columns="boat", values="days_since_debut").reindex(index=ids, columns=range(1, 7)).to_numpy(float)
    fo = np.array([x[:3] for x in r["fo"]], int) - 1
    d = r["d"].astype(str).to_numpy()
    blk = np.array([f"{a}-{v}" for a, v in zip(d, r["v"])])
    return ids, c1, rid, dd, fo, blk


def boot_rate(y, blk, nb=2000):
    ub, inv = np.unique(blk, return_inverse=True)
    s, n = np.bincount(inv, y, len(ub)), np.bincount(inv, minlength=len(ub)).astype(float)
    idx = np.random.default_rng(0).integers(0, len(ub), (nb, len(ub)))
    return np.percentile(s[idx].sum(1) / n[idx].sum(1), [2.5, 97.5])


def boat_tables(c1, fo, blk, groups):
    win = np.zeros((len(c1), 6))
    top2 = np.zeros((len(c1), 6))
    for k, (a, b, _) in enumerate(PERMS):
        win[:, a] += c1[:, k]
        top2[:, a] += c1[:, k]
        top2[:, b] += c1[:, k]
    top3 = mj.top3(c1)
    n = np.arange(len(c1))
    y1 = np.zeros((len(c1), 6))
    y1[n, fo[:, 0]] = 1
    y2 = y1.copy()
    y2[n, fo[:, 1]] = 1
    y3 = y2.copy()
    y3[n, fo[:, 2]] = 1
    B = np.repeat(blk[:, None], 6, 1)
    worst = {}
    for nm, p, y in (("1着", win, y1), ("2着内", top2, y2), ("3着内", top3, y3)):
        say(f"\n== 艇ごとの {nm}（予測の5分位の帯、群ごとの分位）")
        for gname, g in groups.items():
            pp, yy, bb = p[g], y[g], B[g]
            q = np.quantile(pp, [0.2, 0.4, 0.6, 0.8])
            band = np.searchsorted(q, pp, side="right")
            say(f"  {gname}（{g.sum():,}艇）: 全体 予測 {pp.mean() * 100:.1f}%・実際 {yy.mean() * 100:.1f}%")
            mx = 0.0
            for k in range(5):
                m = band == k
                lo, hi = boot_rate(yy[m], bb[m])
                diff = (pp[m].mean() - yy[m].mean()) * 100
                if m.sum() >= 100:
                    mx = max(mx, abs(diff))
                say(f"    帯{k + 1} n={m.sum():,}: 予測 {pp[m].mean() * 100:.1f}%・実際 {yy[m].mean() * 100:.1f}%［{lo * 100:.1f}, {hi * 100:.1f}］ 差 {diff:+.1f}pt"
                    + ("" if lo <= pp[m].mean() <= hi else "（幅の外）"))
            worst[(nm, gname)] = mx
    return worst


def tri_table(c1, fo, blk, rk):
    hit = np.zeros_like(c1, bool)
    win = np.array([[tuple(p) for p in PERMS].index(tuple(f)) for f in fo])
    hit[np.arange(len(c1)), win] = True
    has = rk[:, PERMS].any(2)  # (R,120) 新人を含む組
    B = np.repeat(blk[:, None], 120, 1)
    say("\n== 3連単の組（予測の確率の帯）")
    worst = {}
    for gname, g in (("新人を含む組", has), ("新人を含まない組", ~has)):
        p, y, bb = c1[g], hit[g], B[g]
        band = np.searchsorted(EDGES3, p, side="right")
        say(f"  {gname}（{g.sum():,}組・当たり {y.sum():,}）")
        mx = 0.0
        for k in range(6):
            m = band == k
            if not m.any():
                continue
            lo, hi = boot_rate(y[m].astype(float), bb[m])
            diff = (p[m].mean() - y[m].mean()) * 100
            if m.sum() >= 100:
                mx = max(mx, abs(diff))
            say(f"    {LABEL3[k]} 組 {m.sum():,}: 予測の和 {p[m].sum():.1f}・実際 {int(y[m].sum())}（比 {p[m].sum() / max(y[m].sum(), 1):.3f}）"
                f"  率 予測 {p[m].mean() * 100:.2f}%・実際 {y[m].mean() * 100:.2f}%［{lo * 100:.2f}, {hi * 100:.2f}］ 差 {diff:+.2f}pt")
        worst[gname] = mx
    return worst


def main():
    ids, c1, rid, dd, fo, blk = material()
    rk = (rid > RID_OVER) & (dd <= DAYS)
    rk_any = dd <= DAYS
    say(f"新人の艇（本番の定義）{rk.sum():,}・入るレース {rk.any(1).sum():,}｜参考: 登録番号を問わず730日以内 {rk_any.sum():,}")
    w = boat_tables(c1, fo, blk, {"新人（本番の定義）": rk, "新人でない艇": ~rk_any, "参考: 730日以内（登録番号を問わず）": rk_any})
    t = tri_table(c1, fo, blk, rk)
    say("\n== 判定（目安の線 3pt、件数100以上の帯）")
    for k, v in w.items():
        say(f"  {k[1]} {k[0]}: 最大の|差| {v:.1f}pt")
    for k, v in t.items():
        say(f"  3連単 {k}: 最大の|差| {v:.2f}pt")
    ok = all(v <= 3 for (nm, g), v in w.items() if g == "新人（本番の定義）") and t["新人を含む組"] <= 3
    say(f"  → 新人の艇の値: {'線の内（出してよい）' if ok else '線の外がある'}")


if __name__ == "__main__":
    main()

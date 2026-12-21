"""締切5分前の1番人気を、条件のときだけ買うと回収が上がるか（事前登録 private の fav-cond-prereg.md）。

  DRY=1 <venv>/bin/python scripts/analysis/stage1-condition-search/fav_cond.py   # 予行（選びの期を前後に割る）
  <venv>/bin/python scripts/analysis/stage1-condition-search/fav_cond.py         # 本番の1回
選び 2026-09-21〜10-31、測り 11-01〜12-05。人気は3連単の逆算（単勝は 1.0 が多いので使わない）。
"""
import json
import os
import sys

import numpy as np
import pandas as pd

sys.path.insert(0, os.path.dirname(__file__))
import zb2_eval as z  # noqa: E402
from register import LAMBDA  # noqa: E402
from train_eval import PERMS, trifecta_probs  # noqa: E402

OUT = os.path.expanduser("~/.config/ryujin/private/ai-prediction/stage1")
TRI = [tuple(int(b) + 1 for b in t) for t in PERMS]


def market(tf):
    """3連単の -5 のオッズ（120組）→ 組の確率と1着の確率"""
    o = np.array([tf.get(t, np.nan) for t in TRI], float)
    if not np.isfinite(o).all():
        return None, None
    pt = (1 / o) / (1 / o).sum()
    return pt, np.array([pt[PERMS[:, 0] == b].sum() for b in range(6)])


def build():
    res, od = z.load_results(), z.load_odds()
    pr = pd.read_pickle(f"{OUT}/preds-2025-12-03-2026-12-05.pkl").set_index("race_id")["p_full"]
    exh = {r["race_id"]: r for r in json.load(open(f"{z.D}/exh.json"))}
    rows = []
    for rid, r in res.items():
        if rid not in pr.index or rid not in od or -5 not in od[rid] or -60 not in od[rid]:
            continue
        pt, p1 = market(od[rid][-5]["tf"])
        pt60, p160 = market(od[rid][-60]["tf"])
        if pt is None or pt60 is None:
            continue
        if (p1 == p1.max()).sum() > 1 or (pt == pt.max()).sum() > 1:
            continue  # 1番人気が同値なら見送り
        fav, ftri = int(np.argmax(p1)), TRI[int(np.argmax(pt))]
        P = np.asarray(pr[rid]); T = trifecta_probs(P[None], *LAMBDA)[0]
        e = exh.get(rid)
        stb = None
        if e and len(e["bn"]) == 6:
            stv = [-1.0 if f == "F" else (1.0 if f == "L" else (None if s is None else float(s))) for s, f in zip(e["ex_st"], e["ex_fl"])]  # F は早すぎ＝最速、L は最遅
            if all(x is not None for x in stv):
                stb = z.rank_band(stv, fav)
        rows.append(dict(rid=rid, res=r, fav=fav + 1, ftri=ftri, pm=p1[fav], ratio=P[fav] / p1[fav],
                         agree=int(np.argmax(P)) == fav, tagree=TRI[int(np.argmax(T))] == ftri,
                         steam=p1[fav] - p160[fav], stb=stb))
    return sorted(rows, key=lambda x: x["rid"])


def fam_rules():
    conds = {
        "条件なし": lambda x: True,
        "モデルが同じ艇": lambda x: x["agree"], "モデルが別の艇": lambda x: not x["agree"],
        "モデルの確率が市場の1.1倍以上": lambda x: x["ratio"] >= 1.1, "モデルの確率が市場の0.9倍以下": lambda x: x["ratio"] <= 0.9,
        "人気が1号艇": lambda x: x["fav"] == 1, "人気が1号艇以外": lambda x: x["fav"] != 1,
        "市場の確率0.6以上": lambda x: x["pm"] >= 0.6, "市場の確率0.4〜0.6": lambda x: 0.4 <= x["pm"] < 0.6, "市場の確率0.4未満": lambda x: x["pm"] < 0.4,
        "60分前から人気が上がった（+0.05以上）": lambda x: x["steam"] >= 0.05, "60分前から人気が下がった（−0.05以下）": lambda x: x["steam"] <= -0.05,
        "人気の艇の展示ST最速": lambda x: x["stb"] == "1", "人気の艇の展示ST最遅": lambda x: x["stb"] == "6",
        "3連単: モデルの1番手の組と同じ": lambda x: x["tagree"],
    }
    fam = []
    for name, c in conds.items():
        if name.startswith("3連単"):
            fam.append((name, c, "tf"))
            continue
        fam.append((f"単勝 {name}", c, "win"))
        fam.append((f"3連単 {name}", c, "tf"))
    return fam


def measure(rows, cond, typ):
    ret, k, blk, hit = [], [], [], []
    for x in rows:
        if not cond(x):
            continue
        combo = (x["fav"],) if typ == "win" else x["ftri"]
        y = z.payout(x["res"], typ, combo)
        ret.append(y); k.append(1.0); blk.append(x["rid"][:13]); hit.append(y > 0)
    return np.array(ret, float), np.array(k), np.array(blk), np.mean(hit) if hit else np.nan


def main():
    dry = os.environ.get("DRY") == "1"
    mark = f"{z.D}/MEASURED-fav"
    if os.path.exists(mark):
        sys.exit("1番人気×条件は1回だけ。既に測った")
    rows = build()
    cut = "2026-11-01"
    sel, tst = [x for x in rows if x["rid"] < cut], [x for x in rows if cut <= x["rid"] < "2026-12-06"]
    if dry:
        h = sel[len(sel) // 2]["rid"][:10]
        sel, tst = [x for x in sel if x["rid"] < h], [x for x in sel if x["rid"] >= h]
    print(f"選び {len(sel)}R・測り {len(tst)}R")
    best = None
    for name, c, typ in fam_rules():
        r, k, b, hit = measure(sel, c, typ)
        if len(r) < 300:
            print(f"  選び {name}: 件数不足 {len(r)}"); continue
        roi, se = z.ratio_se(r, k, b)
        print(f"  選び {name}: 回収 {roi:.1f} SE {se:.1f} 的中 {hit * 100:.1f}%（{len(r)}R）")
        if best is None or roi - 2 * se > best[0]:
            best = (roi - 2 * se, name, c, typ)
    print(f"[選んだ] {best[1]}（回収 − 2SE が最大）")
    if not dry:
        open(mark, "w").write(best[1] + "\n")
    r, k, b, hit = measure(tst, best[2], best[3])
    out = z.judge(r, k, b, best[1])
    out["hit"] = hit
    for name, c, typ in fam_rules():  # 記述: 測りの期の全部の規則（判定に使わない）
        r2, k2, b2, h2 = measure(tst, c, typ)
        if len(r2):
            print(f"  [記述] 測り {name}: 回収 {r2.sum() / k2.sum():.1f} 的中 {h2 * 100:.1f}%（{len(r2)}R）")
    if not dry:
        json.dump(out, open(f"{z.D}/result-fav.json", "w"), ensure_ascii=False, indent=1, default=float)


if __name__ == "__main__":
    main()

"""M2 の的中率と回収率を全体と会場ごとに（本体の期 2025-12-03〜2026-12-05、記述。オーナー 12/9「会場ごとの得意不得意、的中率・回収率を見たい」）。

買い方は決め打ちの単純な物だけ（各100円、最適化はしない）:
- 単勝: M2 の1着の見込みの1位の艇
- 3連単: Henery–Stern（λ 0.6/0.5）の確率の上位1点・5点・10点
- 3連複: 3連単の確率を組に足した上位1点・3点
払戻は結果の払戻（race_facts の 単勝 pw・3連単 p3・3連複 p3f。当たりの組の分だけ）。返還の艇を含む組は賭け金を返す。同着のレースは外す
比べる相手: FULL の同じ買い方
幅は日×場の塊の bootstrap（1000回）。会場ごとは記述で、24 会場の多重の比べを見る線は置かない
入力: stage1/m2/more-preds-main.pkl（p_M＝M2、p_FULL）・main-2025-12-03-2026-12-05.json。出力: 標準出力と OUT_DIR/m2-roi.json
  OUT_DIR=.../stage1 <venv>/bin/python scripts/analysis/stage1-condition-search/m2_roi.py
"""
import itertools
import json
import os
import sys

import numpy as np
import pandas as pd

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from hitrate import boot  # noqa: E402
from register import LAMBDA  # noqa: E402
from train_eval import PERMS, race_matrix, trifecta_probs  # noqa: E402

OUT_DIR = os.environ.get("OUT_DIR", os.path.expanduser("~/.config/ryujin/private/ai-prediction/stage1"))
TRIOS = list(itertools.combinations(range(6), 3))
TRIO_OF = np.array([TRIOS.index(tuple(sorted(p))) for p in PERMS])
VENUES = {1: "桐生", 2: "戸田", 3: "江戸川", 4: "平和島", 5: "多摩川", 6: "浜名湖", 7: "蒲郡", 8: "常滑", 9: "津", 10: "三国", 11: "びわこ", 12: "住之江",
          13: "尼崎", 14: "鳴門", 15: "丸亀", 16: "児島", 17: "宮島", 18: "徳山", 19: "下関", 20: "若松", 21: "芦屋", 22: "福岡", 23: "唐津", 24: "大村"}


def bets(P, fo, refund, pw, p3, p3f):
    """レースごとの (賭け金, 払戻, 当たり) を買い方ごとに"""
    n = len(P)
    T = trifecta_probs(P, *LAMBDA)
    Tr = np.zeros((n, len(TRIOS)))
    np.add.at(Tr, (np.repeat(np.arange(n), len(PERMS)), np.tile(TRIO_OF, n)), T.ravel())
    win = np.array([PERMS.tolist().index(list(np.array(f[:3]) - 1)) for f in fo])
    wtrio = TRIO_OF[win]
    out = {}
    top = P.argmax(1)
    ref_top = np.array([top[i] + 1 in refund[i] for i in range(n)])
    hit = np.array([fo[i][0] == top[i] + 1 for i in range(n)]) & ~ref_top
    out["単勝1点"] = (np.full(n, 100.0), np.where(ref_top, 100, np.where(hit, pw, 0)), hit)

    def multi(prob, combos_boats, winner, pay, k, name):
        order = np.argsort(-prob, 1)[:, :k]
        st, py, ht = np.full(n, 100.0 * k), np.zeros(n), np.zeros(n, bool)
        for i in range(n):
            for c in order[i]:
                if any(b + 1 in refund[i] for b in combos_boats[c]):
                    py[i] += 100
                elif c == winner[i]:
                    py[i] += pay[i]
                    ht[i] = True
        out[name] = (st, py, ht)
    for k in (1, 5, 10):
        multi(T, PERMS, win, p3, k, f"3連単{k}点")
    for k in (1, 3):
        multi(Tr, TRIOS, wtrio, p3f, k, f"3連複{k}点")
    return out


def summarize(res, blocks, mask):
    o = {}
    for name, (st, py, ht) in res.items():
        s, p, h, b = st[mask], py[mask], ht[mask], blocks[mask]
        lo, hi = boot(lambda i: p[i].sum() / s[i].sum(), b)
        o[name] = dict(races=int(mask.sum()), hit=float(h.mean()), roi=float(p.sum() / s.sum()), roi_ci=[float(lo), float(hi)])
    return o


def main():
    t = pd.read_pickle(f"{OUT_DIR}/m2/more-preds-main.pkl")
    races = pd.DataFrame(json.load(open(f"{OUT_DIR}/main-2025-12-03-2026-12-05.json"))).set_index("race_id")
    ids = t.pivot(index="race_id", columns="boat", values="p_M").index
    races = races.reindex(ids)
    ok = races["fo"].map(lambda f: isinstance(f, list) and len(f) >= 3 and all(x is not None for x in f[:3])).to_numpy()
    ok = ok.copy()
    ok &= ~races["dh"].fillna(False).astype(bool).to_numpy() & races["pw"].notna().to_numpy() & races["p3"].notna().to_numpy() & races["p3f"].notna().to_numpy()
    r = races[ok]
    refund = r["rf"].map(lambda x: set(x or [])).to_numpy()
    blocks = (r["d"].astype(str) + "_" + r["v"].astype(str)).to_numpy()
    out = {"races": int(ok.sum())}
    for col, lab in (("p_M", "M2"), ("p_FULL", "FULL")):
        P = race_matrix(t, col)[ok]
        res = bets(P, r["fo"].tolist(), refund, r["pw"].to_numpy(float), r["p3"].to_numpy(float), r["p3f"].to_numpy(float))
        allm = np.ones(len(r), bool)
        out[lab] = {"全体": summarize(res, blocks, allm)}
        print(f"\n== {lab} 全体 {len(r)}R")
        for k, v in out[lab]["全体"].items():
            print(f"  {k}: 的中 {v['hit']:.1%}・回収 {v['roi']:.1%}［{v['roi_ci'][0]:.1%}, {v['roi_ci'][1]:.1%}］")
        if lab == "M2":
            out[lab]["会場"] = {}
            print("  会場ごと（単勝1点の的中・回収｜3連単5点の的中・回収｜3連複1点の的中・回収）")
            for v in sorted(r["v"].unique()):
                m = (r["v"] == v).to_numpy()
                s = summarize(res, blocks, m)
                out[lab]["会場"][VENUES[int(v)]] = s
                print(f"  {VENUES[int(v)]:　<4} {m.sum():>5}R  単勝 {s['単勝1点']['hit']:.1%}・{s['単勝1点']['roi']:.1%}"
                      f"｜3連単5点 {s['3連単5点']['hit']:.1%}・{s['3連単5点']['roi']:.1%}［{s['3連単5点']['roi_ci'][0]:.0%}, {s['3連単5点']['roi_ci'][1]:.0%}］"
                      f"｜3連複1点 {s['3連複1点']['hit']:.1%}・{s['3連複1点']['roi']:.1%}")
    json.dump(out, open(f"{OUT_DIR}/m2-roi.json", "w"), ensure_ascii=False, indent=1)


if __name__ == "__main__":
    main()

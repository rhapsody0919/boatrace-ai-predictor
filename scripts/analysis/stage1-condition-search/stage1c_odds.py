"""段1c の (iii): 9/21〜の締切5分前のオッズ（t5）の上位 N 点を人気の型に、外し方を当てたときの差・人気順の帯の回収・同じオッズの帯の中の形の差を記述で見る（判定に使わない）。
  <venv>/bin/python scripts/analysis/stage1-condition-search/stage1c_odds.py
入力: odds-…json・main-…json（2025-12 以降の確定の払戻と返還 rf）・preds-2026-….pkl・RES_DIR/select.json・gate の結果は読まない
出力: RES_DIR/odds_desc.json
"""
import json
import os
import sys

import numpy as np
import pandas as pd

sys.path.insert(0, os.path.dirname(__file__))
from stage1c_common import *  # noqa: E402,F401,F403
from stage1b_common import cluster_se  # noqa: E402
from stage1c_gate import LOOKUP  # noqa: E402

BANDS = [(1, 5), (6, 10), (11, 20), (21, 40), (41, 80), (81, 120)]
OBANDS = [(0, 10), (10, 20), (20, 50), (50, 100), (100, 200), (200, 1e9)]
CLS = {"B2": 1, "B1": 2, "A2": 3, "A1": 4}


def load():
    od = {x["race_id"]: x for x in json.load(open(f"{OUT_DIR}/odds-2026-09-16-2026-12-05.json")) if len(x["t5"]) == 120}
    main = {x["race_id"]: x for x in json.load(open(f"{OUT_DIR}/main-2025-12-03-2026-12-05.json")) if x["race_id"] in od}
    P = pd.read_pickle(f"{OUT_DIR}/preds-2026-09-16-2026-12-05.pkl").set_index("race_id")
    ids = [i for i in od if i in main and main[i]["p3"] is not None and main[i]["c3"] and not main[i]["dh"] and i in P.index and all(v is not None for v in main[i]["nwr"]) and all(v is not None for v in main[i]["m2"])]
    R = len(ids)
    O = np.array([[od[i]["t5"][f"{a}-{b}-{c}"] for a, b, c in PERMS] for i in ids], float)
    rows = [main[i] for i in ids]
    T = pd.DataFrame({"race_id": ids, "d": [r["d"] for r in rows], "v": [r["v"] for r in rows], "p3": [float(r["p3"]) for r in rows],
                      "hit": [PERM_IDX[tuple(map(int, r["c3"].split("-")))] for r in rows], "fg": [r["fg"] for r in rows]})
    T["block"] = pd.factorize(T["d"] + "-" + T["v"].astype(str))[0]
    nwr = np.array([r["nwr"] for r in rows], float)
    m2 = np.array([r["m2"] for r in rows], float)
    T["clsn1"] = [CLS[r["cls"][0]] for r in rows]
    T["outm"] = m2[:, 3:].max(1)
    T["nwr_in_minus_out"] = nwr[:, :3].mean(1) - nwr[:, 3:].mean(1)
    pm = np.stack(P["p_full"].reindex(ids).to_numpy())
    p1 = (pm / pm.sum(1, keepdims=True))[:, 0]
    rf = np.zeros(R, int)
    for k, r in enumerate(rows):
        rf[k] = sum(1 << (b - 1) for b in (r["rf"] or []))
    return T, O, p1, LOOKUP[rf]


def axes(T, p1, cuts):
    q = lambda x, c: np.where(np.isnan(x), -1, np.digitize(x, c))
    return {
        "1号艇の級": (T["clsn1"].to_numpy() - 1, ["B2", "B1", "A2", "A1"]),
        "外最大モーター2連": (q(T["outm"].to_numpy(), cuts["outm"]), ["Q1低", "Q2", "Q3", "Q4高"]),
        "内外勝率差": (q(T["nwr_in_minus_out"].to_numpy(), cuts["inmo"]), ["Q1外強", "Q2", "Q3", "Q4内強"]),
        "女子戦": (T["fg"].map({"male": 0, "mixed": 1, "female": 2}).fillna(-1).astype(int).to_numpy(), ["男子", "混合", "女子"]),
        "モデル1号艇確率": (q(p1, cuts["p1"]), ["Q1低", "Q2", "Q3", "Q4高"]),
    }


def main():
    S = json.load(open(f"{RES_DIR}/select.json"))
    T, O, p1, RM = load()
    R = len(T)
    bl = Blocks(T["block"].to_numpy())
    top = np.argsort(O, axis=1)[:, :20].astype(np.int16)  # 人気順（オッズの小さい順）
    h, p3 = T["hit"].to_numpy(), T["p3"].to_numpy()
    AX = axes(T, p1, S["cuts"])
    out = {"races": R, "period": [T["d"].min(), T["d"].max()], "rules": {}, "pop_bands": [], "odds_band_shape": [], "uncond": []}
    # 人気順の帯ごとの回収（全組100円）
    rank = np.argsort(np.argsort(O, axis=1), axis=1) + 1
    hit_rank = rank[np.arange(R), h]
    for lo, hi in BANDS:
        ret = np.where((hit_rank >= lo) & (hit_rank <= hi), p3, 0.0)
        k = np.full(R, hi - lo + 1.0)
        roi, se, n = cluster_se(ret, hi - lo + 1, T["block"].to_numpy())
        out["pop_bands"].append({"rank": f"{lo}-{hi}", "roi": float(roi), "se": float(se), "hit_rate": float((ret > 0).mean() * 100), "races": n})
    # 同じオッズの帯の中の形の差（1組100円。組ごとの行）
    n56 = np.array([sum(b in (5, 6) for b in p) for p in PERMS])
    hitmat = np.zeros((R, 120), bool)
    hitmat[np.arange(R), h] = True
    blk = T["block"].to_numpy()
    for lo, hi in OBANDS:
        inb = (O >= lo) & (O < hi)
        for gname, groups in (("56の数", {"0": n56 == 0, "1": n56 == 1, "2": n56 == 2}), ("1着の艇", {str(k): np.array([p[0] == k for p in PERMS]) for k in range(1, 7)})):
            for gk, gm in groups.items():
                sel = inb & gm[None, :]
                cnt = sel.sum(1).astype(float)
                ret = (sel & hitmat).sum(1) * p3
                if cnt.sum() < 200:
                    continue
                ub, inv = np.unique(blk, return_inverse=True)
                v, s_ = np.bincount(inv, ret, len(ub)), np.bincount(inv, cnt, len(ub))
                r_ = v.sum() / s_.sum()
                se_ = np.sqrt(((v - r_ * s_) ** 2).sum()) / s_.sum()
                out["odds_band_shape"].append({"odds": f"{lo}-{hi if hi < 1e8 else ''}", "axis": gname, "level": gk, "tickets": int(cnt.sum()), "roi": float(r_), "se": float(se_), "mean_odds_pay": float(np.mean(O[sel] * 100))})
    # 型（オッズ上位 N）への外し方
    rules = S["chosen"] if S["chosen"] else S["reference_top5"]
    out["rules_kind"] = "選んだ物" if S["chosen"] else "BH不通過の参考（J>0 の上位5本）"
    for N in NS:
        tn = f"M{N}"
        for s in list(SHAPES):
            A, B, Ks, Kns = type_shape_arrays(T, top, tn, s)
            base = np.ones(R, bool)
            Ar, Br, _, _ = type_shape_arrays(T, top, tn, s, refund_mask=RM)
            d, se = diff_stat(bl, base, B, Kns, A + B, Ks + Kns)
            bt = boot_diff(bl, base, B, Kns, A + B, Ks + Kns)
            dr = Br.sum() / max(Kns.sum(), 1) - (Ar + Br).sum() / max((Ks + Kns).sum(), 1)
            out["uncond"].append({"N": N, "shape": s, "R_F": float((A + B).sum() / (Ks + Kns).sum()), "R_Fpp": float(B.sum() / max(Kns.sum(), 1)), "diff": float(d), "se": float(se), "lo": float(bt[1]), "hi": float(bt[2]), "diff_refund": float(dr), "share_ticket_dropped": float(Ks.sum() / (Ks + Kns).sum())})
        for r in rules:
            codes, labs = AX[r["axis"]]
            m = codes == labs.index(r["level"])
            A, B, Ks, Kns = type_shape_arrays(T, top, tn, r["s"])
            base = np.ones(R, bool)
            P, F2, F3, F0 = cell_parts(A, B, Ks, Kns, m, base)
            key = f"{r['axis']}={r['level']} × {r['s']}（選びの型 {r['t']}）"
            row = {"N": N, "cell_races": int(m.sum())}
            for nm, (x, y) in (("F′−F″ (I)", (P, F2)), ("F′−F″ vs 無作為 (J)", (P, F3)), ("F′−F", (P, F0))):
                d, se = diff_stat(bl, base, *x, *y)
                bt = boot_diff(bl, base, *x, *y)
                row[nm] = {"diff": float(d), "se": float(se), "lo196": float(bt[1]), "hi196": float(bt[2])}
            row["roi_in_cell_F"] = float((A + B)[m].sum() / max((Ks + Kns)[m].sum(), 1))
            row["roi_in_cell_shape"] = float(A[m].sum() / max(Ks[m].sum(), 1)) if Ks[m].sum() > 0 else None
            row["roi_in_cell_nonshape"] = float(B[m].sum() / max(Kns[m].sum(), 1)) if Kns[m].sum() > 0 else None
            out["rules"].setdefault(key, []).append(row)
    json.dump(out, open(f"{RES_DIR}/odds_desc.json", "w"), ensure_ascii=False, indent=1, default=float)
    print("races", R, out["rules_kind"])
    print("人気順の帯", [(b["rank"], round(b["roi"], 1), round(b["se"], 1)) for b in out["pop_bands"]])


if __name__ == "__main__":
    main()

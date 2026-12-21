"""段1b の 2023 の関門。選びの段（stage1b_a/b/c_select）が終わり、選んだ物を計画へ書き足した後に1回だけ走らせる。
  <venv>/bin/python scripts/analysis/stage1-condition-search/stage1b_gate.py list   # 送る候補の一覧（2023 を読まない）
  <venv>/bin/python scripts/analysis/stage1-condition-search/stage1b_gate.py run    # 2023 を測る（1回）
出力: RES_DIR/gate_2023.json・c_calibration_all.csv
"""
import json
import os
import pickle
import sys

import numpy as np
import pandas as pd

sys.path.insert(0, os.path.dirname(__file__))
from stage1b_a import cell_table  # noqa: E402,F401
from stage1b_c_eval import MODELS, SCOPES, buy, load_year  # noqa: E402
from stage1b_common import RES_DIR, build_bets, gate, half_width, load_table, make_summaries, ratio_se, summarize, tree_features, PAIR_KEYS  # noqa: E402


def candidates():
    a = json.load(open(f"{RES_DIR}/a_select.json"))
    b = json.load(open(f"{RES_DIR}/b_select.json"))
    c = json.load(open(f"{RES_DIR}/c_select.json"))
    cand = []
    for r in a["candidates"]:
        cand.append(("A", r))
    for r in a["top15_by_shrunk_any"][:5]:
        cand.append(("A参考", r))  # 適格の候補が無いときの参考（関門は通らない見込み）
    final = pickle.load(open(f"{RES_DIR}/b_final.pkl", "rb"))
    for bet, v in b.items():
        if bet.startswith("_") or v["best"] is None or bet not in final or not final[bet]["good"]:
            continue
        cand.append(("B", {"bet": bet, **{k: v["best"][k] for k in ("depth", "thr", "n", "roi", "se", "hw", "by_year", "final_leaves")}}))
    for r in c["candidates"]:
        cand.append(("C", r))
    return cand


def cell_mask(T, S, summary, level):
    keys = summary.split(" × ")
    m = np.ones(len(T), bool)
    for key in keys:
        codes, labels = S[key]
        part = level.split("|") if len(keys) == 2 else [level]
        m &= codes == labels.index(part[keys.index(key)])
    return m


def main(stage):
    cand = candidates()
    if stage == "list":
        for kind, r in cand:
            print(kind, json.dumps({k: v for k, v in r.items() if k != "rules"}, ensure_ascii=False, default=float))
        return
    T = load_table(sel_only=False)
    year, block = T["year"].to_numpy(), T["block"].to_numpy()
    bets = build_bets(T)
    is23 = year == 2023
    a_cuts = json.load(open(f"{RES_DIR}/a_select.json"))["cuts"]
    S, _ = make_summaries(T, a_cuts)
    final = pickle.load(open(f"{RES_DIR}/b_final.pkl", "rb"))
    X = tree_features(T)
    out = []
    # C の予測
    Cdata = {y: load_year(T, y) for y in (2020, 2021, 2022, 2023)}
    for kind, r in cand:
        if kind in ("A", "A参考"):
            ret, k, valid = bets[r["bet"]]
            m = cell_mask(T, S, r["summary"], r["level"]) & valid
            sel_m, te_m = m & ~is23, m & is23
            sel = summarize(ret[sel_m], np.full(sel_m.sum(), k, float), block[sel_m], year[sel_m], with_boot=False)
            te = summarize(ret[te_m], np.full(te_m.sum(), k, float), block[te_m], year[te_m])
            hw = r["hw"]
            name = f"{r['summary']} / {r['level']} / {r['bet']}"
        elif kind == "B":
            ret, k, valid = bets[r["bet"]]
            f = final[r["bet"]]
            leaf = f["tree"].apply(X)
            m = np.isin(leaf, f["good"]) & valid
            te_m = m & is23
            sel = {"by_year": {int(y): (v, 0) for y, v in r["by_year"].items()}, "roi": r["roi"], "n": r["n"]}  # 持ち越し（honest）の年ごと
            te = summarize(ret[te_m], np.full(te_m.sum(), k, float), block[te_m], year[te_m])
            hw = r["hw"]
            name = f"B木 {r['bet']} 深さ{r['depth']} 閾値{r['thr']} 葉{r['final_leaves']}"
        else:
            def region(y):
                rows, ev, pay, valid = Cdata[y]
                b = buy(ev[r["model"]], valid, r["scope"], r["t"])
                kk, rt = b.sum(1).astype(float), (pay * b).sum(1)
                has = kk > 0
                return rt[has], kk[has], block[rows][has], year[rows][has]
            parts = [region(y) for y in (2020, 2021, 2022)]
            rt, kk, bl, yr = [np.concatenate(x) for x in zip(*parts)]
            sel = summarize(rt, kk, bl, yr, with_boot=False)
            rt, kk, bl, yr = region(2023)
            te = summarize(rt, kk, bl, yr)
            hw = r["hw"]
            name = f"C {r['model']} / {r['scope']} / 期待値≥{r['t']}"
        g = gate(sel, te, hw)
        out.append({"method": kind, "name": name, "sel_by_year": sel["by_year"], "sel_roi": sel.get("roi"), "test": te, "hw": hw, **g})
        print(kind, name, "2023:", {k: (round(v, 1) if isinstance(v, float) else v) for k, v in te.items() if k != "by_year"}, g["pass"], g["checks"], flush=True)
    json.dump(out, open(f"{RES_DIR}/gate_2023.json", "w"), ensure_ascii=False, indent=1, default=float)
    # C の較正（年ごと、2023 を含む）
    BANDS = [0, 50, 70, 90, 100, 110, 130, 160, 200, 300, 1e9]
    cal = []
    for y, (rows, ev, pay, valid) in Cdata.items():
        for m in MODELS:
            for sc, smask in SCOPES.items():
                sel = valid & smask[None]
                e, p = ev[m][sel], pay[sel]
                rb = np.broadcast_to(block[rows][:, None], sel.shape)[sel]
                for lo, hi in zip(BANDS[:-1], BANDS[1:]):
                    mk = (e >= lo) & (e < hi)
                    if mk.sum():
                        roi, se = ratio_se(p[mk], np.ones(mk.sum()), rb[mk])
                        cal.append((y, m, sc, f"{lo}-{hi:.0f}" if hi < 1e8 else f"{lo}+", int(mk.sum()), e[mk].mean(), roi, se))
    pd.DataFrame(cal, columns=["year", "model", "scope", "band", "n_rows", "pred_mean", "actual_roi", "se"]).round(2).to_csv(f"{RES_DIR}/c_calibration_all.csv", index=False)


if __name__ == "__main__":
    main(sys.argv[1])

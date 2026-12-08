"""段1c の選び（2023 を読まない）: 家族の全セルの交互作用 I・対照 J、1年ずつ抜く BH、最大5本。
  <venv>/bin/python scripts/analysis/stage1-condition-search/stage1c_select.py
出力: RES_DIR/select_cells.csv・select.json・uncond_sel.csv・desc_cells.csv
"""
import json
import os
import sys

import numpy as np
import pandas as pd
from scipy.stats import norm

sys.path.insert(0, os.path.dirname(__file__))
from stage1c_common import *  # noqa: E402,F401,F403

MIN_RACES, MIN_SHAPE = 3000, 1000
YEARS = [2019, 2020, 2021, 2022]


def main():
    T = load_race_table(True)
    assert T["d"].max() < SEL_END
    top, p1 = model_top(T)
    cuts = make_cuts(T, p1)
    json.dump(cuts, open(f"{RES_DIR}/cuts.json", "w"))
    AX = make_axes(T, p1, cuts)
    year, bl = T["year"].to_numpy(), Blocks(T["block"].to_numpy())
    has_model = top[:, 0] >= 0
    rows, uncond, desc_rows = [], [], []
    for t, s in FAMILY_TS + DESC_TS:
        Aa, Bb, Ks, Kns = type_shape_arrays(T, top, t, s)
        is_m = t in MODEL_TYPES
        in_family = (t, s) in FAMILY_TS
        # 条件なしの外し（F″ − F）
        for yy in ["all"] + YEARS:
            base = (np.isin(year, YEARS) if yy == "all" else year == yy) & (has_model if is_m else True)
            d, se = diff_stat(bl, base, B_ := Bb, Kns, Aa + Bb, Ks + Kns)
            uncond.append((t, s, yy, int(base.sum()), d, se, Bb[base].sum() / max(Kns[base].sum(), 1), (Aa + Bb)[base].sum() / max((Ks + Kns)[base].sum(), 1)))
        axes = (GATE_AXES if in_family else []) + (DESC_AXES if in_family else [])
        for ax in axes:
            codes, labs = AX[ax]
            model_ax = ax == "モデル1号艇確率"
            ys = [2020, 2021, 2022] if (is_m or model_ax) else YEARS
            base0 = np.isin(year, ys) & ((has_model & (codes >= 0)) if (is_m or model_ax) else True)
            for li, lab in enumerate(labs):
                m = (codes == li) & base0
                n_cell, n_shape = int(m.sum()), int((m & (Ks > 0)).sum())
                if n_cell < 1 or n_cell < 30:
                    continue
                row = dict(t=t, s=s, axis=ax, level=lab, years=",".join(map(str, ys)), n_cell=n_cell, n_shape=n_shape,
                           tested=bool(n_cell >= MIN_RACES and n_shape >= MIN_SHAPE), gate_axis=ax in GATE_AXES)
                P, F2, F3, F0 = cell_parts(Aa, Bb, Ks, Kns, m, base0)
                row["I"], row["seI"] = diff_stat(bl, base0, *P, *F2)
                row["J"], row["seJ"] = diff_stat(bl, base0, *P, *F3)
                row["dF"], row["seF"] = diff_stat(bl, base0, *P, *F0)  # F′ − F（参考）
                row["R_F"] = F0[0][base0].sum() / max(F0[1][base0].sum(), 1)
                if ax in GATE_AXES:
                    for y in ys:  # 1年ずつ抜く
                        tr, ho = base0 & (year != y), base0 & (year == y)
                        Pt, F2t, _, _ = cell_parts(Aa, Bb, Ks, Kns, m, tr)
                        row[f"I_tr_{y}"], row[f"se_tr_{y}"] = diff_stat(bl, tr, *Pt, *F2t)
                        Ph, F2h, _, _ = cell_parts(Aa, Bb, Ks, Kns, m, ho)
                        row[f"I_ho_{y}"], _ = diff_stat(bl, ho, *Ph, *F2h)
                    rows.append(row)
                else:
                    desc_rows.append(row)
        print(t, s, "done", flush=True)
    C = pd.DataFrame(rows)
    C["z"] = C["I"] / C["seI"]
    C["p"] = 1 - norm.cdf(C["z"])
    C.loc[~C["tested"], "p"] = np.nan
    C["bh_all"] = bh(C["p"].to_numpy(), 0.10)
    nsel = np.zeros(len(C), int)
    nfold = np.zeros(len(C), int)
    ho_sum = np.zeros(len(C))
    for y in YEARS:
        part = C[f"I_tr_{y}"].notna() & C["tested"]
        z = (C[f"I_tr_{y}"] / C[f"se_tr_{y}"]).where(part)
        p = 1 - norm.cdf(z)
        sel = bh(np.asarray(p, float), 0.10)
        C[f"sel_{y}"] = sel
        nsel += sel
        nfold += C[f"I_ho_{y}"].notna().to_numpy() & C["tested"].to_numpy()
        ho_sum += np.where(sel, C[f"I_ho_{y}"].fillna(0), 0.0)
    C["n_sel_folds"], C["n_folds"], C["ho_sum"] = nsel, nfold, ho_sum
    C["stable"] = C["bh_all"] & (C["n_sel_folds"] >= C["n_folds"] - 1) & (C["J"] > 0) & (C["ho_sum"] > 0)
    C.to_csv(f"{RES_DIR}/select_cells.csv", index=False)
    pd.DataFrame(desc_rows).assign(z=lambda d: d["I"] / d["seI"]).to_csv(f"{RES_DIR}/desc_cells.csv", index=False)
    pd.DataFrame(uncond, columns=["type", "shape", "years", "n", "F2_minus_F", "se", "R_F2", "R_F"]).to_csv(f"{RES_DIR}/uncond_sel.csv", index=False)

    def pick(df, k=5):
        out, seen = [], set()
        for _, r in df.sort_values("z", ascending=False).iterrows():
            if r["axis"] == "女子戦" and r["level"] == "女子" and r["t"] == "F1" and r["s"] == "56含む":
                continue  # 審査で見た物は関門に送らない
            key = (r["axis"], r["level"], r["s"])
            if key in seen:
                continue
            seen.add(key)
            out.append({c: (r[c].item() if hasattr(r[c], "item") else r[c]) for c in ("t", "s", "axis", "level", "n_cell", "I", "seI", "z", "J", "ho_sum", "n_sel_folds", "n_folds", "years")})
            if len(out) >= k:
                break
        return out

    chosen = pick(C[C["stable"]])
    ref = pick(C[C["tested"] & (C["J"] > 0)])
    n_tested = int(C["tested"].sum())
    res = dict(n_cells=int(len(C)), n_tested=n_tested, n_bh_all=int(C["bh_all"].sum()), n_stable=int(C["stable"].sum()), chosen=chosen, reference_top5=ref, cuts=cuts)
    json.dump(res, open(f"{RES_DIR}/select.json", "w"), ensure_ascii=False, indent=1, default=float)
    print(json.dumps({k: v for k, v in res.items() if k != "cuts"}, ensure_ascii=False, indent=1, default=float))


if __name__ == "__main__":
    main()

"""段1b 手法 C の選びの段。2020〜2022 の予測だけを読む（2023 の予測は読まない）。
買い方＝「期待値≥t の組を全部買う」。モデル（2つ）×券種の範囲（4）×t（11）= 88 設定から、2020〜2022 の回収の下限（点−1.96SE）の高い3つを選ぶ。
  <venv>/bin/python scripts/analysis/stage1-condition-search/stage1b_c_select.py
出力: RES_DIR/c_select.json・c_calibration_2020_2022.csv（期待値の帯 → 実際の回収）
"""
import json
import os
import sys

import numpy as np
import pandas as pd

sys.path.insert(0, os.path.dirname(__file__))
from stage1b_c_eval import MODELS, SCOPES, THRS, buy, load_year  # noqa: E402
from stage1b_common import RES_DIR, half_width, load_table, ratio_se, summarize  # noqa: E402

YEARS = [2020, 2021, 2022]
BANDS = [0, 50, 70, 90, 100, 110, 130, 160, 200, 300, 1e9]


def main():
    T = load_table(sel_only=True)
    parts = [load_year(T, y) for y in YEARS]
    rows = np.concatenate([p[0] for p in parts])
    ev = {m: np.concatenate([p[1][m] for p in parts]) for m in MODELS}
    pay = np.concatenate([p[2] for p in parts])
    valid = np.concatenate([p[3] for p in parts])
    block, year = T["block"].to_numpy()[rows], T["year"].to_numpy()[rows]
    NR = len(rows)
    # 較正の図
    cal = []
    for m in MODELS:
        for sc, smask in SCOPES.items():
            sel = valid & smask[None]
            e = ev[m][sel]
            p = pay[sel]
            rb = np.broadcast_to(block[:, None], sel.shape)[sel]
            for lo, hi in zip(BANDS[:-1], BANDS[1:]):
                mk = (e >= lo) & (e < hi)
                if mk.sum() == 0:
                    continue
                roi, se = ratio_se(p[mk], np.ones(mk.sum()), rb[mk])
                cal.append((m, sc, f"{lo}-{hi:.0f}" if hi < 1e8 else f"{lo}+", int(mk.sum()), e[mk].mean(), roi, se))
    pd.DataFrame(cal, columns=["model", "scope", "band", "n_rows", "pred_mean", "actual_roi", "se"]).round(2).to_csv(f"{RES_DIR}/c_calibration_2020_2022.csv", index=False)
    # 設定
    res = []
    for m in MODELS:
        for sc in SCOPES:
            for t in THRS:
                b = buy(ev[m], valid, sc, t)
                kk = b.sum(1).astype(float)
                ret = (pay * b).sum(1)
                has = kk > 0
                if has.sum() < 100:
                    continue
                roi, se = ratio_se(ret[has], kk[has], block[has])
                hw, nconf = half_width(se, int(has.sum()), NR)
                res.append(dict(model=m, scope=sc, t=t, races=int(has.sum()), rows=int(kk.sum()), roi=roi, se=se, lo=roi - 1.96 * se, hw=hw))
    R = pd.DataFrame(res)
    R.round(2).to_csv(f"{RES_DIR}/c_settings_2020_2022.csv", index=False)
    top = R.sort_values("lo", ascending=False).head(3)
    out = []
    for r in top.itertuples():
        b = buy(ev[r.model], valid, r.scope, r.t)
        kk, ret = b.sum(1).astype(float), (pay * b).sum(1)
        has = kk > 0
        s = summarize(ret[has], kk[has], block[has], year[has], with_boot=False)
        out.append(dict(model=r.model, scope=r.scope, t=r.t, races=r.races, rows=r.rows, roi=round(r.roi, 2), se=round(r.se, 2), lo=round(r.lo, 2), hw=round(r.hw, 2),
                        by_year=s["by_year"], roi_ex1pct=round(s["roi_ex1pct"], 1)))
    best_by_model = {m: R[R.model == m].sort_values("lo", ascending=False).head(1).round(2).to_dict("records") for m in MODELS}
    json.dump({"n_settings": len(R), "candidates": out, "best_by_model": best_by_model, "n_roi_ge100": int((R.roi >= 100).sum()),
               "n_eligible": int(((R.roi >= 100) & (R.hw <= 8)).sum())}, open(f"{RES_DIR}/c_select.json", "w"), ensure_ascii=False, indent=1, default=float)
    print(R.sort_values("lo", ascending=False).head(15).round(2).to_string())
    print(json.dumps(out, ensure_ascii=False, indent=1, default=float))


if __name__ == "__main__":
    main()

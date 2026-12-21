"""芽A（段1b 手法 C、二値×払戻、単勝、期待値≥110）を確認の期（2024-01-01〜2025-12-02）で1回だけ測る。

事前登録（private の seedA-confirm-prereg.md）で規則・判定を固定した後にだけ回す。予測は stage1b_c_train.py の 2024・2025（伸ばす窓）。
  ROI_TABLE=roi_table_confirm.pkl RES_DIR=<dir> <venv>/bin/python scripts/analysis/stage1-condition-search/seedA_confirm.py
"""
import hashlib
import json
import os
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(__file__))
from stage1b_c_eval import buy, load_year  # noqa: E402
from stage1b_common import RES_DIR, block_boot, load_table, ratio_se, summarize  # noqa: E402

YEARS = [2024, 2025]
MODEL, SCOPE, T_MAIN = "二値×払戻", "単勝", 110
T_DESC = [100, 120]


def measure(T, parts, t):
    r_all, k_all, b_all, y_all = [], [], [], []
    for rows, ev, pay, valid in parts:
        b = buy(ev[MODEL], valid, SCOPE, t)
        k = b.sum(1).astype(float)
        r = (pay * b).sum(1)
        h = k > 0
        r_all.append(r[h]); k_all.append(k[h])
        b_all.append(T["block"].to_numpy()[rows][h]); y_all.append(T["year"].to_numpy()[rows][h])
    r, k, blk, yr = map(np.concatenate, (r_all, k_all, b_all, y_all))
    roi, se = ratio_se(r, k, blk)
    s = summarize(r, k, blk, yr, with_boot=False)
    s.update(roi=roi, se=se, bets=int(k.sum()))
    return s, (r, k, blk)


def main():
    mark = f"{RES_DIR}/MEASURED"
    if os.path.exists(mark):
        sys.exit("確認の期は1回だけ。既に測った（MEASURED がある）")
    open(mark, "w").write("measured\n")
    T = load_table(sel_only=False)
    assert T["d"].max() < np.datetime64("2025-12-03")
    parts = [load_year(T, y) for y in YEARS]
    main_s, (r, k, blk) = measure(T, parts, T_MAIN)
    p, lo, hi, lo3, hi3 = block_boot(r, k, blk, n=10000)
    main_s.update(boot_lo196=lo, boot_hi196=hi, boot_lo294=lo3, boot_hi294=hi3)
    roi, se = main_s["roi"], main_s["se"]
    # 手順書の判定: 正規の下限と塊 bootstrap の下限（z=2.94）が両方 100 超で再現。記録は R≥100（下限≥90 も見る）
    verdict = "再現" if (roi - 2.94 * se > 100 and lo3 > 100) else ("記録" if (roi >= 100 and roi - 2.94 * se >= 90) else "打ち切り")
    tag = "大穴に依る" if main_s["roi_ex1pct"] < 100 else ""
    shas = {y: hashlib.sha256(open(f"{RES_DIR}/c_pred_{y}.npz", "rb").read()).hexdigest() for y in YEARS}
    out = {"rule": f"{MODEL} / {SCOPE} / 期待値≥{T_MAIN}", "verdict": verdict, "tag": tag, "main": main_s,
           "desc": {t: measure(T, parts, t)[0] for t in T_DESC}, "pred_sha256": shas, "n_races_period": int(sum(len(p[0]) for p in parts))}
    json.dump(out, open(f"{RES_DIR}/confirm_result.json", "w"), ensure_ascii=False, indent=1, default=float)
    print(json.dumps(out, ensure_ascii=False, indent=1, default=float))


if __name__ == "__main__":
    main()

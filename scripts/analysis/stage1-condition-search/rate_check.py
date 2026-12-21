"""dev の前の記述: kb（B ファイル）の 2025-11 下旬と本体（出走表）の 2025-12 上旬で、同じ選手・同じ期（11/1〜4/30）の
全国2連率・当地2連率・体重がそろうか（朝のやり直しの事前登録、data-scientist の審査）。
  <venv>/bin/python scripts/analysis/stage1-condition-search/rate_check.py
"""
import json
import os

import numpy as np
import pandas as pd

OUT_DIR = os.environ.get("OUT_DIR", os.path.expanduser("~/.config/ryujin/private/ai-prediction/stage1"))


def main():
    f = pd.read_pickle(f"{OUT_DIR}/features-all.pkl")[["race_id", "boat", "rid", "d"]]
    rows = []
    for r in json.load(open(f"{OUT_DIR}/more.json")):
        if not ("2025-11-15" <= r["race_id"][:10] <= "2025-12-15"):
            continue
        for b in range(6):
            g = lambda k: (r[k] or [None] * 6)[b] if len(r[k] or []) > b else None  # noqa: E731
            rows.append((r["race_id"], b + 1, g("n2"), g("l2"), g("w")))
    m = pd.DataFrame(rows, columns=["race_id", "boat", "n2", "l2", "w"]).merge(f, on=["race_id", "boat"])
    for c in ("n2", "l2", "w"):
        m[c] = pd.to_numeric(m[c], errors="coerce")
    kb = m[m["d"] <= "2025-12-02"].groupby("rid")[["n2", "l2", "w"]].last()
    mn = m[m["d"] >= "2025-12-03"].groupby("rid")[["n2", "l2", "w"]].first()
    j = kb.join(mn, lsuffix="_kb", rsuffix="_main", how="inner")
    print(f"同じ選手 {len(j)}人（kb 2025-11-15〜12-02 の最後、本体 12-03〜12-15 の最初）")
    for c in ("n2", "l2"):
        d = (j[f"{c}_kb"] - j[f"{c}_main"]).abs()
        print(f" {c}: 一致（差 0.01 未満）{(d < 0.01).mean():.1%}・差の中央値 {d.median():.2f}・90%点 {d.quantile(.9):.2f}")
    d = (j["w_kb"] - j["w_main"])
    print(f" 体重: 差の中央値 {d.median():+.1f}・絶対差の90%点 {d.abs().quantile(.9):.1f}｜kb 小数の桁 {(j['w_kb'] % 1 != 0).mean():.0%}・本体 {(j['w_main'] % 1 != 0).mean():.0%}")


if __name__ == "__main__":
    main()
